import { describe, expect, it } from "vitest";

import { runMigrations } from "../src/db/migrate";
import { createNodeDb } from "./helpers/nodeDb";

describe("migration 001 — schéma SQLite Doma", () => {
  it("crée les 9 tables et 3 vues du brief, puis passe user_version à 1", async () => {
    const db = createNodeDb();
    await runMigrations(db);

    const tables = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    );
    expect(tables.map((t) => t.name)).toEqual([
      "foyers",
      "journal_ia",
      "liste_courses",
      "liste_fond",
      "mouvements_stock",
      "parametres",
      "produits",
      "rayons",
      "stock_items",
    ]);

    const views = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'view' ORDER BY name",
    );
    expect(views.map((v) => v.name)).toEqual(["v_bientot_perimes", "v_liste_triee", "v_stock_actif"]);

    const version = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
    expect(version?.user_version).toBe(1);
  });

  it("est idempotente : relancer les migrations ne casse rien", async () => {
    const db = createNodeDb();
    await runMigrations(db);
    await runMigrations(db);
    const version = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
    expect(version?.user_version).toBe(1);
  });

  it("impose l'unicité du nom normalisé par foyer", async () => {
    const db = createNodeDb();
    await runMigrations(db);
    await db.runAsync("INSERT INTO foyers (id, nom) VALUES ('f1', 'Foyer')");
    await db.runAsync(
      "INSERT INTO produits (id, foyer_id, nom, nom_normalise) VALUES ('p1', 'f1', 'Lait', 'lait')",
    );
    await expect(
      db.runAsync("INSERT INTO produits (id, foyer_id, nom, nom_normalise) VALUES ('p2', 'f1', 'LAIT', 'lait')"),
    ).rejects.toThrow();
  });
});
