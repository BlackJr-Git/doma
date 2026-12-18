import type { Db } from "./driver";
import { migration001 } from "./migrations/001_init";
import { migration002 } from "./migrations/002_purge_demo";
import { migration003 } from "./migrations/003_reset";
import { migration004 } from "./migrations/004_fiabilite";
import { migration005 } from "./migrations/005_dates_connues";
import { migration006 } from "./migrations/006_quotidien";
import { migration007 } from "./migrations/007_recettes";
import { migration008 } from "./migrations/008_menus";
import { migration009 } from "./migrations/009_finitions_v2";
import { migration010 } from "./migrations/010_menage";
import { migration011 } from "./migrations/011_astuces";

export interface Migration {
  version: number;
  sql: string;
}

/** Registre des migrations. Toujours additive : on n'édite jamais une migration livrée. */
export const MIGRATIONS: Migration[] = [
  { version: 1, sql: migration001 },
  { version: 2, sql: migration002 },
  { version: 3, sql: migration003 },
  { version: 4, sql: migration004 },
  { version: 5, sql: migration005 },
  { version: 6, sql: migration006 },
  { version: 7, sql: migration007 },
  { version: 8, sql: migration008 },
  { version: 9, sql: migration009 },
  { version: 10, sql: migration010 },
  { version: 11, sql: migration011 },
];

/**
 * Applique les migrations manquantes, en transaction, en s'appuyant sur
 * PRAGMA user_version (cf. brief, section 13).
 */
export async function runMigrations(db: Db, migrations: readonly Migration[] = MIGRATIONS): Promise<number> {
  await db.execAsync("PRAGMA foreign_keys = ON");
  const row = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
  let current = row?.user_version ?? 0;
  if (current > Math.max(0, ...migrations.map((m) => m.version))) throw new Error("Cette base a été créée par une version plus récente de Doma. Mettez l’application à jour sans supprimer vos données.");
  if (current === 1 || current === 2) {
    const contenu = await db.getFirstAsync<{ n: number }>(
      "SELECT (SELECT COUNT(*) FROM produits) + (SELECT COUNT(*) FROM stock_items) + (SELECT COUNT(*) FROM liste_courses) + (SELECT COUNT(*) FROM journal_ia) + (SELECT COUNT(*) FROM parametres) + (SELECT COUNT(*) FROM liste_fond) + (SELECT COUNT(*) FROM mouvements_stock) AS n",
    );
    if (contenu && contenu.n > 0) {
      throw new Error("Mise à niveau suspendue : cette ancienne base contient des données. Une sauvegarde et une reprise sans purge sont nécessaires avant de continuer.");
    }
  }

  for (const migration of [...migrations].sort((a, b) => a.version - b.version)) {
    if (migration.version <= current) continue;
    await db.withTransactionAsync(async () => {
      await db.execAsync(migration.sql);
      await db.execAsync(`PRAGMA user_version = ${migration.version}`);
    });
    current = migration.version;
  }

  return current;
}
