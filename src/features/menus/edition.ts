import { z } from "zod";
import { recetteSchema, type ContenuRecette } from "../../../server/recettes";
import { newId } from "../../lib/uuid";

const champ = z.string().max(20000);
export const editionRecetteSchema = z.object({
  version: z.literal(1), titre: champ, portions: champ, preparationMin: champ, cuissonMin: champ,
  equipements: champ, texteSource: champ, source: z.enum(["manuel", "photo", "dictee", "ia"]),
  revision: z.number().int().nonnegative().nullable(),
  ingredients: z.array(z.object({ cle: z.string(), libelle: champ, quantite: champ, unite: champ, produitId: z.string().nullable(), confiance: z.number().min(0).max(1).nullable() }).strict()).max(100),
  etapes: z.array(z.object({ cle: z.string(), texte: champ }).strict()).max(100),
  incertitudes: z.array(z.string().max(500)).max(100),
}).strict();
export type EditionRecette = z.infer<typeof editionRecetteSchema>;
export function ingredientVide(): EditionRecette["ingredients"][number] { return { cle: newId(), libelle: "", quantite: "", unite: "", produitId: null, confiance: null }; }
export function creerEdition(recette?: ContenuRecette, revision: number | null = null): EditionRecette {
  return { version: 1, titre: recette?.titre ?? "", portions: String(recette?.portions ?? 1), preparationMin: recette?.preparationMin == null ? "" : String(recette.preparationMin), cuissonMin: recette?.cuissonMin == null ? "" : String(recette.cuissonMin), equipements: recette?.equipements.join(", ") ?? "", texteSource: "", source: recette?.source ?? "manuel", revision, ingredients: recette?.ingredients.map((i) => ({ ...i, cle: newId(), quantite: i.quantite == null ? "" : String(i.quantite).replace(".", ","), unite: i.unite ?? "" })) ?? [ingredientVide()], etapes: recette?.etapes.map((texte) => ({ cle: newId(), texte })) ?? [{ cle: newId(), texte: "" }], incertitudes: [] };
}
function nombre(v: string, label: string): number | null {
  if (!v.trim()) return null;
  if (!/^\d+(?:[.,]\d*)?$/.test(v.trim())) throw new Error(`${label} : indiquez un nombre ou laissez le champ vide.`);
  return Number(v.trim().replace(",", "."));
}
export function validerEdition(edition: EditionRecette): ContenuRecette {
  const v = editionRecetteSchema.parse(edition);
  return recetteSchema.parse({ titre: v.titre, portions: nombre(v.portions, "Portions"), preparationMin: nombre(v.preparationMin, "Préparation"), cuissonMin: nombre(v.cuissonMin, "Cuisson"), equipements: v.equipements.split(",").map((s) => s.trim()).filter(Boolean), source: v.source, ingredients: v.ingredients.map((i) => ({ libelle: i.libelle, quantite: nombre(i.quantite, i.libelle || "Quantité"), unite: i.unite.trim() || null, produitId: i.produitId, confiance: i.confiance })), etapes: v.etapes.map((e) => e.texte) });
}
