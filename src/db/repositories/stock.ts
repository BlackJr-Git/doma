import type { Db } from "../driver";
import { commande } from "../transaction";
import type { Niveau, Produit, SourceStock, StockActif, StockItem, Zone } from "../types";
import { newId } from "../../lib/uuid";
import { computePeremption, iso } from "../rules/peremption";

export interface LotInput {
  foyerId: string;
  produitId: string;
  zone: Zone;
  quantite?: number | null;
  unite?: string | null;
  portions?: number | null;
  source?: SourceStock;
  dateEntree?: string;
}

async function ajouterMouvement(
  db: Db,
  m: {
    foyerId: string;
    stockItemId: string | null;
    produitId: string;
    type: "entree" | "consomme" | "jete" | "transfert" | "niveau";
    zoneDepuis?: Zone | null;
    zoneVers?: Zone | null;
    niveauVers?: Niveau | null;
    source?: string | null;
  },
): Promise<void> {
  await db.runAsync(
    `INSERT INTO mouvements_stock (id, foyer_id, stock_item_id, produit_id, type, zone_depuis, zone_vers, niveau_vers, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      m.foyerId,
      m.stockItemId,
      m.produitId,
      m.type,
      m.zoneDepuis ?? null,
      m.zoneVers ?? null,
      m.niveauVers ?? null,
      m.source ?? null,
    ],
  );
}

/** Entrée en stock : calcule la péremption estimée et trace le mouvement. */
export const entrerLot = commande(entrerLotInterne);
async function entrerLotInterne(db: Db, input: LotInput, maintenant: Date = new Date()): Promise<string> {
  const produit = await db.getFirstAsync<Produit>("SELECT * FROM produits WHERE id = ?", [input.produitId]);
  if (!produit || produit.foyer_id !== input.foyerId || produit.deleted_at) throw new Error(`Produit introuvable : ${input.produitId}`);

  if (input.quantite != null && (!Number.isFinite(input.quantite) || input.quantite <= 0)) throw new Error("La quantité doit être positive.");
  if (input.portions != null && (!Number.isInteger(input.portions) || input.portions <= 0)) throw new Error("Indiquez un nombre entier de portions.");
  const dateEntree = input.dateEntree ?? iso(maintenant);
  const datePeremption = computePeremption({
    zone: input.zone,
    dateEntree,
    durees: {
      frigoJ: produit.duree_vie_frigo_j,
      congelateurJ: produit.duree_vie_congelateur_j,
      placardJ: produit.duree_vie_placard_j,
      ouvertJ: produit.duree_vie_ouvert_j,
    },
  });

  const id = newId();
  const source = input.source ?? "manuel";

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO stock_items (
        id, foyer_id, produit_id, zone, niveau, quantite, unite, portions,
        date_entree, date_peremption_estimee, source, date_congelation
      ) VALUES (?, ?, ?, ?, 'ok', ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.foyerId,
        input.produitId,
        input.zone,
        input.quantite ?? null,
        input.unite ?? null,
        input.portions ?? null,
        dateEntree,
        datePeremption,
        source,
        input.zone === "congelateur" ? dateEntree : null,
      ],
    );
    await ajouterMouvement(db, {
      foyerId: input.foyerId,
      stockItemId: id,
      produitId: input.produitId,
      type: "entree",
      zoneVers: input.zone,
      source,
    });
  });

  return id;
}

export async function getStockItem(db: Db, id: string): Promise<StockItem | null> {
  return db.getFirstAsync<StockItem>("SELECT * FROM stock_items WHERE id = ? AND deleted_at IS NULL", [id]);
}

export const changerNiveau = commande(changerNiveauInterne);
async function changerNiveauInterne(db: Db, stockItemId: string, niveau: Niveau): Promise<void> {
  const item = await getStockItem(db, stockItemId);
  if (!item) throw new Error(`Lot introuvable : ${stockItemId}`);
  if (item.statut !== "actif") return;

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "UPDATE stock_items SET niveau = ?, revision = revision + 1, updated_at = ? WHERE id = ?",
      [niveau, iso(new Date()), stockItemId],
    );
    await ajouterMouvement(db, {
      foyerId: item.foyer_id,
      stockItemId,
      produitId: item.produit_id,
      type: "niveau",
      zoneDepuis: item.zone,
      niveauVers: niveau,
    });
  });
}

/** Transfert de zone : péremption recalculée sur la durée de vie de la nouvelle zone. */
export const transferer = commande(transfererInterne);
async function transfererInterne(db: Db, stockItemId: string, zoneVers: Zone, maintenant: Date = new Date()): Promise<void> {
  const item = await getStockItem(db, stockItemId);
  if (!item) throw new Error(`Lot introuvable : ${stockItemId}`);

  const produit = await db.getFirstAsync<Produit>("SELECT * FROM produits WHERE id = ?", [item.produit_id]);
  if (!produit) throw new Error(`Produit introuvable : ${item.produit_id}`);

  if (item.statut !== "actif" || item.niveau === "epuise") throw new Error("Ce lot n’est plus disponible.");
  if (item.zone === zoneVers) return;
  if (zoneVers === "congelateur" && item.date_peremption_estimee && new Date(item.date_peremption_estimee).getTime() <= maintenant.getTime()) throw new Error("Ce lot est déjà périmé : ne le congelez pas.");
  const maintenantIso = iso(maintenant);
  const peremption = computePeremption({
    zone: zoneVers,
    dateEntree: maintenantIso,
    dateOuverture: item.date_ouverture,
    durees: {
      frigoJ: produit.duree_vie_frigo_j,
      congelateurJ: produit.duree_vie_congelateur_j,
      placardJ: produit.duree_vie_placard_j,
      ouvertJ: produit.duree_vie_ouvert_j,
    },
  });

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE stock_items
       SET zone = ?, date_congelation = CASE WHEN ? = 'congelateur' THEN ? ELSE date_congelation END,
           date_peremption_estimee = ?, revision = revision + 1, updated_at = ?
       WHERE id = ?`,
      [zoneVers, zoneVers, maintenantIso, peremption, maintenantIso, stockItemId],
    );
    await ajouterMouvement(db, {
      foyerId: item.foyer_id,
      stockItemId,
      produitId: item.produit_id,
      type: "transfert",
      zoneDepuis: item.zone,
      zoneVers,
    });
  });
}

