import type { Db } from "../driver";
import { commande } from "../transaction";
import type { ListeCourse, Niveau, Produit, RaisonListe, Zone } from "../types";
import { newId } from "../../lib/uuid";
import { iso } from "../rules/peremption";
import { normaliserNom, upsertProduit } from "./produits";
import { entrerLot, getStockItem } from "./stock";
import { assurerOrigineCourses, initialiserOriginesCourses } from "./originesCourses";
import { convertirQuantite } from "../rules/unites";

export interface ArticleInput {
  foyerId: string;
  produitId?: string | null;
  libelleLibre?: string | null;
  quantite?: number | null;
  unite?: string | null;
  magasin?: "supermarche" | "marche" | null;
  raison?: RaisonListe;
}

export async function listerListeOuverte(db: Db, foyerId: string): Promise<ListeCourse[]> {
  return db.getAllAsync<ListeCourse>(
    `SELECT v.*, p.zone_conseillee AS zone_conseillee
     FROM v_liste_triee v
     LEFT JOIN produits p ON p.id = v.produit_id
     WHERE v.foyer_id = ?`,
    [foyerId],
  );
}

export interface ListerListeFond {
  id: string;
  produit_id: string;
  nom: string;
  declencheur: "bas" | "epuise";
  sur_liste: number;
  quantite_habituelle?: number | null;
  unite?: string | null;
  magasin_prefere?: "supermarche" | "marche" | null;
}

/** Produits de la liste de fond, avec présence actuelle dans la liste ouverte. */
export async function listerListeFond(db: Db, foyerId: string): Promise<ListerListeFond[]> {
  return db.getAllAsync<ListerListeFond>(
    `SELECT f.id, f.produit_id, p.nom, f.declencheur, f.quantite_habituelle, f.unite, p.magasin_prefere,
       EXISTS(
         SELECT 1 FROM liste_courses l
         WHERE l.foyer_id = f.foyer_id AND l.produit_id = f.produit_id
           AND l.coche = 0 AND l.deleted_at IS NULL
       ) AS sur_liste
     FROM liste_fond f
     JOIN produits p ON p.id = f.produit_id
     WHERE f.foyer_id = ? AND f.actif = 1 AND f.deleted_at IS NULL
     ORDER BY p.nom_normalise`,
    [foyerId],
  );
}

