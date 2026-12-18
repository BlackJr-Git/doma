import { z } from "zod";
import { recetteSchema, type EntreeRecette, type ContenuRecette } from "../../../server/recettes";
import type { Db } from "../driver";
import { commande } from "../transaction";
import { newId } from "../../lib/uuid";
import { normaliserNom } from "./produits";

const nom = z.string().trim().min(1).max(200);
const duree = z.number().int().min(0).max(1440).nullable().default(null);
export { recetteSchema, ingredientRecetteSchema, type EntreeRecette, type ContenuRecette } from "../../../server/recettes";
export type Recette = ContenuRecette & { id: string; revision: number; createdAt: string; updatedAt: string };
const identifiant = z.string().min(1).max(200);
const date = z.string().max(50).refine((v) => Number.isFinite(Date.parse(v)), "Date invalide");
const traces = { created_at: date, updated_at: date, deleted_at: date.nullable() };
const equipementsJSON = z.string().max(10000).refine((v) => {
  try { return recetteSchema.shape.equipements.safeParse(JSON.parse(v)).success; } catch { return false; }
}, "Équipement invalide");
const brouillonJSON = z.string().max(200000).refine((v) => { try { const contenu = JSON.parse(v); return contenu !== null && typeof contenu === "object" && !Array.isArray(contenu); } catch { return false; } }, "Brouillon invalide");
export const lignesRecettesSchema = {
  brouillons_recette: z.object({ foyer_id: identifiant, cle: identifiant, donnees: brouillonJSON, updated_at: date }).strict(),
  recettes: z.object({ id: identifiant, foyer_id: identifiant, titre: nom, titre_normalise: nom, portions: z.number().int().min(1).max(100), preparation_min: duree, cuisson_min: duree, equipements: equipementsJSON, source: recetteSchema.shape.source, revision: z.number().int().nonnegative(), ...traces }).strict(),
  recette_ingredients: z.object({ id: identifiant, foyer_id: identifiant, recette_id: identifiant, produit_id: identifiant.nullable(), libelle: nom, quantite: z.number().finite().positive().nullable(), unite: z.string().max(50).nullable(), confiance: z.number().min(0).max(1).nullable(), ordre: z.number().int().nonnegative(), ...traces }).strict(),
  recette_etapes: z.object({ id: identifiant, foyer_id: identifiant, recette_id: identifiant, texte: z.string().trim().min(1).max(4000), ordre: z.number().int().nonnegative(), ...traces }).strict(),
};
type Entete = z.infer<typeof lignesRecettesSchema.recettes>;
type Ingredient = z.infer<typeof lignesRecettesSchema.recette_ingredients>;
export const lireRecette = commande(async (db: Db, foyerId: string, id: string): Promise<Recette | null> => {
  const r = await db.getFirstAsync<Entete>("SELECT * FROM recettes WHERE id = ? AND foyer_id = ? AND deleted_at IS NULL", [id, foyerId]);
  if (!r) return null;
  const ingredients = await db.getAllAsync<Ingredient>("SELECT * FROM recette_ingredients WHERE recette_id = ? AND foyer_id = ? AND deleted_at IS NULL ORDER BY ordre", [id, foyerId]);
  const etapes = await db.getAllAsync<{ texte: string }>("SELECT texte FROM recette_etapes WHERE recette_id = ? AND foyer_id = ? AND deleted_at IS NULL ORDER BY ordre", [id, foyerId]);
  const contenu = recetteSchema.parse({ titre: r.titre, portions: r.portions, preparationMin: r.preparation_min, cuissonMin: r.cuisson_min, equipements: JSON.parse(r.equipements), source: r.source, ingredients: ingredients.map((i) => ({ libelle: i.libelle, produitId: i.produit_id, quantite: i.quantite, unite: i.unite, confiance: i.confiance })), etapes: etapes.map((e) => e.texte) });
  return { ...contenu, id: r.id, revision: r.revision, createdAt: r.created_at, updatedAt: r.updated_at };
});
export async function listerRecettes(db: Db, foyerId: string, recherche = ""): Promise<{ id: string; titre: string; portions: number; preparationMin: number | null; cuissonMin: number | null; revision: number }[]> {
  const lignes = await db.getAllAsync<Entete>("SELECT * FROM recettes WHERE foyer_id = ? AND deleted_at IS NULL ORDER BY titre_normalise, id", [foyerId]);
  const mots = normaliserNom(recherche).split(" ").filter(Boolean);
  return lignes.filter((r) => mots.every((m) => r.titre_normalise.includes(m))).map((r) => ({ id: r.id, titre: r.titre, portions: r.portions, preparationMin: r.preparation_min, cuissonMin: r.cuisson_min, revision: r.revision }));
}
export const sauverRecette = commande(async (db: Db, foyerId: string, entree: EntreeRecette, cible?: { id: string; revision: number }): Promise<string> => {
  const r = recetteSchema.parse(entree); const id = cible?.id ?? newId(); const maintenant = new Date().toISOString();
  for (const i of r.ingredients) if (i.produitId) {
    const p = await db.getFirstAsync("SELECT id FROM produits WHERE id = ? AND foyer_id = ? AND type = 'alimentaire' AND deleted_at IS NULL", [i.produitId, foyerId]);
    if (!p) throw new Error("Cet ingrédient doit être associé à un produit alimentaire de ce foyer.");
  }
  const valeurs = [r.titre, normaliserNom(r.titre), r.portions, r.preparationMin, r.cuissonMin, JSON.stringify(r.equipements), r.source];
  if (cible) {
    const resultat = await db.runAsync("UPDATE recettes SET titre = ?, titre_normalise = ?, portions = ?, preparation_min = ?, cuisson_min = ?, equipements = ?, source = ?, updated_at = ?, revision = revision + 1 WHERE id = ? AND foyer_id = ? AND revision = ? AND deleted_at IS NULL", [...valeurs, maintenant, id, foyerId, cible.revision]);
    if (!resultat.changes) throw new Error("Cette recette a été modifiée ou archivée. Rechargez-la avant d’enregistrer.");
    for (const table of ["recette_ingredients", "recette_etapes"]) await db.runAsync(`UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE recette_id = ? AND foyer_id = ? AND deleted_at IS NULL`, [maintenant, maintenant, id, foyerId]);
  } else await db.runAsync("INSERT INTO recettes (titre, titre_normalise, portions, preparation_min, cuisson_min, equipements, source, id, foyer_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [...valeurs, id, foyerId, maintenant, maintenant]);
  for (const [ordre, i] of r.ingredients.entries()) await db.runAsync("INSERT INTO recette_ingredients (id, foyer_id, recette_id, produit_id, libelle, quantite, unite, confiance, ordre, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [newId(), foyerId, id, i.produitId, i.libelle, i.quantite, i.unite, i.confiance, ordre, maintenant, maintenant]);
  for (const [ordre, texte] of r.etapes.entries()) await db.runAsync("INSERT INTO recette_etapes (id, foyer_id, recette_id, texte, ordre, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)", [newId(), foyerId, id, texte, ordre, maintenant, maintenant]);
  await db.runAsync("DELETE FROM brouillons_recette WHERE foyer_id = ? AND cle = ?", [foyerId, cible?.id ?? "nouvelle"]);
  return id;
});
export const archiverRecette = commande(async (db: Db, foyerId: string, id: string, revision: number) => {
  const maintenant = new Date().toISOString();
  const r = await db.runAsync("UPDATE recettes SET deleted_at = ?, updated_at = ?, revision = revision + 1 WHERE id = ? AND foyer_id = ? AND revision = ? AND deleted_at IS NULL", [maintenant, maintenant, id, foyerId, revision]);
  if (!r.changes) throw new Error("Cette recette a été modifiée ou n’est plus disponible.");
});
export const sauverBrouillonRecette = commande(async (db: Db, foyerId: string, cle: string, donnees: unknown) => {
  identifiant.parse(cle);
  const texte = JSON.stringify(donnees);
  if (!texte || new TextEncoder().encode(texte).length > 200000) throw new Error("Ce brouillon est trop volumineux.");
  brouillonJSON.parse(texte);
  await db.runAsync("INSERT INTO brouillons_recette (foyer_id, cle, donnees, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(foyer_id, cle) DO UPDATE SET donnees = excluded.donnees, updated_at = excluded.updated_at", [foyerId, cle, texte, new Date().toISOString()]);
});
export const abandonnerBrouillonRecette = commande(async (db: Db, foyerId: string, cle: string) => {
  await db.runAsync("DELETE FROM brouillons_recette WHERE foyer_id = ? AND cle = ?", [foyerId, cle]);
});
export async function lireBrouillonRecette<T = Record<string, unknown>>(db: Db, foyerId: string, cle: string): Promise<T | null> {
  const r = await db.getFirstAsync<{ donnees: string }>("SELECT donnees FROM brouillons_recette WHERE foyer_id = ? AND cle = ?", [foyerId, cle]);
  return r ? JSON.parse(r.donnees) as T : null;
}