export const retirer = commande(retirerInterne);
async function retirerInterne(db: Db, stockItemId: string, raison: "consomme" | "jete"): Promise<void> {
  const item = await getStockItem(db, stockItemId);
  if (!item) throw new Error(`Lot introuvable : ${stockItemId}`);
  if (item.statut !== "actif") return;

  await db.withTransactionAsync(async () => {
    await db.runAsync("UPDATE stock_items SET statut = ?, revision = revision + 1, updated_at = ? WHERE id = ?", [
      raison,
      iso(new Date()),
      stockItemId,
    ]);
    await ajouterMouvement(db, {
      foyerId: item.foyer_id,
      stockItemId,
      produitId: item.produit_id,
      type: raison,
      zoneDepuis: item.zone,
    });
  });
}

export async function listerStockActif(db: Db, foyerId: string): Promise<StockActif[]> {
  return db.getAllAsync<StockActif>(
    `SELECT v.*, p.duree_vie_congelateur_j FROM v_stock_actif v JOIN produits p ON p.id = v.produit_id WHERE v.foyer_id = ? AND p.deleted_at IS NULL ORDER BY v.zone, v.nom`,
    [foyerId],
  );
}

export async function listerBientotPerimes(db: Db, foyerId: string): Promise<StockActif[]> {
  return db.getAllAsync<StockActif>(
    `SELECT v.*, p.duree_vie_congelateur_j FROM v_bientot_perimes v JOIN produits p ON p.id = v.produit_id WHERE v.foyer_id = ? AND v.niveau <> 'epuise' AND p.deleted_at IS NULL ORDER BY v.date_peremption_estimee`,
    [foyerId],
  );
}

export interface FusionLotInput {
  quantite?: number | null;
  unite?: string | null;
  source?: SourceStock;
}

/**
 * Fusion d'un nouvel achat dans un lot existant (doublon ticket / article déjà
 * coché, brief §9) : additionne la quantité et trace une entrée.
 */
export const fusionnerLot = commande(fusionnerLotInterne);
async function fusionnerLotInterne(
  db: Db,
  stockItemId: string,
  ajout: FusionLotInput,
  maintenant: Date = new Date(),
): Promise<void> {
  const item = await getStockItem(db, stockItemId);
  if (!item) throw new Error(`Lot introuvable : ${stockItemId}`);

  const quantite = item.quantite == null ? (ajout.quantite ?? null) : ajout.quantite == null ? item.quantite : item.quantite + ajout.quantite;
  const unite = item.unite ?? ajout.unite ?? null;
  const source = ajout.source ?? "ticket";

  await db.withTransactionAsync(async () => {
    await db.runAsync("UPDATE stock_items SET quantite = ?, unite = ?, revision = revision + 1, updated_at = ? WHERE id = ?", [
      quantite,
      unite,
      iso(maintenant),
      stockItemId,
    ]);
    await ajouterMouvement(db, {
      foyerId: item.foyer_id,
      stockItemId,
      produitId: item.produit_id,
      type: "entree",
      zoneVers: item.zone,
      source,
    });
  });
}

