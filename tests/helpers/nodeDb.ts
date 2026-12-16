import { DatabaseSync } from "node:sqlite";

import type { Db, SqlParam } from "../../src/db/driver";

export type NodeDb = Db & { raw: DatabaseSync };

/** Adaptateur node:sqlite → contrat Db, pour tester les règles sur une vraie base SQLite. */
export function createNodeDb(): NodeDb {
  const raw = new DatabaseSync(":memory:");

  const db: NodeDb = {
    async execAsync(sql: string) {
      raw.exec(sql);
    },
    async runAsync(sql: string, params: SqlParam[] = []) {
      const result = raw.prepare(sql).run(...params);
      return { changes: Number(result.changes) };
    },
    async getAllAsync<T>(sql: string, params: SqlParam[] = []) {
      return raw.prepare(sql).all(...params) as T[];
    },
    async getFirstAsync<T>(sql: string, params: SqlParam[] = []) {
      return (raw.prepare(sql).get(...params) ?? null) as T | null;
    },
    async withTransactionAsync(fn: () => Promise<void>) {
      raw.exec("BEGIN");
      try {
        await fn();
        raw.exec("COMMIT");
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
    raw,
  };

  return db;
}
