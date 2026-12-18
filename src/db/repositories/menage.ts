import { z } from "zod";
import type { Db } from "../driver";
import { commande } from "../transaction";
import type { MenageHistorique, Niveau, TacheMenage } from "../types";
import { newId } from "../../lib/uuid";
import { TACHES_COURANTES, frequenceAjustee, type ModeMenage } from "../rules/menage";
import { ajouterArticle } from "./courses";
import { ecrireParametre, lireParametre } from "./parametres";

const entreeSchema = z.object({
  nom: z.string().trim().min(1, "Indiquez le nom de la tâche.").max(100),
  piece: z.string().trim().min(1, "Indiquez la pièce.").max(60),
  frequenceJours: z.number().int("Utilisez un nombre entier de jours.").min(1, "Fréquence minimale : 1 jour.").max(180, "Fréquence maximale : 180 jours."),
  dureeMin: z.number().int("Utilisez un nombre entier de minutes.").min(1).max(240),
  essentielle: z.boolean().default(false),
  produitId: z.string().min(1).max(200).nullable().default(null),
}).strict();
export type EntreeTache = z.input<typeof entreeSchema>;

async function verifierProduit(db: Db, foyerId: string, produitId: string | null) {
  if (!produitId) return;
  const p = await db.getFirstAsync("SELECT id FROM produits WHERE id = ? AND foyer_id = ? AND type = 'menager' AND deleted_at IS NULL", [produitId, foyerId]);
  if (!p) throw new Error("Ce produit ménager n’est pas disponible dans ce foyer.");
}

export async function listerTaches(db: Db, foyerId: string): Promise<TacheMenage[]> {
  return db.getAllAsync<TacheMenage>("SELECT * FROM taches_menage WHERE foyer_id = ? AND deleted_at IS NULL ORDER BY piece, nom, id", [foyerId]);
}

export const creerTache = commande(async (db: Db, foyerId: string, brut: EntreeTache): Promise<string> => {
  const e = entreeSchema.parse(brut);
  await verifierProduit(db, foyerId, e.produitId);
  const id = newId();
  const maintenant = new Date().toISOString();
  await db.runAsync(
    "INSERT INTO taches_menage (id, foyer_id, nom, piece, frequence_jours, duree_min, essentielle, produit_id, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)",
    [id, foyerId, e.nom, e.piece, e.frequenceJours, e.dureeMin, e.essentielle ? 1 : 0, e.produitId, maintenant, maintenant],
  );
  return id;
});

export const modifierTache = commande(async (db: Db, foyerId: string, id: string, revision: number, brut: EntreeTache): Promise<void> => {
  const e = entreeSchema.parse(brut);
  await verifierProduit(db, foyerId, e.produitId);
  const r = await db.runAsync(
    "UPDATE taches_menage SET nom = ?, piece = ?, frequence_jours = ?, duree_min = ?, essentielle = ?, produit_id = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND foyer_id = ? AND revision = ? AND deleted_at IS NULL",
    [e.nom, e.piece, e.frequenceJours, e.dureeMin, e.essentielle ? 1 : 0, e.produitId, new Date().toISOString(), id, foyerId, revision],
  );
  if (!r.changes) throw new Error("Cette tâche a changé. Rechargez le ménage.");
});

export const supprimerTache = commande(async (db: Db, foyerId: string, id: string, revision: number): Promise<void> => {
  const maintenant = new Date().toISOString();
  const r = await db.runAsync(
    "UPDATE taches_menage SET deleted_at = ?, updated_at = ?, revision = revision + 1 WHERE id = ? AND foyer_id = ? AND revision = ? AND deleted_at IS NULL",
    [maintenant, maintenant, id, foyerId, revision],
  );
  if (!r.changes) throw new Error("Cette tâche a changé ou n’est plus disponible.");
});

/**
 * Marque une tâche faite, en trace l’historique et ajuste la fréquence à partir
 * des intervalles réellement observés (au moins 4 réalisations).
 */
