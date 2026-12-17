import type { Db } from "../driver";
import { commande } from "../transaction";
import { newId } from "../../lib/uuid";

export const RAYONS_SEED = [
  "Fruits et légumes",
  "Frais",
  "Épicerie",
  "Viandes et poissons",
  "Boissons",
  "Hygiène et maison",
];

/** Un seul foyer en V1, mais présent dès le départ (préparation du mode colocs). */
export const ensureFoyer = commande(ensureFoyerInterne);
async function ensureFoyerInterne(db: Db, nom = "Mon foyer"): Promise<string> {
  const existing = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM foyers WHERE deleted_at IS NULL LIMIT 1",
  );
  if (existing) return existing.id;

  const id = newId();
  await db.runAsync("INSERT INTO foyers (id, nom) VALUES (?, ?)", [id, nom]);

  for (let i = 0; i < RAYONS_SEED.length; i++) {
    await db.runAsync("INSERT INTO rayons (id, foyer_id, nom, ordre) VALUES (?, ?, ?, ?)", [
      newId(),
      id,
      RAYONS_SEED[i],
      i + 1,
    ]);
  }

  return id;
}

export async function getRayons(db: Db, foyerId: string) {
  return db.getAllAsync<{ id: string; nom: string; ordre: number }>(
    "SELECT id, nom, ordre FROM rayons WHERE foyer_id = ? AND deleted_at IS NULL ORDER BY ordre",
    [foyerId],
  );
}
