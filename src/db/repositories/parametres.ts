import { z } from "zod";
import type { Db } from "../driver";
import { commande } from "../transaction";

const heure = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Utilisez le format HH:MM.");
export const preferencesSchema = z.object({
  absenceDebut: heure.default("08:00"), absenceFin: heure.default("18:00"),
  joursAbsence: z.array(z.number().int().min(0).max(6)).default([1, 2, 3, 4, 5]),
  rappelMatin: heure.default("07:30"), rappelCourses: heure.default("17:30"),
  exceptionCourses: z.boolean().default(true), seuilCourses: z.number().int().min(1).max(100).default(8),
  notifications: z.boolean().default(false), localisation: z.string().trim().min(1).max(100).default("RDC"),
  devise: z.string().regex(/^[A-Z]{3}$/, "Utilisez un code de devise à trois lettres.").default("CDF"),
});
export type Preferences = z.infer<typeof preferencesSchema>;
export const preferencesDefaut = preferencesSchema.parse({});

export async function lirePreferences(db: Db, foyerId: string): Promise<Preferences> {
  const ligne = await db.getFirstAsync<{ valeur: string }>("SELECT valeur FROM parametres WHERE foyer_id = ? AND cle = 'preferences:v1'", [foyerId]);
  if (!ligne) return preferencesDefaut;
  return preferencesSchema.parse(JSON.parse(ligne.valeur));
}
export const sauverPreferences = commande(async (db: Db, foyerId: string, preferences: Preferences) => {
  const valeur = preferencesSchema.parse(preferences);
  await ecrireParametre(db, foyerId, "preferences:v1", valeur);
});
export const ecrireParametre = commande(async (db: Db, foyerId: string, cle: string, valeur: unknown) => {
  await db.runAsync("INSERT INTO parametres (foyer_id, cle, valeur, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(foyer_id, cle) DO UPDATE SET valeur = excluded.valeur, updated_at = excluded.updated_at", [foyerId, cle, JSON.stringify(valeur), new Date().toISOString()]);
});
export async function lireParametre<T>(db: Db, foyerId: string, cle: string): Promise<T | null> {
  const ligne = await db.getFirstAsync<{ valeur: string }>("SELECT valeur FROM parametres WHERE foyer_id = ? AND cle = ?", [foyerId, cle]);
  return ligne ? JSON.parse(ligne.valeur) as T : null;
}
export interface Rayon { id: string; nom: string; ordre: number }
export async function listerRayons(db: Db, foyerId: string): Promise<Rayon[]> {
  return db.getAllAsync<Rayon>("SELECT id, nom, ordre FROM rayons WHERE foyer_id = ? AND deleted_at IS NULL ORDER BY ordre, nom", [foyerId]);
}
export const sauverRayons = commande(async (db: Db, foyerId: string, rayons: Rayon[]) => {
  for (const [ordre, rayon] of rayons.entries()) {
    if (!rayon.nom.trim()) throw new Error("Chaque rayon doit avoir un nom.");
    await db.runAsync("UPDATE rayons SET nom = ?, ordre = ?, updated_at = ? WHERE id = ? AND foyer_id = ?", [rayon.nom.trim(), ordre, new Date().toISOString(), rayon.id, foyerId]);
  }
});
