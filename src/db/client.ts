import { openDatabaseAsync } from "expo-sqlite";

import type { Db } from "./driver";
import { runMigrations } from "./migrate";
import { ensureFoyer } from "./repositories/foyer";
import { seedDemo } from "./seed";

export interface DomaDatabase {
  db: Db;
  foyerId: string;
}

let instance: Promise<DomaDatabase> | null = null;

/** Ouvre la base locale (expo-sqlite), applique les migrations et le seed initial. */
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
  const db = (await openDatabaseAsync("doma.db")) as unknown as Db;
  await runMigrations(db);
  const foyerId = await ensureFoyer(db);
  await seedDemo(db, foyerId);
  return { db, foyerId };
}
