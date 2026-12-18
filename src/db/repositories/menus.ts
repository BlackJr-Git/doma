import { z } from "zod";
import type { Db } from "../driver";
import { commande } from "../transaction";
import { dateSoirSchema, decoderRepas, typeSoirSchema, type LigneRepas, type Repas } from "../menus";
import { jourLocal, reserverIngredients, type ReservationIngredient } from "../rules/reservations";
import { newId } from "../../lib/uuid";
import { lireFenetreCoursesMenus, reconcilierCoursesMenus, projeterCoursesApresRepas, type ImpactCoursesMenus } from "./besoinsMenus";
import { lireRecette, type ContenuRecette } from "./recettes";
import { listerStockActif } from "./stock";
import { besoinsDesRepas, lireReservations, reconcilierReservations } from "./reservations";

const entreeSchema = z.object({
  id: z.string().min(1).max(200).optional(), revision: z.number().int().nonnegative().optional(),
  dateSoir: dateSoirSchema, type: typeSoirSchema,
  recetteId: z.string().min(1).max(200).nullable().default(null),
  portions: z.number().int().min(1).max(100).nullable().default(null),
  libelle: z.string().trim().max(200).default(""), actualiserRecette: z.boolean().default(false),
}).strict().refine((v) => Boolean(v.id) === (v.revision !== undefined), "Rechargez le repas avant de le modifier.")
  .refine((v) => v.type === "recette" ? Boolean(v.recetteId && v.portions) : v.recetteId === null, "Choisissez une recette et ses portions, ou une case libre.");
