import { openDatabaseAsync } from "expo-sqlite";

import type { Db } from "./driver";
import { MIGRATIONS, runMigrations } from "./migrate";
import { activerArchive, foyerActif } from "./repositories/archives";
import { conserverSecurite, creerFichier, partagerFichier } from "../features/sauvegarde/fichiers";

export let generationFoyer = 0;
export async function getDatabasePourFoyer(foyerAttendu: string): Promise<DomaDatabase> {
  const { db, foyerId } = await getDatabase();
  if (foyerId !== foyerAttendu) throw new Error("Le foyer a changé. Réessayez depuis le foyer actif.");
  return { db, foyerId };
}
export async function changerFoyer(id: string): Promise<void> {
  const actuel = await getDatabase();
  await activerArchive(actuel.db, id);
  actuel.foyerId = id;
  generationFoyer++;
}
export async function exporterBaseBloquee(): Promise<void> {
  const db = await openDatabaseAsync("doma.db");
  const uri = await creerFichier(await db.serializeAsync(), `doma-recuperation-${Date.now()}.db`);
  await partagerFichier(uri);
}

export interface DomaDatabase {
  db: Db;
  foyerId: string;
}

let instance: Promise<DomaDatabase> | null = null;

/** Ouvre la base locale (expo-sqlite) et applique les migrations. Aucune donnée de démonstration. */
export function getDatabase(): Promise<DomaDatabase> {
  if (!instance) {
    instance = init().catch((error) => {
      instance = null;
      throw error;
    });
  }
  return instance;
}

async function init(): Promise<DomaDatabase> {
  const native = await openDatabaseAsync("doma.db");
  const db = native as unknown as Db;
  const version = (await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version"))?.user_version ?? 0;
  if (version > 0 && version < Math.max(...MIGRATIONS.map((m) => m.version))) {
    try { await conserverSecurite(await native.serializeAsync(), version); }
    catch { throw new Error("Mise à niveau suspendue : impossible de créer la copie de sécurité locale."); }
  }
  await runMigrations(db);
  const foyerId = await foyerActif(db);
  return { db, foyerId };
}