/** Retire de la liste ouverte les produits déjà rangés via un ticket (sans recréer de lot). */
export const marquerAcheteApresTicket = commande(marquerAcheteApresTicketInterne);
async function marquerAcheteApresTicketInterne(
  db: Db,
  foyerId: string,
  produitId: string,
  maintenant: Date = new Date(),
  achat?: { quantite: number | null; unite: string | null },
): Promise<void> {
  const maintenantIso = iso(maintenant);
  if (!achat) {
    await db.runAsync("UPDATE liste_courses SET coche = 1, date_coche = ?, ajoute_au_stock = 1, updated_at = ? WHERE foyer_id = ? AND produit_id = ? AND coche = 0 AND deleted_at IS NULL", [maintenantIso, maintenantIso, foyerId, produitId]);
    return;
  }
  await initialiserOriginesCourses(db, foyerId);
  const lignes = await db.getAllAsync<ListeCourse>("SELECT * FROM liste_courses WHERE foyer_id = ? AND produit_id = ? AND coche = 0 AND deleted_at IS NULL ORDER BY created_at, id", [foyerId, produitId]);
  let reste = achat.quantite;
  for (const l of lignes) {
    if (reste === 0) break;
    const compatible = convertirQuantite(1, achat.unite, l.unite) !== null;
    const disponible = reste === null ? null : convertirQuantite(reste, achat.unite, l.unite);
    if (l.quantite === null && (compatible || l.unite === null)) {
      await db.runAsync("UPDATE liste_courses SET coche = 1, date_coche = ?, ajoute_au_stock = 1, updated_at = ? WHERE id = ? AND foyer_id = ?", [maintenantIso, maintenantIso, l.id, foyerId]); reste = 0; continue;
    }
    if (disponible === null || disponible <= 0 || l.quantite === null) continue;
    const couvert = disponible + Math.max(disponible, l.quantite) * Number.EPSILON * 16 >= l.quantite;
    const utilise = couvert ? l.quantite : disponible;
    if (couvert) await db.runAsync("UPDATE liste_courses SET coche = 1, date_coche = ?, ajoute_au_stock = 1, updated_at = ? WHERE id = ? AND foyer_id = ?", [maintenantIso, maintenantIso, l.id, foyerId]);
    else {
      const origines = await db.getAllAsync<{ id: string; origine: string; quantite: number | null; unite: string | null; prioritaire: number }>("SELECT * FROM contributions_courses WHERE liste_course_id = ? AND foyer_id = ?", [l.id, foyerId]);
      const force = origines.some((c) => c.prioritaire === 1);
      let menus = 0; let calculable = true;
      for (const c of origines.filter((c) => c.origine === "menu")) { const q = c.quantite === null ? null : convertirQuantite(c.quantite, c.unite, l.unite); if (q === null) { calculable = false; break; } menus += q; }
      if (!force && (!calculable || origines.some((c) => c.origine !== "menu" && (c.quantite === null || convertirQuantite(c.quantite, c.unite, l.unite) === null)))) continue;
      const quantiteRestante = l.quantite - utilise;
      for (const c of origines.filter((c) => c.origine !== "menu")) {
        const ancienne = c.quantite === null ? null : convertirQuantite(c.quantite, c.unite, l.unite);
        const nouvelle = force && c.prioritaire ? quantiteRestante : ancienne === null ? null : Math.max(0, ancienne - Math.max(0, utilise - menus));
        if (nouvelle === 0) await db.runAsync("DELETE FROM contributions_courses WHERE id = ? AND foyer_id = ?", [c.id, foyerId]);
        else if (nouvelle !== null) await db.runAsync("UPDATE contributions_courses SET quantite = ? WHERE id = ? AND foyer_id = ?", [convertirQuantite(nouvelle, l.unite, c.unite), c.id, foyerId]);
      }
      await db.runAsync("UPDATE liste_courses SET quantite = ?, updated_at = ? WHERE id = ? AND foyer_id = ?", [quantiteRestante, maintenantIso, l.id, foyerId]);
    }
    const absorbe = convertirQuantite(utilise, l.unite, achat.unite)!;
    const difference = reste! - absorbe;
    reste = difference <= Math.max(reste!, absorbe) * Number.EPSILON * 16 ? 0 : difference;
  }
}

