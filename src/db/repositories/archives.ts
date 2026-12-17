import type { Db } from "../driver";
import { commande } from "../transaction";
import { ensureFoyer } from "./foyer";

export const foyerActif = commande(async (db: Db): Promise<string> => {
  const actif = await db.getFirstAsync<{ foyer_actif_id: string }>("SELECT foyer_actif_id FROM etat_app WHERE id = 1");
  if (actif) return actif.foyer_actif_id;
  const id = await ensureFoyer(db);
  await db.runAsync("INSERT INTO etat_app (id, foyer_actif_id) VALUES (1, ?)", [id]);
  return id;
});
export const activerArchive = commande(async (db: Db, id: string) => {
  if (!await db.getFirstAsync("SELECT id FROM foyers WHERE id = ? AND deleted_at IS NULL", [id])) throw new Error("Foyer introuvable.");
  await db.runAsync("UPDATE etat_app SET foyer_actif_id = ? WHERE id = 1", [id]);
});
export function listerArchives(db: Db) {
  return db.getAllAsync<{ id: string; nom: string; created_at: string; origine_sauvegarde: string | null }>("SELECT id, nom, created_at, origine_sauvegarde FROM foyers WHERE deleted_at IS NULL ORDER BY created_at DESC, id");
}