export const marquerFaite = commande(async (db: Db, foyerId: string, id: string, maintenant: Date = new Date()): Promise<{ frequenceAjustee: number | null }> => {
  const t = await db.getFirstAsync<TacheMenage>("SELECT * FROM taches_menage WHERE id = ? AND foyer_id = ? AND deleted_at IS NULL", [id, foyerId]);
  if (!t) throw new Error("Cette tâche n’est plus disponible.");
  const faitLe = maintenant.toISOString();
  await db.runAsync("UPDATE taches_menage SET dernier_fait_le = ?, reportee_jusqua = NULL, revision = revision + 1, updated_at = ? WHERE id = ? AND foyer_id = ?", [faitLe, faitLe, id, foyerId]);
  await db.runAsync("INSERT INTO menage_historique (id, foyer_id, tache_id, fait_le, duree_min) VALUES (?, ?, ?, ?, ?)", [newId(), foyerId, id, faitLe, t.duree_min]);
  const historique = await db.getAllAsync<{ fait_le: string }>("SELECT fait_le FROM menage_historique WHERE foyer_id = ? AND tache_id = ? ORDER BY fait_le DESC LIMIT 12", [foyerId, id]);
  const nouvelle = frequenceAjustee(historique.map((h) => h.fait_le), t.frequence_jours);
  if (nouvelle !== null) {
    await db.runAsync("UPDATE taches_menage SET frequence_jours = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND foyer_id = ?", [nouvelle, faitLe, id, foyerId]);
  }
  return { frequenceAjustee: nouvelle };
});

export const reporterTache = commande(async (db: Db, foyerId: string, id: string, jours: number = 1, maintenant: Date = new Date()): Promise<void> => {
  const t = await db.getFirstAsync<TacheMenage>("SELECT id FROM taches_menage WHERE id = ? AND foyer_id = ? AND deleted_at IS NULL", [id, foyerId]);
  if (!t) throw new Error("Cette tâche n’est plus disponible.");
  const jusqua = new Date(maintenant);
  jusqua.setDate(jusqua.getDate() + Math.max(1, Math.min(30, Math.round(jours))));
  await db.runAsync("UPDATE taches_menage SET reportee_jusqua = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND foyer_id = ?", [jusqua.toISOString(), maintenant.toISOString(), id, foyerId]);
});

export async function listerHistorique(db: Db, foyerId: string, tacheId?: string, limite = 20): Promise<MenageHistorique[]> {
  const n = Math.max(1, Math.min(100, Math.round(limite)));
  return tacheId
    ? db.getAllAsync<MenageHistorique>("SELECT * FROM menage_historique WHERE foyer_id = ? AND tache_id = ? ORDER BY fait_le DESC LIMIT ?", [foyerId, tacheId, n])
    : db.getAllAsync<MenageHistorique>("SELECT * FROM menage_historique WHERE foyer_id = ? ORDER BY fait_le DESC LIMIT ?", [foyerId, n]);
}

/** Ajoute les tâches courantes choisies par l’utilisateur, sans doublon (même nom et même pièce). */
export const ajouterTachesCourantes = commande(async (db: Db, foyerId: string, noms: string[]): Promise<number> => {
  const choisies = TACHES_COURANTES.filter((t) => noms.includes(t.nom));
  const existantes = await db.getAllAsync<{ nom: string; piece: string }>("SELECT nom, piece FROM taches_menage WHERE foyer_id = ? AND deleted_at IS NULL", [foyerId]);
  const deja = new Set(existantes.map((e) => `${e.piece}|${e.nom}`));
  let ajoutees = 0;
  for (const t of choisies) {
    if (deja.has(`${t.piece}|${t.nom}`)) continue;
    await creerTache(db, foyerId, t);
    ajoutees++;
  }
  return ajoutees;
});

export async function lireModeMenage(db: Db, foyerId: string): Promise<ModeMenage> {
  const valeur = await lireParametre<string>(db, foyerId, "menage:mode");
  return valeur === "minimum" ? "minimum" : "normal";
}

