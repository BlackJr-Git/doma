import { z } from "zod";
import type { Db } from "../driver";
import { commande } from "../transaction";
import { ecrireParametre, lireParametre } from "./parametres";
import { upsertProduit } from "./produits";
import { ajouterListeFond, autoCompleterListe } from "./courses";

export const indispensables = ["Lait", "Œufs", "Riz", "Pâtes", "Café", "Lessive"] as const;
const choix = z.enum(indispensables);
export const demarrageSchema = z.object({ termine: z.boolean().default(false), etape: z.number().int().min(0).max(2).default(0), selection: z.array(choix).max(6).default([]) });
export type Demarrage = z.infer<typeof demarrageSchema>;
export async function lireDemarrage(db: Db, foyerId: string): Promise<Demarrage> {
  const valeur = await lireParametre(db, foyerId, "demarrage:v1");
  if (valeur) return demarrageSchema.parse(valeur);
  const existe = await db.getFirstAsync("SELECT id FROM produits WHERE foyer_id = ? LIMIT 1", [foyerId]) ?? await db.getFirstAsync("SELECT id FROM liste_courses WHERE foyer_id = ? LIMIT 1", [foyerId]);
  const etat = demarrageSchema.parse({ termine: Boolean(existe) });
  if (existe) await ecrireParametre(db, foyerId, "demarrage:v1", etat);
  return etat;
}
export const sauverDemarrage = commande(async (db: Db, foyerId: string, etat: Demarrage) => {
  await ecrireParametre(db, foyerId, "demarrage:v1", demarrageSchema.parse(etat));
});
export const terminerDemarrage = commande(async (db: Db, foyerId: string, selection: string[]) => {
  const noms = z.array(choix).max(6).parse(selection);
  for (const nom of new Set(noms)) {
    const produitId = await upsertProduit(db, foyerId, { nom, zoneConseillee: nom === "Lait" || nom === "Œufs" ? "frigo" : "placard", type: nom === "Lessive" ? "menager" : "alimentaire" });
    await ajouterListeFond(db, foyerId, produitId, "bas");
  }
  await sauverDemarrage(db, foyerId, { termine: true, etape: 2, selection: [...new Set(noms)] });
  await autoCompleterListe(db, foyerId);
});
