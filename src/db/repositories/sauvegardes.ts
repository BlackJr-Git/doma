import { z } from "zod";
import type { Db, SqlParam } from "../driver";
import { commande } from "../transaction";
import { newId } from "../../lib/uuid";
import { exceptionsSchema, lireExceptions } from "./rappels";
import { preferencesSchema } from "./parametres";
import { normaliserNom } from "./produits";

const id = z.string().min(1).max(200);
const texte = z.string().max(10000);
const date = z.string().max(50).refine((v) => Number.isFinite(Date.parse(v)), "Date invalide");
const nullableDate = date.nullable();
const zone = z.enum(["frigo", "congelateur", "placard"]);
const niveau = z.enum(["ok", "bas", "epuise"]);
const magasin = z.enum(["supermarche", "marche"]).nullable();
const quantite = z.number().finite().positive().nullable();
const flag = z.union([z.literal(0), z.literal(1)]);
const traces = { updated_at: date, deleted_at: nullableDate };
const schemas = {
  rayons: z.object({ id, foyer_id: id, nom: texte.min(1), ordre: z.number().int(), ...traces }).strict(),
  produits: z.object({ id, foyer_id: id, nom: texte.min(1), nom_normalise: texte.min(1), categorie: texte.nullable(), type: z.enum(["alimentaire", "menager"]), rayon_id: id.nullable(), magasin_prefere: magasin, zone_conseillee: zone, duree_vie_frigo_j: z.number().int().nonnegative().nullable(), duree_vie_congelateur_j: z.number().int().nonnegative().nullable(), duree_vie_placard_j: z.number().int().nonnegative().nullable(), duree_vie_ouvert_j: z.number().int().nonnegative().nullable(), unite_defaut: texte.nullable(), conseil_conservation: texte.nullable(), created_at: date, ...traces }).strict(),
  liste_courses: z.object({ id, foyer_id: id, produit_id: id.nullable(), libelle_libre: texte.nullable(), quantite, unite: texte.nullable(), magasin, raison: z.enum(["fond", "epuise", "manuel", "assistant", "menu"]), coche: flag, date_coche: nullableDate, ajoute_au_stock: flag, created_at: date, ...traces }).strict(),
  stock_items: z.object({ id, foyer_id: id, produit_id: id, liste_course_id: id.nullable(), revision: z.number().int().nonnegative(), zone, niveau, quantite, unite: texte.nullable(), portions: z.number().int().positive().nullable(), date_entree: date, date_ouverture: nullableDate, date_congelation: nullableDate, date_peremption_estimee: nullableDate, date_peremption_connue: nullableDate, source: z.enum(["ticket", "dictee", "assistant", "liste", "manuel"]), statut: z.enum(["actif", "consomme", "jete"]), created_at: date, ...traces }).strict(),
  mouvements_stock: z.object({ id, foyer_id: id, stock_item_id: id.nullable(), produit_id: id, type: z.enum(["entree", "consomme", "jete", "transfert", "niveau"]), zone_depuis: zone.nullable(), zone_vers: zone.nullable(), niveau_vers: niveau.nullable(), source: texte.nullable(), date, annule_le: nullableDate }).strict(),
  liste_fond: z.object({ id, foyer_id: id, produit_id: id, declencheur: z.enum(["bas", "epuise"]), quantite_habituelle: quantite, unite: texte.nullable(), actif: flag, ...traces }).strict(),
  imports_ticket: z.object({ foyer_id: id, ligne_id: id, date }).strict(),
};
const donneesSchema = z.object({
  rayons: z.array(schemas.rayons).max(1000), produits: z.array(schemas.produits).max(10000),
  liste_courses: z.array(schemas.liste_courses).max(20000), stock_items: z.array(schemas.stock_items).max(20000),
  mouvements_stock: z.array(schemas.mouvements_stock).max(40000), liste_fond: z.array(schemas.liste_fond).max(10000), imports_ticket: z.array(schemas.imports_ticket).max(20000),
}).strict();
export const sauvegardeSchema = z.object({ format: z.literal("doma"), version: z.literal(1), schema: z.literal(6), exporteLe: date, foyer: z.object({ id, nom: texte.min(1) }).strict(), preferences: preferencesSchema, exceptions: exceptionsSchema.default([]), liensCourses: z.array(z.object({ articleId: id, lotId: id }).strict()).max(20000).default([]), donnees: donneesSchema }).strict();
export type Sauvegarde = z.infer<typeof sauvegardeSchema>;
export const tailleMaxSauvegarde = 10 * 1024 * 1024;
const tables = Object.keys(schemas) as (keyof typeof schemas)[];