export const ecrireModeMenage = commande(async (db: Db, foyerId: string, mode: ModeMenage): Promise<void> => {
  await ecrireParametre(db, foyerId, "menage:mode", mode === "minimum" ? "minimum" : "normal");
});

export interface LotMenager {
  id: string;
  produit_id: string;
  nom: string;
  zone: string;
  niveau: Niveau;
  quantite: number | null;
  unite: string | null;
  date_peremption_estimee: string | null;
  magasin_prefere: "supermarche" | "marche" | null;
  unite_defaut: string | null;
}

/** Lots de produits ménagers actifs (type = 'menager') du foyer. */
export async function listerProduitsMenagers(db: Db, foyerId: string): Promise<LotMenager[]> {
  return db.getAllAsync<LotMenager>(
    `SELECT v.id, v.produit_id, v.nom, v.zone, v.niveau, v.quantite, v.unite, v.date_peremption_estimee, p.magasin_prefere, p.unite_defaut
     FROM v_stock_actif v JOIN produits p ON p.id = v.produit_id
     WHERE v.foyer_id = ? AND p.type = 'menager' AND p.deleted_at IS NULL
     ORDER BY v.nom, v.zone, v.id`,
    [foyerId],
  );
}

export interface MenagerManquant {
  produit_id: string;
  nom: string;
  niveau: Exclude<Niveau, "ok">;
  magasin_prefere: "supermarche" | "marche" | null;
  unite_defaut: string | null;
  sur_liste: number;
}

/** Produits ménagers connus du foyer dont le niveau effectif n’est plus « ok ». */
export async function produitsMenagersManquants(db: Db, foyerId: string): Promise<MenagerManquant[]> {
  const lignes = await db.getAllAsync<{ produit_id: string; nom: string; n_ok: number; n_bas: number; magasin_prefere: "supermarche" | "marche" | null; unite_defaut: string | null; sur_liste: number }>(
    `SELECT p.id AS produit_id, p.nom, p.magasin_prefere, p.unite_defaut,
       (SELECT COUNT(*) FROM v_stock_actif v WHERE v.produit_id = p.id AND v.niveau = 'ok') AS n_ok,
       (SELECT COUNT(*) FROM v_stock_actif v WHERE v.produit_id = p.id AND v.niveau = 'bas') AS n_bas,
       EXISTS (SELECT 1 FROM liste_courses l WHERE l.foyer_id = p.foyer_id AND l.produit_id = p.id AND l.coche = 0 AND l.deleted_at IS NULL) AS sur_liste
     FROM produits p WHERE p.foyer_id = ? AND p.type = 'menager' AND p.deleted_at IS NULL ORDER BY p.nom_normalise`,
    [foyerId],
  );
  return lignes
    .map((l) => ({ produit_id: l.produit_id, nom: l.nom, niveau: (l.n_ok > 0 ? "ok" : l.n_bas > 0 ? "bas" : "epuise") as Niveau, magasin_prefere: l.magasin_prefere, unite_defaut: l.unite_defaut, sur_liste: l.sur_liste }))
    .filter((l): l is MenagerManquant => l.niveau !== "ok")
    .map((l) => ({ ...l, niveau: l.niveau as Exclude<Niveau, "ok"> }));
}

/** Ajoute à la liste de courses les produits ménagers dont le niveau est bas ou épuisé. */
export const ajouterMenagersAListe = commande(async (db: Db, foyerId: string): Promise<number> => {
  const manquants = await produitsMenagersManquants(db, foyerId);
  let ajoutes = 0;
  for (const m of manquants) {
    if (m.sur_liste) continue;
    await ajouterArticle(db, { foyerId, produitId: m.produit_id, raison: m.niveau === "epuise" ? "epuise" : "fond", magasin: m.magasin_prefere, unite: m.unite_defaut });
    ajoutes++;
  }
  return ajoutes;
});
