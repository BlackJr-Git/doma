import { z } from "zod";
import type { Db } from "../driver";
import { commande } from "../transaction";
import { ecrireParametre, lireParametre } from "./parametres";

const noms = z.array(z.string().trim().min(1).max(120)).max(50).transform((v) => [...new Set(v)]);
export const preferencesCuisineSchema = z.object({
  configurees: z.boolean().default(false),
  allergies: noms.default([]), exclusions: noms.default([]),
  regime: z.string().trim().max(120).nullable().default(null),
  equipements: z.array(z.string().trim().min(1).max(80)).max(20).default(["air fryer", "micro-ondes", "four électrique", "friteuse"]),
  portions: z.number().int().min(1).max(100).default(1),
  tempsSemaineMin: z.number().int().min(1).max(240).default(30),
  repasSemaine: z.union([z.literal(3), z.literal(4)]).default(3),
}).strict();
export type PreferencesCuisine = z.infer<typeof preferencesCuisineSchema>;
export const preferencesCuisineDefaut = preferencesCuisineSchema.parse({});
export async function lirePreferencesCuisine(db: Db, foyerId: string): Promise<PreferencesCuisine> {
  return preferencesCuisineSchema.parse(await lireParametre(db, foyerId, "cuisine:v1") ?? {});
}
export const sauverPreferencesCuisine = commande(async (db: Db, foyerId: string, entree: PreferencesCuisine) => {
  await ecrireParametre(db, foyerId, "cuisine:v1", preferencesCuisineSchema.parse(entree));
});
