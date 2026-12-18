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
  await db.runAsync("INSERT INTO rayons (id, foyer_id, nom, ordre) VALUES ('r1', 'f1', 'Frais', 2)");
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

async function compterContenu(db: NodeDb): Promise<Record<string, number>> {
  const tables = ["produits", "stock_items", "mouvements_stock", "liste_courses", "liste_fond", "parametres", "journal_ia"];
  const resultat: Record<string, number> = {};
  for (const table of tables) {
    const row = await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`);
    resultat[table] = row?.n ?? 0;
  }
  return resultat;
}

describe("migrations Doma", () => {
  it("crée le schéma local complet et passe user_version à 11", async () => {
    const db = createNodeDb();
    await runMigrations(db);

    const tables = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    );
    expect(tables.map((t) => t.name)).toEqual([
      "allocations_repas",
      "annulations",
      "astuces",
      "brouillons_recette",
      "brouillons_ticket",
      "contributions_courses",
      "etat_app",
      "foyers",
      "imports_ticket",
      "journal_ia",
      "liste_courses",
      "liste_fond",
      "menage_historique",
      "mouvements_stock",
      "parametres",
      "plats_secours",
      "produits",
      "rayons",
      "recette_etapes",
      "recette_ingredients",
      "recettes",
      "repas_planifies",
      "reservations_repas",
      "retours_repas",
      "stock_items",
      "taches_menage",
    ]);

    const views = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'view' ORDER BY name",
    );
    expect(views.map((v) => v.name)).toEqual(["v_bientot_perimes", "v_liste_triee", "v_stock_actif"]);

    const version = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
    expect(version?.user_version).toBe(11);
  });

  it("refuse d’écrire dans une base créée par une version future", async () => {
    const db = createNodeDb();
    await db.execAsync("PRAGMA user_version = 999");
    await expect(runMigrations(db)).rejects.toThrow("version plus récente");
    expect(await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version")).toEqual({ user_version: 999 });
  });

  it("active les références étrangères même sans migration en attente", async () => {
    const db = createNodeDb(); await runMigrations(db);
    await db.execAsync("PRAGMA foreign_keys = OFF");
    await runMigrations(db);
    expect(await db.getFirstAsync("PRAGMA foreign_keys")).toEqual({ foreign_keys: 1 });
  });

  it("est idempotente : relancer les migrations ne casse rien", async () => {
    const db = createNodeDb();
    await runMigrations(db);
    await runMigrations(db);
    const version = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
    expect(version?.user_version).toBe(11);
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

  it("protège une base V1 contenant des données avant les migrations de purge", async () => {
    const db = await baseV1();
    await remplirCommeLeSeed(db);

    const avant = await compterContenu(db);
    await expect(runMigrations(db)).rejects.toThrow("Mise à niveau suspendue");
    expect(await compterContenu(db)).toEqual(avant);
    // Le foyer et ses rayons sont conservés.
    expect((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM foyers"))?.n).toBe(1);
    expect((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM rayons"))?.n).toBe(1);
    expect((await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version"))?.user_version).toBeLessThan(3);
  });

  it("protège les saisies réelles d’une base V1", async () => {
    const db = await baseV1();
    await db.runAsync("INSERT INTO foyers (id, nom) VALUES ('f1', 'Mon foyer')");
    await db.runAsync("INSERT INTO rayons (id, foyer_id, nom, ordre) VALUES ('r1', 'f1', 'Épicerie', 3)");
    await db.runAsync(
      "INSERT INTO produits (id, foyer_id, nom, nom_normalise, unite_defaut) VALUES ('p1', 'f1', 'Riz', 'riz', 'kg')",
    );
    await db.runAsync(
      "INSERT INTO stock_items (id, foyer_id, produit_id, zone, date_entree) VALUES ('s1', 'f1', 'p1', 'placard', '2026-12-15T10:00:00Z')",
    );

    const avant = await compterContenu(db);
    await expect(runMigrations(db)).rejects.toThrow("Mise à niveau suspendue");
    expect(await compterContenu(db)).toEqual(avant);
    expect((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM foyers"))?.n).toBe(1);
    expect((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM rayons"))?.n).toBe(1);
  });

  it("protège également les données d’une base en version 2", async () => {
    const db = await baseV1();
    await remplirCommeLeSeed(db);
    await db.execAsync("PRAGMA user_version = 2");
    // Contenu ajouté après coup (comme dans une base du build 7)
    await db.runAsync(
      "INSERT INTO produits (id, foyer_id, nom, nom_normalise) VALUES ('p_riz', 'f1', 'Riz', 'riz')",
    );

    const avant = await compterContenu(db);
    await expect(runMigrations(db)).rejects.toThrow("Mise à niveau suspendue");
    expect(await compterContenu(db)).toEqual(avant);
    expect((await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version"))?.user_version).toBeLessThan(3);
  });
});