export type EntreePlanification = z.input<typeof entreeSchema>;
export interface ApercuRepas { id: string; commandeId: string; entree: EntreePlanification; ligne: LigneRepas; signature: string; reservations: ReservationIngredient[]; courses: ImpactCoursesMenus | null }
const contenuRecette = ({ titre, portions, preparationMin, cuissonMin, equipements, source, ingredients, etapes }: ContenuRecette): ContenuRecette => ({ titre, portions, preparationMin, cuissonMin, equipements, source, ingredients, etapes });
const empreinte = (l: LigneRepas) => JSON.stringify([l.id, l.foyer_id, l.date_soir, l.type, l.titre, l.recette_id, l.recette_revision, l.recette_snapshot, l.portions, l.statut, l.revision]);
export const chargerPlanning = commande(async (db: Db, foyerId: string) => {
  await reconcilierReservations(db, foyerId);
  await reconcilierCoursesMenus(db, foyerId);
  return { repas: await listerRepas(db, foyerId), reservations: await lireReservations(db, foyerId), fenetreCourses: await lireFenetreCoursesMenus(db, foyerId) };
});
export type Planning = Awaited<ReturnType<typeof chargerPlanning>>;
export const listerRepas = commande(async (db: Db, foyerId: string): Promise<Repas[]> => (await db.getAllAsync<LigneRepas>("SELECT * FROM repas_planifies WHERE foyer_id = ? ORDER BY date_soir, id", [foyerId])).map(decoderRepas));
async function construire(db: Db, foyerId: string, brut: EntreePlanification, nouvelId: string, commandeId: string): Promise<ApercuRepas> {
  const entree = entreeSchema.parse(brut);
  const lignes = await db.getAllAsync<LigneRepas>("SELECT * FROM repas_planifies WHERE foyer_id = ? ORDER BY id", [foyerId]);
  const ancien = entree.id ? lignes.find((l) => l.id === entree.id) : undefined;
  if (entree.id && (!ancien || ancien.statut !== "prevu" || ancien.revision !== entree.revision)) throw new Error("Ce repas a changé ou n’est plus modifiable. Rechargez le planning.");
  if (lignes.some((l) => l.date_soir === entree.dateSoir && l.statut !== "annule" && l.id !== ancien?.id)) throw new Error("Un repas est déjà prévu ce soir. Modifiez-le ou choisissez un autre soir.");
  const garder = ancien?.type === "recette" && ancien.recette_id === entree.recetteId && !entree.actualiserRecette;
  const recette = entree.type === "recette" ? garder ? decoderRepas(ancien!).recette : await lireRecette(db, foyerId, entree.recetteId!) : null;
  if (entree.type === "recette" && !recette) throw new Error("Cette recette n’est plus disponible dans ce foyer.");
  const maintenant = new Date().toISOString();
  const ligne: LigneRepas = { id: ancien?.id ?? nouvelId, foyer_id: foyerId, date_soir: entree.dateSoir, type: entree.type,
    titre: recette?.titre ?? (entree.libelle || { restes: "Restes", sortie: "Sortie", libre: "Soirée libre", recette: "Recette" }[entree.type]),
    recette_id: entree.type === "recette" ? entree.recetteId : null, recette_revision: recette ? garder ? ancien!.recette_revision : "revision" in recette ? Number(recette.revision) : null : null,
    recette_snapshot: recette ? JSON.stringify(contenuRecette(recette)) : null,
    portions: entree.portions, statut: "prevu", revision: ancien ? ancien.revision + 1 : 0, derniere_commande_id: commandeId, created_at: ancien?.created_at ?? maintenant, updated_at: maintenant };
  const stock = await listerStockActif(db, foyerId);
  const jour = jourLocal(maintenant)!;
  const projection = [...lignes.filter((l) => l.id !== ligne.id), ligne];
  const reservations = reserverIngredients(foyerId, besoinsDesRepas(projection, jour), stock);
  const courses = await projeterCoursesApresRepas(db, foyerId, projection);
  const signature = JSON.stringify({ entree, repas: lignes.map((l) => [l.id, l.revision, l.statut]), projection: empreinte(ligne), stock: [...stock].sort((a, b) => a.id.localeCompare(b.id)), jour, courses });
  return { id: ligne.id, commandeId, entree, ligne, signature, reservations, courses };
}
export const preparerRepas = commande(async (db: Db, foyerId: string, entree: EntreePlanification): Promise<ApercuRepas> => construire(db, foyerId, entree, entree.id ?? newId(), newId()));
export const confirmerRepas = commande(async (db: Db, foyerId: string, apercu: ApercuRepas): Promise<string> => {
  const precedente = await db.getFirstAsync<LigneRepas>("SELECT * FROM repas_planifies WHERE foyer_id = ? AND derniere_commande_id = ?", [foyerId, apercu.commandeId]);
  if (precedente) {
    if (empreinte(precedente) !== empreinte(apercu.ligne)) throw new Error("Cette validation a déjà été utilisée pour un autre repas.");
    return precedente.id;
  }
  const frais = await construire(db, foyerId, apercu.entree, apercu.id, apercu.commandeId);
  if (frais.signature !== apercu.signature) throw new Error("Le planning, la recette ou le stock a changé. Vérifiez un nouvel aperçu avant de valider.");
  const l = frais.ligne;
  if (frais.entree.id) {
    const r = await db.runAsync("UPDATE repas_planifies SET date_soir = ?, type = ?, titre = ?, recette_id = ?, recette_revision = ?, recette_snapshot = ?, portions = ?, revision = ?, derniere_commande_id = ?, updated_at = ? WHERE id = ? AND foyer_id = ? AND revision = ? AND statut = 'prevu'", [l.date_soir, l.type, l.titre, l.recette_id, l.recette_revision, l.recette_snapshot, l.portions, l.revision, l.derniere_commande_id, l.updated_at, l.id, foyerId, frais.entree.revision!]);
    if (!r.changes) throw new Error("Ce repas a changé. Rechargez le planning.");
  } else await db.runAsync("INSERT INTO repas_planifies (id, foyer_id, date_soir, type, titre, recette_id, recette_revision, recette_snapshot, portions, statut, revision, derniere_commande_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [l.id, foyerId, l.date_soir, l.type, l.titre, l.recette_id, l.recette_revision, l.recette_snapshot, l.portions, l.statut, l.revision, l.derniere_commande_id, l.created_at, l.updated_at]);
  await reconcilierReservations(db, foyerId);
  await reconcilierCoursesMenus(db, foyerId);
  return l.id;
});
export const annulerRepas = commande(async (db: Db, foyerId: string, id: string, revision: number) => {
  const ligne = await db.getFirstAsync<LigneRepas>("SELECT * FROM repas_planifies WHERE foyer_id = ? AND id = ?", [foyerId, id]);
  if (ligne?.statut === "annule" && ligne.revision === revision + 1) return;
  const r = await db.runAsync("UPDATE repas_planifies SET statut = 'annule', revision = revision + 1, derniere_commande_id = NULL, updated_at = ? WHERE foyer_id = ? AND id = ? AND revision = ? AND statut = 'prevu'", [new Date().toISOString(), foyerId, id, revision]);
  if (!r.changes) throw new Error("Ce repas a changé ou a déjà été cuisiné. Rechargez le planning.");
  await reconcilierReservations(db, foyerId);
  await reconcilierCoursesMenus(db, foyerId);
});
