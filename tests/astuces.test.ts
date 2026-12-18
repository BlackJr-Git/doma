import { describe, expect, it } from "vitest";

import { runMigrations } from "../src/db/migrate";
import { enregistrerAstuce, lireDerniereAstuce, listerAstucesRecentes } from "../src/db/repositories/astuces";
import { astuceEstPerimee, PERIODE_ASTUCE_MS } from "../src/db/rules/astuces";
import { createNodeDb } from "./helpers/nodeDb";

const TEXTE = "Glissez une feuille de papier absorbant dans la boîte de salade pour garder les feuilles croquantes.";

async function base() {
  const db = createNodeDb();
  await runMigrations(db);
  await db.runAsync("INSERT INTO foyers (id, nom) VALUES ('f1', 'Foyer un')");
  await db.runAsync("INSERT INTO foyers (id, nom) VALUES ('f2', 'Foyer deux')");
  return db;
}

describe("astuces Doma", () => {
  it("enregistre puis relit la dernière astuce du foyer", async () => {
    const db = await base();
    const enregistree = await enregistrerAstuce(db, "f1", { texte: TEXTE, categorie: "conservation" });
    const lue = await lireDerniereAstuce(db, "f1");
    expect(lue).toEqual(enregistree);
    expect(lue?.texte).toBe(TEXTE);
    expect(lue?.categorie).toBe("conservation");
  });

  it("isole les astuces par foyer", async () => {
    const db = await base();
    await enregistrerAstuce(db, "f1", { texte: TEXTE, categorie: "rangement" });
    expect(await lireDerniereAstuce(db, "f2")).toBeNull();
  });

  it("refuse une astuce vide ou trop courte et catégorie inconnue (contrainte SQL)", async () => {
    const db = await base();
    await expect(enregistrerAstuce(db, "f1", { texte: "Trop court.", categorie: "cuisine" })).rejects.toThrow("Astuce invalide");
    await expect(
      db.runAsync("INSERT INTO astuces (id, foyer_id, texte, categorie, created_at) VALUES ('a1', 'f1', ?, 'inconnue', ?)", [TEXTE, new Date().toISOString()]),
    ).rejects.toThrow();
  });

  it("ne conserve que les 20 astuces les plus récentes", async () => {
    const db = await base();
    for (let i = 0; i < 22; i++) {
      await enregistrerAstuce(db, "f1", { texte: `${TEXTE} (${i})`, categorie: "cuisine" });
    }
    const total = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM astuces WHERE foyer_id = 'f1'");
    expect(total?.n).toBe(20);
    const recentes = await listerAstucesRecentes(db, "f1", 5);
    expect(recentes).toHaveLength(5);
    expect(new Set(recentes).size).toBe(5);
  });

  it("considère l’astuce périmée une fois la période écoulée", () => {
    const maintenant = new Date("2026-12-18T12:00:00.000Z");
    expect(astuceEstPerimee(null, maintenant)).toBe(true);
    expect(astuceEstPerimee("pas-une-date", maintenant)).toBe(true);
    expect(astuceEstPerimee(new Date(maintenant.getTime() - 2 * 3600 * 1000).toISOString(), maintenant)).toBe(false);
    expect(astuceEstPerimee(new Date(maintenant.getTime() - PERIODE_ASTUCE_MS).toISOString(), maintenant)).toBe(true);
  });
});
