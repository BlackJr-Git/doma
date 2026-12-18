import { z } from "zod";
import type { Db, SqlParam } from "../driver";
import { commande } from "../transaction";
import { newId } from "../../lib/uuid";
import { exceptionsSchema, lireExceptions } from "./rappels";
import { preferencesSchema } from "./parametres";
import { normaliserNom } from "./produits";
import { lignesRecettesSchema, recetteSchema } from "./recettes";
import { fenetreMenusSchema, lignesMenusSchema } from "../menus";
import { lireFenetreCoursesMenus, reconcilierCoursesMenus } from "./besoinsMenus";
import { reconcilierReservations } from "./reservations";
import { lirePreferencesCuisine, preferencesCuisineSchema } from "./preferencesCuisine";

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
const schemasV1 = {
  rayons: z.object({ id, foyer_id: id, nom: texte.min(1), ordre: z.number().int(), ...traces }).strict(),
  produits: z.object({ id, foyer_id: id, nom: texte.min(1), nom_normalise: texte.min(1), categorie: texte.nullable(), type: z.enum(["alimentaire", "menager"]), rayon_id: id.nullable(), magasin_prefere: magasin, zone_conseillee: zone, duree_vie_frigo_j: z.number().int().nonnegative().nullable(), duree_vie_congelateur_j: z.number().int().nonnegative().nullable(), duree_vie_placard_j: z.number().int().nonnegative().nullable(), duree_vie_ouvert_j: z.number().int().nonnegative().nullable(), unite_defaut: texte.nullable(), conseil_conservation: texte.nullable(), created_at: date, ...traces }).strict(),
  liste_courses: z.object({ id, foyer_id: id, produit_id: id.nullable(), libelle_libre: texte.nullable(), quantite, unite: texte.nullable(), magasin, raison: z.enum(["fond", "epuise", "manuel", "assistant", "menu"]), coche: flag, date_coche: nullableDate, ajoute_au_stock: flag, created_at: date, ...traces }).strict(),
  stock_items: z.object({ id, foyer_id: id, produit_id: id, liste_course_id: id.nullable(), revision: z.number().int().nonnegative(), zone, niveau, quantite, unite: texte.nullable(), portions: z.number().int().positive().nullable(), date_entree: date, date_ouverture: nullableDate, date_congelation: nullableDate, date_peremption_estimee: nullableDate, date_peremption_connue: nullableDate, source: z.enum(["ticket", "dictee", "assistant", "liste", "manuel"]), statut: z.enum(["actif", "consomme", "jete"]), created_at: date, ...traces }).strict(),
  mouvements_stock: z.object({ id, foyer_id: id, stock_item_id: id.nullable(), produit_id: id, type: z.enum(["entree", "consomme", "jete", "transfert", "niveau"]), zone_depuis: zone.nullable(), zone_vers: zone.nullable(), niveau_vers: niveau.nullable(), source: texte.nullable(), date, annule_le: nullableDate }).strict(),
  liste_fond: z.object({ id, foyer_id: id, produit_id: id, declencheur: z.enum(["bas", "epuise"]), quantite_habituelle: quantite, unite: texte.nullable(), actif: flag, ...traces }).strict(),
  imports_ticket: z.object({ foyer_id: id, ligne_id: id, date }).strict(),
};
const schemas = { ...schemasV1, ...lignesRecettesSchema, ...lignesMenusSchema };
const donneesV1Schema = z.object({
  rayons: z.array(schemas.rayons).max(1000), produits: z.array(schemas.produits).max(10000),
  liste_courses: z.array(schemas.liste_courses).max(20000), stock_items: z.array(schemas.stock_items).max(20000),
  mouvements_stock: z.array(schemas.mouvements_stock).max(40000), liste_fond: z.array(schemas.liste_fond).max(10000), imports_ticket: z.array(schemas.imports_ticket).max(20000),
}).strict();
const sauvegardeV1Schema = z.object({ format: z.literal("doma"), version: z.literal(1), schema: z.literal(6), exporteLe: date, foyer: z.object({ id, nom: texte.min(1) }).strict(), preferences: preferencesSchema, exceptions: exceptionsSchema.default([]), liensCourses: z.array(z.object({ articleId: id, lotId: id }).strict()).max(20000).default([]), donnees: donneesV1Schema }).strict();
const donneesSchema = donneesV1Schema.extend({ brouillons_recette: z.array(schemas.brouillons_recette).max(100), recettes: z.array(schemas.recettes).max(5000), recette_ingredients: z.array(schemas.recette_ingredients).max(20000), recette_etapes: z.array(schemas.recette_etapes).max(20000) });
const sauvegardeV2Schema = sauvegardeV1Schema.extend({ version: z.literal(2), schema: z.literal(7), cuisine: preferencesCuisineSchema, donnees: donneesSchema });
const sauvegardeV3Schema = sauvegardeV2Schema.extend({ version: z.literal(3), schema: z.literal(8), fenetreMenus: fenetreMenusSchema.nullable().default(null), donnees: donneesSchema.extend({ repas_planifies: z.array(schemas.repas_planifies).max(10000), reservations_repas: z.array(schemas.reservations_repas).max(20000), allocations_repas: z.array(schemas.allocations_repas).max(20000), contributions_courses: z.array(schemas.contributions_courses).max(20000) }) });
export const sauvegardeSchema = z.discriminatedUnion("version", [sauvegardeV1Schema, sauvegardeV2Schema, sauvegardeV3Schema]);
export type Sauvegarde = z.infer<typeof sauvegardeV3Schema>;
export const tailleMaxSauvegarde = 10 * 1024 * 1024;
const tables = Object.keys(schemas) as (keyof typeof schemas)[];

