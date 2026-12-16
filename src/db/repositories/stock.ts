import type { Db } from "../driver";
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
export async function entrerLot(db: Db, input: LotInput, maintenant: Date = new Date()): Promise<string> {
  const produit = await db.getFirstAsync<Produit>("SELECT * FROM produits WHERE id = ?", [input.produitId]);
  if (!produit) throw new Error(`Produit introuvable : ${input.produitId}`);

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
        date_entree, date_peremption_estimee, source
      ) VALUES (?, ?, ?, ?, 'ok', ?, ?, ?, ?, ?, ?)`,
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

export async function changerNiveau(db: Db, stockItemId: string, niveau: Niveau): Promise<void> {
  const item = await getStockItem(db, stockItemId);
  if (!item) throw new Error(`Lot introuvable : ${stockItemId}`);

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "UPDATE stock_items SET niveau = ?, updated_at = ? WHERE id = ?",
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
export async function transferer(db: Db, stockItemId: string, zoneVers: Zone, maintenant: Date = new Date()): Promise<void> {
  const item = await getStockItem(db, stockItemId);
  if (!item) throw new Error(`Lot introuvable : ${stockItemId}`);

  const produit = await db.getFirstAsync<Produit>("SELECT * FROM produits WHERE id = ?", [item.produit_id]);
  if (!produit) throw new Error(`Produit introuvable : ${item.produit_id}`);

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
           date_peremption_estimee = ?, updated_at = ?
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

export async function retirer(db: Db, stockItemId: string, raison: "consomme" | "jete"): Promise<void> {
  const item = await getStockItem(db, stockItemId);
  if (!item) throw new Error(`Lot introuvable : ${stockItemId}`);

  await db.withTransactionAsync(async () => {
    await db.runAsync("UPDATE stock_items SET statut = ?, updated_at = ? WHERE id = ?", [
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
    `SELECT * FROM v_stock_actif WHERE foyer_id = ? ORDER BY zone, nom`,
    [foyerId],
  );
}

export async function listerBientotPerimes(db: Db, foyerId: string): Promise<StockActif[]> {
  return db.getAllAsync<StockActif>(
    `SELECT * FROM v_bientot_perimes WHERE foyer_id = ? ORDER BY date_peremption_estimee`,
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
export async function fusionnerLot(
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
    await db.runAsync("UPDATE stock_items SET quantite = ?, unite = ?, updated_at = ? WHERE id = ?", [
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
     WHERE m.foyer_id = ? AND m.type = 'jete' AND m.date >= ?
     ORDER BY m.date DESC`,
    [foyerId, depuis],
  );
}