export function validerSauvegarde(brut: unknown): Sauvegarde {
  const resultat = sauvegardeSchema.safeParse(brut);
  if (!resultat.success) throw new Error("Sauvegarde incompatible ou incomplète. Aucun foyer n’a été modifié.");
  const s = resultat.data;
  const ensembles = new Map<string, Set<string>>();
  let nombre = 0;
  for (const table of tables) {
    const ids = new Set<string>();
    for (const ligne of s.donnees[table]) {
      nombre++;
      if (ligne.foyer_id !== s.foyer.id) throw new Error("La sauvegarde mélange plusieurs foyers.");
      const cle = "id" in ligne ? ligne.id : ligne.ligne_id;
      if (ids.has(cle)) throw new Error("Identifiants dupliqués dans la sauvegarde.");
      ids.add(cle);
    }
    ensembles.set(table, ids);
  }
  if (nombre > 50000) throw new Error("Cette sauvegarde contient trop de lignes.");
  const reference = (table: string, valeur: string | null) => { if (valeur !== null && !ensembles.get(table)?.has(valeur)) throw new Error("Référence manquante dans la sauvegarde."); };
  for (const p of s.donnees.produits) reference("rayons", p.rayon_id);
  for (const l of s.donnees.liste_courses) { reference("produits", l.produit_id); if (!l.produit_id && !l.libelle_libre?.trim()) throw new Error("Article de courses incomplet."); }
  for (const l of s.donnees.stock_items) { reference("produits", l.produit_id); reference("liste_courses", l.liste_course_id); }
  for (const l of s.donnees.liste_fond) reference("produits", l.produit_id);
  const lots = new Map(s.donnees.stock_items.map((l) => [l.id, l]));
  for (const e of s.exceptions) reference("stock_items", e.lotId);
  const liens = new Set<string>();
  for (const lien of s.liensCourses) {
    reference("liste_courses", lien.articleId); reference("stock_items", lien.lotId);
    if (liens.has(lien.articleId) || lots.get(lien.lotId)?.liste_course_id !== lien.articleId) throw new Error("Lien d’achat incohérent.");
    liens.add(lien.articleId);
  }
  for (const m of s.donnees.mouvements_stock) {
    reference("produits", m.produit_id); reference("stock_items", m.stock_item_id);
    if (m.stock_item_id && lots.get(m.stock_item_id)?.produit_id !== m.produit_id) throw new Error("Mouvement incohérent.");
  }
  const noms = s.donnees.produits.filter((p) => !p.deleted_at).map((p) => normaliserNom(p.nom));
  if (new Set(noms).size !== noms.length) throw new Error("Produits actifs dupliqués.");
  return s;
}
export function lireSauvegarde(texteJSON: string): Sauvegarde {
  if (new TextEncoder().encode(texteJSON).length > tailleMaxSauvegarde) throw new Error("Fichier trop volumineux (10 Mo maximum).");
  let brut: unknown;
  try { brut = JSON.parse(texteJSON); } catch { throw new Error("Le fichier n’est pas un JSON valide."); }
  return validerSauvegarde(brut);
}
export const exporterFoyer = commande(async (db: Db, foyerId: string): Promise<Sauvegarde> => {
  const foyer = await db.getFirstAsync<{ id: string; nom: string }>("SELECT id, nom FROM foyers WHERE id = ?", [foyerId]);
  if (!foyer) throw new Error("Foyer introuvable.");
  const donnees: Record<string, unknown> = {};
  for (const table of tables) donnees[table] = await db.getAllAsync(`SELECT * FROM ${table} WHERE foyer_id = ?`, [foyerId]);
  const p = await db.getFirstAsync<{ valeur: string }>("SELECT valeur FROM parametres WHERE foyer_id = ? AND cle = 'preferences:v1'", [foyerId]);
  const liens = await db.getAllAsync<{ cle: string; valeur: string }>("SELECT cle, valeur FROM parametres WHERE foyer_id = ? AND cle LIKE 'liste_lot:%'", [foyerId]);
  const sauvegarde = validerSauvegarde({ format: "doma", version: 1, schema: 6, exporteLe: new Date().toISOString(), foyer, preferences: preferencesSchema.parse(p ? JSON.parse(p.valeur) : {}), exceptions: await lireExceptions(db, foyerId), liensCourses: liens.map((l) => ({ articleId: l.cle.slice(10), lotId: l.valeur })), donnees });
  if (new TextEncoder().encode(JSON.stringify(sauvegarde)).length > tailleMaxSauvegarde) throw new Error("Le foyer dépasse la limite de sauvegarde de 10 Mo. Aucun fichier incomplet n’a été créé.");
  return sauvegarde;
});
export const restaurerCopie = commande(async (db: Db, brut: unknown): Promise<string> => {
  const s = validerSauvegarde(brut);
  const foyerId = newId();
  const ids = new Map<string, string>();
  for (const table of tables) for (const l of s.donnees[table]) if ("id" in l) ids.set(`${table}:${l.id}`, newId());
  const remapper = (table: string, valeur: unknown) => valeur == null ? null : ids.get(`${table}:${valeur}`)!;
  await db.runAsync("INSERT INTO foyers (id, nom, origine_sauvegarde) VALUES (?, ?, ?)", [foyerId, `${s.foyer.nom} · copie`, s.exporteLe]);
  for (const table of tables) {
    for (const original of s.donnees[table]) {
      const l: Record<string, unknown> = { ...original, foyer_id: foyerId };
      if ("id" in l) l.id = remapper(table, l.id);
      if ("produit_id" in l) l.produit_id = remapper("produits", l.produit_id);
      if ("rayon_id" in l) l.rayon_id = remapper("rayons", l.rayon_id);
      if ("stock_item_id" in l) l.stock_item_id = remapper("stock_items", l.stock_item_id);
      if ("liste_course_id" in l) l.liste_course_id = remapper("liste_courses", l.liste_course_id);
      if (table === "produits") l.nom_normalise = normaliserNom(String(l.nom));
      const cles = Object.keys(l);
      await db.runAsync(`INSERT INTO ${table} (${cles.join(",")}) VALUES (${cles.map(() => "?").join(",")})`, cles.map((c) => l[c] as SqlParam));
    }
  }
  for (const lien of s.liensCourses) await db.runAsync("INSERT INTO parametres (foyer_id, cle, valeur) VALUES (?, ?, ?)", [foyerId, `liste_lot:${remapper("liste_courses", lien.articleId)}`, remapper("stock_items", lien.lotId)]);
  await db.runAsync("INSERT INTO parametres (foyer_id, cle, valeur) VALUES (?, 'rappels:exceptions', ?)", [foyerId, JSON.stringify(s.exceptions.map((e) => ({ ...e, lotId: remapper("stock_items", e.lotId) }))) ]);
  await db.runAsync("INSERT INTO parametres (foyer_id, cle, valeur) VALUES (?, 'preferences:v1', ?)", [foyerId, JSON.stringify(s.preferences)]);
  await db.runAsync("INSERT INTO parametres (foyer_id, cle, valeur) VALUES (?, 'demarrage:v1', ?)", [foyerId, JSON.stringify({ termine: true })]);
  return foyerId;
});
