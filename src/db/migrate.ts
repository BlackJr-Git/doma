import type { Db } from "./driver";
import { migration001 } from "./migrations/001_init";
import { migration002 } from "./migrations/002_purge_demo";

export interface Migration {
  version: number;
  sql: string;
}

/** Registre des migrations. Toujours additive : on n'édite jamais une migration livrée. */
export const MIGRATIONS: Migration[] = [
  { version: 1, sql: migration001 },
  { version: 2, sql: migration002 },
];

/**
 * Applique les migrations manquantes, en transaction, en s'appuyant sur
 * PRAGMA user_version (cf. brief, section 13).
 */
export async function runMigrations(db: Db): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
  let current = row?.user_version ?? 0;

  for (const migration of [...MIGRATIONS].sort((a, b) => a.version - b.version)) {
    if (migration.version <= current) continue;
    await db.withTransactionAsync(async () => {
      await db.execAsync(migration.sql);
      await db.execAsync(`PRAGMA user_version = ${migration.version}`);
    });
    current = migration.version;
  }

  return current;
}