export const modifierLot = commande(async (db: Db, id: string, valeurs: { quantite: number | null; unite: string | null; peremption: string | null }) => {
  const item = await getStockItem(db, id);
  if (!item || item.statut !== "actif") throw new Error("Lot indisponible.");
  if (valeurs.quantite != null && (!Number.isFinite(valeurs.quantite) || valeurs.quantite <= 0)) throw new Error("Quantité invalide.");
  if (valeurs.peremption && !Number.isFinite(new Date(valeurs.peremption).getTime())) throw new Error("Date invalide.");
  await db.runAsync("UPDATE stock_items SET quantite = ?, unite = ?, date_peremption_connue = ?, date_peremption_estimee = COALESCE(?, date_peremption_estimee), revision = revision + 1, updated_at = ? WHERE id = ?", [valeurs.quantite, valeurs.unite, valeurs.peremption, valeurs.peremption, iso(), id]);
  await ajouterMouvement(db, { foyerId: item.foyer_id, stockItemId: id, produitId: item.produit_id, type: "niveau", niveauVers: item.niveau, source: "correction" });
});

export const ouvrirLot = commande(async (db: Db, id: string, maintenant: Date = new Date()) => {
  const item = await getStockItem(db, id);
  if (!item || item.statut !== "actif") throw new Error("Ce lot n’est plus disponible.");
  if (item.date_ouverture) return;
  const produit = await db.getFirstAsync<Produit>("SELECT * FROM produits WHERE id = ?", [item.produit_id]);
  const apresOuverture = produit?.duree_vie_ouvert_j == null ? null : new Date(maintenant.getTime() + produit.duree_vie_ouvert_j * 86400000).toISOString();
  const date = item.date_peremption_estimee && apresOuverture
    ? (item.date_peremption_estimee < apresOuverture ? item.date_peremption_estimee : apresOuverture)
    : item.date_peremption_estimee ?? apresOuverture;
  await db.runAsync("UPDATE stock_items SET date_ouverture = ?, date_peremption_estimee = ?, revision = revision + 1, updated_at = ? WHERE id = ?", [iso(maintenant), date, iso(maintenant), id]);
  await ajouterMouvement(db, { foyerId: item.foyer_id, stockItemId: id, produitId: item.produit_id, type: "niveau", niveauVers: item.niveau, source: "ouverture" });
});

export const rapprocherAchat = commande(async (db: Db, foyerId: string, lotId: string, quantite: number | null, unite: string | null) => {
  const item = await getStockItem(db, lotId);
  if (!item || item.foyer_id !== foyerId || item.statut !== "actif" || !item.liste_course_id || (item.revision ?? 0) > 0) throw new Error("L’achat à rapprocher n’est plus disponible.");
  if (quantite != null && (!Number.isFinite(quantite) || quantite <= 0)) throw new Error("Quantité invalide.");
  await db.runAsync("UPDATE stock_items SET quantite = COALESCE(?, quantite), unite = COALESCE(?, unite), revision = revision + 1, updated_at = ? WHERE id = ?", [quantite, unite, iso(), lotId]);
  await ajouterMouvement(db, { foyerId, stockItemId: lotId, produitId: item.produit_id, type: "niveau", niveauVers: item.niveau, source: "ticket" });
});

export interface Jete {
  produit_id: string;
  nom: string;
  date: string;
  zone: string | null;
}

/** Produits jetés sur les `jours` derniers jours (écran gaspillage, brief §9). */
export async function listerGaspillage(db: Db, foyerId: string, jours = 30, maintenant: Date = new Date()): Promise<Jete[]> {
  const depuis = iso(new Date(maintenant.getTime() - jours * 24 * 3600 * 1000));
  return db.getAllAsync<Jete>(
    `SELECT m.produit_id, p.nom, m.date, m.zone_depuis AS zone
     FROM mouvements_stock m
     JOIN produits p ON p.id = m.produit_id
     WHERE m.foyer_id = ? AND m.type = 'jete' AND m.annule_le IS NULL AND m.date >= ?
     ORDER BY m.date DESC`,
    [foyerId, depuis],
  );
}
