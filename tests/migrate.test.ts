import { describe, expect, it } from "vitest";

import { runMigrations } from "../src/db/migrate";
import { migration001 } from "../src/db/migrations/001_init";
import { createNodeDb, type NodeDb } from "./helpers/nodeDb";

/** Base au schéma V1 (user_version = 1) comme celle des anciens builds de test. */
async function baseV1(): Promise<NodeDb> {
  const db = createNodeDb();
  await db.execAsync(migration001);
  return db;
}

/** Signature du seed de démonstration : Poulet fermier congelé 270 j en kg + quelques lignes. */
async function remplirCommeLeSeed(db: NodeDb): Promise<void> {
  await db.runAsync("INSERT INTO foyers (id, nom) VALUES ('f1', 'Mon foyer')");
  await db.runAsync(
    "INSERT INTO produits (id, foyer_id, nom, nom_normalise, duree_vie_congelateur_j, unite_defaut) VALUES ('p_poulet', 'f1', 'Poulet fermier', 'poulet fermier', 270, 'kg')",
  );
  await db.runAsync(
    "INSERT INTO produits (id, foyer_id, nom, nom_normalise, duree_vie_frigo_j, unite_defaut) VALUES ('p_lait', 'f1', 'Lait', 'lait', 5, 'L')",
  );
  await db.runAsync(
    "INSERT INTO stock_items (id, foyer_id, produit_id, zone, date_entree) VALUES ('s1', 'f1', 'p_lait', 'frigo', '2026-12-15T10:00:00Z')",
  );
  await db.runAsync(
    "INSERT INTO mouvements_stock (id, foyer_id, stock_item_id, produit_id, type) VALUES ('m1', 'f1', 's1', 'p_lait', 'entree')",
  );
  await db.runAsync(
    "INSERT INTO liste_fond (id, foyer_id, produit_id, declencheur) VALUES ('lf1', 'f1', 'p_lait', 'bas')",
  );
  await db.runAsync(
    "INSERT INTO liste_courses (id, foyer_id, libelle_libre, magasin) VALUES ('lc1', 'f1', 'Pain', 'marche')",
  );
  await db.runAsync("INSERT INTO parametres (foyer_id, cle, valeur) VALUES ('f1', 'absence', '{}')");
  await db.runAsync(
    "INSERT INTO journal_ia (id, foyer_id, fonction, reponse_json) VALUES ('j1', 'f1', 'assistant', '{}')",
  );
}

describe("migrations Doma", () => {
  it("crée les 9 tables et 3 vues du brief, puis passe user_version à 2", async () => {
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
    expect(version?.user_version).toBe(2);
  });

  it("est idempotente : relancer les migrations ne casse rien", async () => {
    const db = createNodeDb();
    await runMigrations(db);
    await runMigrations(db);
    const version = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
    expect(version?.user_version).toBe(2);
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

  it("migration 002 : purge les données du seed de démonstration d'une base V1 existante", async () => {
    const db = await baseV1();
    await remplirCommeLeSeed(db);

    await runMigrations(db);

    for (const table of ["produits", "stock_items", "mouvements_stock", "liste_courses", "liste_fond", "parametres", "journal_ia"]) {
      const row = await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`);
      expect(row?.n, table).toBe(0);
    }
    // Le foyer et ses rayons sont conservés.
    expect((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM foyers"))?.n).toBe(1);
    expect((await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version"))?.user_version).toBe(2);
  });

  it("migration 002 : ne touche pas une base V1 sans signature du seed (vraies saisies)", async () => {
    const db = await baseV1();
    await db.runAsync("INSERT INTO foyers (id, nom) VALUES ('f1', 'Mon foyer')");
    await db.runAsync(
      "INSERT INTO produits (id, foyer_id, nom, nom_normalise, unite_defaut) VALUES ('p1', 'f1', 'Riz', 'riz', 'kg')",
    );
    await db.runAsync(
      "INSERT INTO stock_items (id, foyer_id, produit_id, zone, date_entree) VALUES ('s1', 'f1', 'p1', 'placard', '2026-12-15T10:00:00Z')",
    );

    await runMigrations(db);

    expect((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM produits"))?.n).toBe(1);
    expect((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM stock_items"))?.n).toBe(1);
    expect((await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version"))?.user_version).toBe(2);
  });
});
