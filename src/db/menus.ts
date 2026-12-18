import { z } from "zod";
import { recetteSchema, type ContenuRecette } from "../../server/recettes";
import { jourLocal } from "./rules/reservations";

const id = z.string().min(1).max(200);
const date = z.string().max(50).refine((v) => Number.isFinite(Date.parse(v)), "Date invalide");
export const dateSoirSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => jourLocal(v) === v, "Date de repas invalide");
export const fenetreMenusSchema = z.object({ debut: dateSoirSchema, fin: dateSoirSchema }).strict().refine((v) => v.debut <= v.fin && Date.parse(`${v.fin}T12:00:00Z`) - Date.parse(`${v.debut}T12:00:00Z`) < 31 * 86400000, "Choisissez une période de 31 jours maximum.");
export type FenetreMenus = z.infer<typeof fenetreMenusSchema>;
export const typeSoirSchema = z.enum(["recette", "restes", "sortie", "libre"]);
const snapshot = z.string().max(600000).refine((v) => { try { return recetteSchema.safeParse(JSON.parse(v)).success; } catch { return false; } }, "Version de recette invalide");
export const lignesMenusSchema = {
  repas_planifies: z.object({ id, foyer_id: id, date_soir: dateSoirSchema, type: typeSoirSchema, titre: z.string().trim().min(1).max(200), recette_id: id.nullable(), recette_revision: z.number().int().nonnegative().nullable(), recette_snapshot: snapshot.nullable(), portions: z.number().int().min(1).max(100).nullable(), statut: z.enum(["prevu", "cuisine", "annule"]), revision: z.number().int().nonnegative(), derniere_commande_id: id.nullable(), created_at: date, updated_at: date }).strict(),
  reservations_repas: z.object({ id, foyer_id: id, repas_id: id, ingredient_cle: id, produit_id: id.nullable(), libelle: z.string().trim().min(1).max(200), quantite: z.number().finite().positive().nullable(), unite: z.string().max(50).nullable(), etat: z.enum(["disponible", "partiel", "incertain", "manquant"]), manquant: z.number().finite().nonnegative().nullable(), partage: z.union([z.literal(0), z.literal(1)]) }).strict(),
  allocations_repas: z.object({ id, foyer_id: id, reservation_id: id, stock_item_id: id, revision_lot: z.number().int().nonnegative(), ordre: z.number().int().nonnegative(), quantite: z.number().finite().positive().nullable(), unite: z.string().max(50).nullable() }).strict(),
  contributions_courses: z.object({ id, foyer_id: id, liste_course_id: id, repas_id: id.nullable(), origine: z.enum(["manuel", "fond", "epuise", "assistant", "menu"]), origine_cle: id, quantite: z.number().finite().positive().nullable(), unite: z.string().max(50).nullable(), prioritaire: z.union([z.literal(0), z.literal(1)]) }).strict(),
};
export type LigneRepas = z.infer<typeof lignesMenusSchema.repas_planifies>;
export type Repas = { id: string; dateSoir: string; type: z.infer<typeof typeSoirSchema>; titre: string; recetteId: string | null; recetteRevision: number | null; recette: ContenuRecette | null; portions: number | null; statut: LigneRepas["statut"]; revision: number };
export function decoderRepas(l: LigneRepas): Repas {
  return { id: l.id, dateSoir: l.date_soir, type: l.type, titre: l.titre, recetteId: l.recette_id, recetteRevision: l.recette_revision, recette: l.recette_snapshot ? recetteSchema.parse(JSON.parse(l.recette_snapshot)) : null, portions: l.portions, statut: l.statut, revision: l.revision };
}
export function semaineDu(jour: string): string[] {
  dateSoirSchema.parse(jour);
  const debut = new Date(`${jour}T12:00:00`); debut.setDate(debut.getDate() - (debut.getDay() + 6) % 7);
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(debut); d.setDate(d.getDate() + i); return jourLocal(d.toISOString())!; });
}