export function validerSauvegarde(brut: unknown): Sauvegarde {
  const resultat = sauvegardeSchema.safeParse(brut);
  if (!resultat.success) throw new Error("Sauvegarde incompatible ou incomplète. Aucun foyer n’a été modifié.");
  const ancien = resultat.data;
  const precedent = ancien.version === 1 ? { ...ancien, version: 2 as const, schema: 7 as const, cuisine: preferencesCuisineSchema.parse({}), donnees: { ...ancien.donnees, brouillons_recette: [], recettes: [], recette_ingredients: [], recette_etapes: [] } } : ancien;
  const s: Sauvegarde = precedent.version === 2 ? { ...precedent, version: 3, schema: 8, fenetreMenus: null, donnees: { ...precedent.donnees, repas_planifies: [], reservations_repas: [], allocations_repas: [], contributions_courses: precedent.donnees.liste_courses.map((l) => ({ id: l.id, foyer_id: l.foyer_id, liste_course_id: l.id, repas_id: null, origine: l.raison === "menu" ? "manuel" as const : l.raison, origine_cle: l.id, quantite: l.quantite, unite: l.unite, prioritaire: 0 as const })) } } : precedent;
  const ensembles = new Map<string, Set<string>>();
  let nombre = 0;
  for (const table of tables) {
    const ids = new Set<string>();
    for (const ligne of s.donnees[table]) {
      nombre++;
      if (ligne.foyer_id !== s.foyer.id) throw new Error("La sauvegarde mélange plusieurs foyers.");
      const cle = "id" in ligne ? ligne.id : "ligne_id" in ligne ? ligne.ligne_id : ligne.cle;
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
  for (const i of s.donnees.recette_ingredients) { reference("recettes", i.recette_id); reference("produits", i.produit_id); }
  for (const e of s.donnees.recette_etapes) reference("recettes", e.recette_id);
  const lots = new Map(s.donnees.stock_items.map((l) => [l.id, l]));
  const repas = new Map(s.donnees.repas_planifies.map((r) => [r.id, r]));
  const soirs = new Set<string>();
  const contenus = new Map<string, z.infer<typeof recetteSchema>>();
  for (const r of repas.values()) {
    reference("recettes", r.recette_id);
    if (r.statut !== "annule") { if (soirs.has(r.date_soir)) throw new Error("Plusieurs repas occupent le même soir."); soirs.add(r.date_soir); }
    if (r.type === "recette") {
      if (!r.recette_id || r.recette_snapshot === null || r.recette_revision === null || r.portions === null) throw new Error("Repas incomplet.");
      const recette = recetteSchema.parse(JSON.parse(r.recette_snapshot)); contenus.set(r.id, recette);
      for (const i of recette.ingredients) reference("produits", i.produitId);
    } else if (r.recette_id !== null || r.recette_revision !== null || r.recette_snapshot !== null) throw new Error("Case de planning incohérente.");
  }
  const reservations = new Map(s.donnees.reservations_repas.map((r) => [r.id, r]));
  const besoins = new Set<string>();
  for (const r of reservations.values()) {
    reference("repas_planifies", r.repas_id); reference("produits", r.produit_id);
    const m = repas.get(r.repas_id)!; const indice = Number(r.ingredient_cle);
    const recette = contenus.get(m.id); const ingredient = recette?.ingredients[indice];
    const cle = `${r.repas_id}:${r.ingredient_cle}`;
    if (!ingredient || String(indice) !== r.ingredient_cle || m.statut !== "prevu" || besoins.has(cle) || ingredient.produitId !== r.produit_id || ingredient.unite !== r.unite || ingredient.libelle !== r.libelle) throw new Error("Réservation de repas incohérente.");
    const attendu = ingredient.quantite === null ? null : ingredient.quantite * m.portions! / recette!.portions;
    if (attendu !== r.quantite || (r.manquant !== null && r.quantite !== null && r.manquant > r.quantite)) throw new Error("Quantité réservée incohérente.");
    besoins.add(cle);
  }
  const allocations = new Set<string>(); const ordresAllocations = new Set<string>();
  for (const a of s.donnees.allocations_repas) {
    reference("reservations_repas", a.reservation_id); reference("stock_items", a.stock_item_id);
    const r = reservations.get(a.reservation_id)!; const lot = lots.get(a.stock_item_id)!;
    const cle = `${a.reservation_id}:${a.stock_item_id}`; const ordre = `${a.reservation_id}:${a.ordre}`;
    if (allocations.has(cle) || ordresAllocations.has(ordre) || lot.produit_id !== r.produit_id || lot.statut !== "actif" || lot.deleted_at || lot.revision !== a.revision_lot || lot.niveau === "epuise" || (a.quantite !== null && lot.niveau !== "ok")) throw new Error("Allocation de stock incohérente.");
    allocations.add(cle); ordresAllocations.add(ordre);
  }
  const contributions = new Set<string>();
  for (const c of s.donnees.contributions_courses) {
    reference("liste_courses", c.liste_course_id); reference("repas_planifies", c.repas_id);
    const cle = JSON.stringify([c.liste_course_id, c.origine, c.origine_cle]);
    if (contributions.has(cle) || (c.origine === "menu" && (!c.repas_id || c.prioritaire))) throw new Error("Origine de courses incohérente.");
    contributions.add(cle);
  }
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
  const indexOrdres = (lignes: { recette_id: string; ordre: number; deleted_at: string | null }[]) => {
    const index = new Map<string, Set<number>>();
    for (const l of lignes) if (!l.deleted_at) {
      const ordres = index.get(l.recette_id) ?? new Set<number>();
      if (ordres.has(l.ordre)) throw new Error("Ordre de recette incohérent.");
      ordres.add(l.ordre); index.set(l.recette_id, ordres);
    }
    return index;
  };
  const ingredients = indexOrdres(s.donnees.recette_ingredients); const etapes = indexOrdres(s.donnees.recette_etapes);
  for (const r of s.donnees.recettes.filter((r) => !r.deleted_at)) if (!ingredients.get(r.id)?.size || ingredients.get(r.id)!.size > 100 || !etapes.get(r.id)?.size || etapes.get(r.id)!.size > 100) throw new Error("Recette incomplète dans la sauvegarde.");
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
  await reconcilierReservations(db, foyerId);
  await reconcilierCoursesMenus(db, foyerId);
  const fenetre = await lireFenetreCoursesMenus(db, foyerId);
  const donnees: Record<string, unknown> = {};
  for (const table of tables) donnees[table] = await db.getAllAsync(`SELECT * FROM ${table} WHERE foyer_id = ?`, [foyerId]);
  const p = await db.getFirstAsync<{ valeur: string }>("SELECT valeur FROM parametres WHERE foyer_id = ? AND cle = 'preferences:v1'", [foyerId]);
  const liens = await db.getAllAsync<{ cle: string; valeur: string }>("SELECT cle, valeur FROM parametres WHERE foyer_id = ? AND cle LIKE 'liste_lot:%'", [foyerId]);
  const sauvegarde = validerSauvegarde({ format: "doma", version: 3, schema: 8, fenetreMenus: fenetre ? { debut: fenetre.debut, fin: fenetre.fin } : null, cuisine: await lirePreferencesCuisine(db, foyerId), exporteLe: new Date().toISOString(), foyer, preferences: preferencesSchema.parse(p ? JSON.parse(p.valeur) : {}), exceptions: await lireExceptions(db, foyerId), liensCourses: liens.map((l) => ({ articleId: l.cle.slice(10), lotId: l.valeur })), donnees });
  if (new TextEncoder().encode(JSON.stringify(sauvegarde)).length > tailleMaxSauvegarde) throw new Error("Le foyer dépasse la limite de sauvegarde de 10 Mo. Aucun fichier incomplet n’a été créé.");
  return sauvegarde;
});
export const restaurerCopie = commande(async (db: Db, brut: unknown): Promise<string> => {
  const s = validerSauvegarde(brut);
  const foyerId = newId();
  const ids = new Map<string, string>();
  for (const table of tables) for (const l of s.donnees[table]) if ("id" in l) ids.set(`${table}:${l.id}`, newId());
  const remapper = (table: string, valeur: unknown) => valeur == null ? null : ids.get(`${table}:${valeur}`)!;
  const remapperBrouillon = (valeur: unknown, profondeur = 0): unknown => {
    if (profondeur > 30) throw new Error("Brouillon trop imbriqué.");
    if (Array.isArray(valeur)) return valeur.map((v) => remapperBrouillon(v, profondeur + 1));
    if (!valeur || typeof valeur !== "object") return valeur;
    return Object.fromEntries(Object.entries(valeur).map(([cle, v]) => [cle, ["produitId", "produit_id"].includes(cle) ? remapper("produits", v) ?? null : ["recetteId", "recette_id"].includes(cle) ? remapper("recettes", v) ?? null : remapperBrouillon(v, profondeur + 1)]));
  };
  await db.runAsync("INSERT INTO foyers (id, nom, origine_sauvegarde) VALUES (?, ?, ?)", [foyerId, `${s.foyer.nom} · copie`, s.exporteLe]);
  for (const table of tables) {
    for (const original of s.donnees[table]) {
      const l: Record<string, unknown> = { ...original, foyer_id: foyerId };
      if ("id" in l) l.id = remapper(table, l.id);
      if ("produit_id" in l) l.produit_id = remapper("produits", l.produit_id);
      if ("rayon_id" in l) l.rayon_id = remapper("rayons", l.rayon_id);
      if ("recette_id" in l) l.recette_id = remapper("recettes", l.recette_id);
      if ("repas_id" in l) l.repas_id = remapper("repas_planifies", l.repas_id);
      if ("reservation_id" in l) l.reservation_id = remapper("reservations_repas", l.reservation_id);
      if (table === "contributions_courses") { l.origine_cle = l.origine === "menu" ? `${l.repas_id}:${String(l.origine_cle).split(":").at(-1)}` : remapper("liste_courses", l.origine_cle) ?? l.origine_cle; }
      if (table === "repas_planifies") {
        l.derniere_commande_id = null;
        if (l.recette_snapshot) { const r = recetteSchema.parse(JSON.parse(String(l.recette_snapshot))); l.recette_snapshot = JSON.stringify({ ...r, ingredients: r.ingredients.map((i) => ({ ...i, produitId: remapper("produits", i.produitId) })) }); }
      }
      if (table === "recettes") l.titre_normalise = normaliserNom(String(l.titre));
      if (table === "brouillons_recette") { l.cle = remapper("recettes", l.cle) ?? l.cle; l.donnees = JSON.stringify(remapperBrouillon(JSON.parse(String(l.donnees)))); }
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
  await db.runAsync("INSERT INTO parametres (foyer_id, cle, valeur) VALUES (?, 'cuisine:v1', ?)", [foyerId, JSON.stringify(s.cuisine)]);
  await db.runAsync("INSERT INTO parametres (foyer_id, cle, valeur) VALUES (?, 'demarrage:v1', ?)", [foyerId, JSON.stringify({ termine: true })]);
  if (s.fenetreMenus) await db.runAsync("INSERT INTO parametres (foyer_id, cle, valeur) VALUES (?, 'menus:fenetre:v1', ?)", [foyerId, JSON.stringify({ ...s.fenetreMenus, commandeId: null })]);
  return foyerId;
});