export const ajouterArticle = commande(ajouterArticleInterne);
async function ajouterArticleInterne(db: Db, input: ArticleInput): Promise<string> {
  const nom = input.libelleLibre?.trim();
  if (!input.produitId && !nom) throw new Error("Indiquez le nom de l’article.");
  if (nom) {
    const connu = await db.getFirstAsync<{ id: string }>("SELECT id FROM produits WHERE foyer_id = ? AND nom_normalise = ? AND deleted_at IS NULL", [input.foyerId, normaliserNom(nom)]);
    if (connu) input = { ...input, produitId: connu.id };
  }
  if (input.produitId && !await db.getFirstAsync("SELECT id FROM produits WHERE id = ? AND foyer_id = ? AND deleted_at IS NULL", [input.produitId, input.foyerId])) throw new Error("Produit introuvable dans ce foyer.");
  const avecOrigine = async (id: string) => { await assurerOrigineCourses(db, input.foyerId, id, input.raison ?? "manuel", { quantite: input.quantite ?? null, unite: input.unite ?? null }); return id; };
  const ouvertes = await listerListeOuverte(db, input.foyerId);
  const doublon = ouvertes.find((l) => (input.produitId && l.produit_id === input.produitId) || (nom && normaliserNom(l.libelle) === normaliserNom(nom)));
  if (doublon) return avecOrigine(doublon.id);
  if (input.produitId) {
    const deja = await db.getFirstAsync<{ id: string }>(
      "SELECT id FROM liste_courses WHERE foyer_id = ? AND produit_id = ? AND coche = 0 AND deleted_at IS NULL",
      [input.foyerId, input.produitId],
    );
    if (deja) return avecOrigine(deja.id);
  }

  const id = newId();
  await db.runAsync(
    `INSERT INTO liste_courses (id, foyer_id, produit_id, libelle_libre, quantite, unite, magasin, raison)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.foyerId,
      input.produitId ?? null,
      input.libelleLibre ?? null,
      input.quantite ?? null,
      input.unite ?? null,
      input.magasin ?? null,
      input.raison ?? "manuel",
    ],
  );
  return avecOrigine(id);
}

/** Durées de vie par défaut quand un article libre coché crée son produit. */
const DUREES_LIBRE: Record<Zone, { dureeFrigoJ?: number; dureeCongelateurJ?: number; dureePlacardJ?: number }> = {
  frigo: { dureeFrigoJ: 5 },
  congelateur: { dureeCongelateurJ: 180 },
  placard: { dureePlacardJ: 365 },
};

/**
 * Cochage au magasin (brief §9) : crée un lot dans le stock (zone conseillée
 * du produit, source « liste ») et marque ajoute_au_stock.
 * Pour un article libre (sans produit), `options.zoneLibre` choisit la zone
 * de rangement : le produit est créé au catalogue et rattaché à l'article.
 */
export const cocherArticle = commande(cocherArticleInterne);
async function cocherArticleInterne(
  db: Db,
  itemId: string,
  maintenant: Date = new Date(),
  options: { zoneLibre?: Zone } = {},
): Promise<void> {
  const item = await db.getFirstAsync<ListeCourse>("SELECT * FROM liste_courses WHERE id = ?", [itemId]);
  if (!item || item.coche === 1) return;

  const maintenantIso = iso(maintenant);
  let lotId: string | null = null;
  let produitId = item.produit_id;

  if (!produitId && item.libelle_libre && options.zoneLibre) {
    produitId = await upsertProduit(db, item.foyer_id, {
      nom: item.libelle_libre,
      zoneConseillee: options.zoneLibre,
      ...DUREES_LIBRE[options.zoneLibre],
    });
    await db.runAsync("UPDATE liste_courses SET produit_id = ?, updated_at = ? WHERE id = ?", [
      produitId,
      maintenantIso,
      itemId,
    ]);
  }

  if (produitId) {
    const produit = await db.getFirstAsync<Produit>("SELECT * FROM produits WHERE id = ?", [produitId]);
    if (produit) {
      lotId = await entrerLot(
        db,
        {
          foyerId: item.foyer_id,
          produitId: produit.id,
          zone: options.zoneLibre ?? produit.zone_conseillee,
          quantite: item.quantite,
          unite: item.unite ?? produit.unite_defaut,
          source: "liste",
          dateEntree: maintenantIso,
        },
        maintenant,
      );
    }
  }

  await db.runAsync(
    "UPDATE liste_courses SET coche = 1, date_coche = ?, ajoute_au_stock = ?, updated_at = ? WHERE id = ?",
    [maintenantIso, lotId ? 1 : 0, maintenantIso, itemId],
  );

  if (lotId) {
    await db.runAsync("UPDATE stock_items SET liste_course_id = ? WHERE id = ?", [itemId, lotId]);
    await db.runAsync(
      `INSERT OR REPLACE INTO parametres (foyer_id, cle, valeur, updated_at) VALUES (?, ?, ?, ?)`,
      [item.foyer_id, `liste_lot:${itemId}`, lotId, maintenantIso],
    );
  }
}

export type ResultatDecochage = "lot_annule" | "lot_conserve" | "aucun";

/**
 * Décochage : annule le lot créé au cochage s'il n'a pas été modifié depuis
 * (même updated_at que created_at). Retourne ce qui a été fait au lot.
 */
export const decocherArticle = commande(decocherArticleInterne);
async function decocherArticleInterne(db: Db, itemId: string): Promise<ResultatDecochage> {
  const item = await db.getFirstAsync<ListeCourse>("SELECT * FROM liste_courses WHERE id = ?", [itemId]);
  if (!item || item.coche === 0) return "aucun";

  const cle = `liste_lot:${itemId}`;
  const param = await db.getFirstAsync<{ valeur: string }>(
    "SELECT valeur FROM parametres WHERE foyer_id = ? AND cle = ?",
    [item.foyer_id, cle],
  );

  let resultat: ResultatDecochage = "aucun";
  if (param) {
    const lot = await getStockItem(db, param.valeur);
    if (lot && lot.statut === "actif" && (lot.revision ?? 0) === 0 && lot.updated_at === lot.created_at) {
      await db.runAsync("UPDATE stock_items SET deleted_at = ?, updated_at = ? WHERE id = ?", [
        iso(new Date()),
        iso(new Date()),
        lot.id,
      ]);
      resultat = "lot_annule";
    } else {
      resultat = "lot_conserve";
    }
    await db.runAsync("DELETE FROM parametres WHERE foyer_id = ? AND cle = ?", [item.foyer_id, cle]);
  }

  await db.runAsync(
    "UPDATE liste_courses SET coche = 0, date_coche = NULL, ajoute_au_stock = 0, updated_at = ? WHERE id = ?",
    [iso(new Date()), itemId],
  );
  return resultat;
}

/** Articles cochés au magasin dans les dernières `heures` (pour annuler un cochage). */
export async function listerCochesRecents(
  db: Db,
  foyerId: string,
  heures = 12,
  maintenant: Date = new Date(),
): Promise<ListeCourse[]> {
  const depuis = iso(new Date(maintenant.getTime() - heures * 3600 * 1000));
  return db.getAllAsync<ListeCourse>(
    `SELECT l.*, COALESCE(p.nom, l.libelle_libre) AS libelle, r.nom AS rayon,
            COALESCE(r.ordre, 999) AS ordre_rayon, p.zone_conseillee AS zone_conseillee
     FROM liste_courses l
     LEFT JOIN produits p ON p.id = l.produit_id
     LEFT JOIN rayons r ON r.id = p.rayon_id
     WHERE l.foyer_id = ? AND l.coche = 1 AND l.deleted_at IS NULL
       AND l.date_coche IS NOT NULL AND l.date_coche >= ?
     ORDER BY l.date_coche DESC`,
    [foyerId, depuis],
  );
}

/** Retire un article de la liste ouverte (suppression douce). */
export const retirerArticle = commande(retirerArticleInterne);
async function retirerArticleInterne(db: Db, itemId: string): Promise<void> {
  const maintenant = iso(new Date());
  await db.runAsync("UPDATE liste_courses SET deleted_at = ?, updated_at = ? WHERE id = ?", [
    maintenant,
    maintenant,
    itemId,
  ]);
}

/** Niveau perçu d'un produit : ok si au moins un lot ok, sinon bas, sinon epuise. */
export async function niveauEffectif(db: Db, produitId: string): Promise<Niveau> {
  const row = await db.getFirstAsync<{ n_ok: number; n_bas: number }>(
    `SELECT
       SUM(CASE WHEN niveau = 'ok' THEN 1 ELSE 0 END) AS n_ok,
       SUM(CASE WHEN niveau = 'bas' THEN 1 ELSE 0 END) AS n_bas
     FROM v_stock_actif WHERE produit_id = ?`,
    [produitId],
  );
  if ((row?.n_ok ?? 0) > 0) return "ok";
  if ((row?.n_bas ?? 0) > 0) return "bas";
  return "epuise";
}

export const ajouterListeFond = commande(ajouterListeFondInterne);
async function ajouterListeFondInterne(
  db: Db,
  foyerId: string,
  produitId: string,
  declencheur: "bas" | "epuise" = "bas",
): Promise<string> {
  const ex = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM liste_fond WHERE foyer_id = ? AND produit_id = ? AND deleted_at IS NULL",
    [foyerId, produitId],
  );
  if (ex) return ex.id;

  const id = newId();
  await db.runAsync(
    "INSERT INTO liste_fond (id, foyer_id, produit_id, declencheur) VALUES (?, ?, ?, ?)",
    [id, foyerId, produitId, declencheur],
  );
  return id;
}

/** Retire un produit de la liste de fond (suppression douce). */
export const retirerListeFond = commande(retirerListeFondInterne);
async function retirerListeFondInterne(db: Db, fondId: string): Promise<void> {
  const maintenant = iso(new Date());
  await db.runAsync("UPDATE liste_fond SET actif = 0, deleted_at = ?, updated_at = ? WHERE id = ?", [
    maintenant,
    maintenant,
    fondId,
  ]);
}

export const changerDeclencheurFond = commande(changerDeclencheurFondInterne);
async function changerDeclencheurFondInterne(db: Db, fondId: string, declencheur: "bas" | "epuise"): Promise<void> {
  await db.runAsync("UPDATE liste_fond SET declencheur = ?, updated_at = ? WHERE id = ?", [
    declencheur,
    iso(new Date()),
    fondId,
  ]);
}

/**
 * Liste automatique (brief §9) : un produit de la liste de fond passe dans la
 * liste de courses quand son niveau atteint le déclencheur, sauf s'il y est
 * déjà. Jamais de doublon dans la liste ouverte.
 */
export interface EditionCourses { quantite: number | null; unite: string | null; magasin: "supermarche" | "marche" }
function verifierEdition(v: EditionCourses) {
  if (v.quantite != null && (!Number.isFinite(v.quantite) || v.quantite <= 0)) throw new Error("Indiquez une quantité positive ou laissez le champ vide.");
  if (v.unite && v.unite.length > 50) throw new Error("L’unité est trop longue.");
  if (v.magasin !== "supermarche" && v.magasin !== "marche") throw new Error("Magasin invalide.");
}
export const modifierArticleCourses = commande(async (db: Db, foyerId: string, id: string, v: EditionCourses) => {
  verifierEdition(v);
  const r = await db.runAsync("UPDATE liste_courses SET quantite = ?, unite = ?, magasin = ?, updated_at = ? WHERE id = ? AND foyer_id = ? AND coche = 0 AND deleted_at IS NULL", [v.quantite, v.unite?.trim() || null, v.magasin, iso(new Date()), id, foyerId]);
  if (!r.changes) throw new Error("Cet article n’est plus ouvert. Actualisez la liste.");
  await assurerOrigineCourses(db, foyerId, id, "manuel", { quantite: v.quantite, unite: v.unite?.trim() || null, prioritaire: true });
});
export const modifierHabitudes = commande(async (db: Db, foyerId: string, id: string, v: EditionCourses) => {
  verifierEdition(v);
  const fond = await db.getFirstAsync<{ produit_id: string }>("SELECT produit_id FROM liste_fond WHERE id = ? AND foyer_id = ? AND deleted_at IS NULL", [id, foyerId]);
  if (!fond) throw new Error("Indispensable introuvable.");
  await db.runAsync("UPDATE liste_fond SET quantite_habituelle = ?, unite = ?, updated_at = ? WHERE id = ?", [v.quantite, v.unite?.trim() || null, iso(new Date()), id]);
  await db.runAsync("UPDATE produits SET magasin_prefere = ?, updated_at = ? WHERE id = ? AND foyer_id = ?", [v.magasin, iso(new Date()), fond.produit_id, foyerId]);
});
export const autoCompleterListe = commande(autoCompleterListeInterne);
async function autoCompleterListeInterne(db: Db, foyerId: string): Promise<string[]> {
  const fond = await db.getAllAsync<{ produit_id: string; declencheur: "bas" | "epuise"; quantite_habituelle: number | null; unite: string | null; magasin_prefere: "supermarche" | "marche" | null }>(
    "SELECT f.*, p.magasin_prefere FROM liste_fond f JOIN produits p ON p.id = f.produit_id WHERE f.foyer_id = ? AND f.actif = 1 AND f.deleted_at IS NULL AND p.deleted_at IS NULL",
    [foyerId],
  );

  const ajoutes: string[] = [];
  for (const f of fond) {
    const niveau = await niveauEffectif(db, f.produit_id);
    const declenche = f.declencheur === "bas" ? niveau !== "ok" : niveau === "epuise";
    if (!declenche) continue;

    const dejaDansListe = await db.getFirstAsync<{ id: string }>(
      "SELECT id FROM liste_courses WHERE foyer_id = ? AND produit_id = ? AND coche = 0 AND deleted_at IS NULL",
      [foyerId, f.produit_id],
    );
    if (dejaDansListe) { await assurerOrigineCourses(db, foyerId, dejaDansListe.id, f.declencheur === "epuise" ? "epuise" : "fond", { quantite: f.quantite_habituelle, unite: f.unite }); continue; }

    const id = await ajouterArticle(db, {
      foyerId,
      produitId: f.produit_id,
      raison: f.declencheur === "epuise" ? "epuise" : "fond",
      quantite: f.quantite_habituelle,
      unite: f.unite,
      magasin: f.magasin_prefere,
    });
    ajoutes.push(id);
  }

  return ajoutes;
}
