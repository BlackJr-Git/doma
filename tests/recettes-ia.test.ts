import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reponseRecetteSchema, requeteRecetteSchema } from "../server/recettes";
import { creerEdition, validerEdition, editionRecetteSchema } from "../src/features/menus/edition";
import { analyserRecette } from "../src/features/ai/client";

vi.mock("../src/features/auth/supabase", () => ({ supabase: null, SUPABASE_KEY: "", SUPABASE_URL: "" }));
const recette = { titre: "Riz", portions: 2, ingredients: [{ libelle: "Riz", quantite: 200, unite: "g", produitId: null }], etapes: ["Cuire le riz."] };
describe("Import de recettes et correction", () => {
  beforeEach(() => { vi.stubGlobal("__DEV__", true); });
  afterEach(() => vi.unstubAllGlobals());
  it("garde exactement les contrats local et Edge alignés", () => {
    const local = readFileSync(new URL("../server/recettes.ts", import.meta.url), "utf8");
    const edge = readFileSync(new URL("../supabase/functions/_shared/recettes.ts", import.meta.url), "utf8");
    expect(edge.replace('"npm:zod@4.6.7"', '"zod"')).toBe(local);
  });
  it("refuse les requêtes trop courtes, trop grandes ou contenant une image", () => {
    expect(requeteRecetteSchema.safeParse({ texte: "court" }).success).toBe(false);
    expect(requeteRecetteSchema.safeParse({ texte: "a".repeat(20001) }).success).toBe(false);
    expect(requeteRecetteSchema.safeParse({ texte: "Recette de riz", image: "photo" }).success).toBe(false);
  });
  it("préserve les inconnues plutôt que créer une durée zéro", () => {
    const r = reponseRecetteSchema.parse({ recette }).recette;
    expect(r.preparationMin).toBeNull(); expect(r.cuissonMin).toBeNull();
    const edition = creerEdition(r);
    expect(edition.preparationMin).toBe("");
    expect(validerEdition(edition).preparationMin).toBeNull();
  });
  it("préserve les champs décimaux intermédiaires avant validation", () => {
    const edition = creerEdition(reponseRecetteSchema.parse({ recette }).recette);
    edition.ingredients[0].quantite = "1,";
    expect(editionRecetteSchema.parse(JSON.parse(JSON.stringify(edition))).ingredients[0].quantite).toBe("1,");
    expect(validerEdition(edition).ingredients[0].quantite).toBe(1);
    edition.ingredients[0].quantite = "1.2.3";
    expect(() => validerEdition(edition)).toThrow("nombre");
  });
  it("rejette une réponse IA incohérente", () => {
    expect(reponseRecetteSchema.safeParse({ recette: { ...recette, portions: 0 } }).success).toBe(false);
    expect(reponseRecetteSchema.safeParse({ recette: { ...recette, etapes: [] } }).success).toBe(false);
  });
  it("interprète sans faire confiance à un identifiant de produit fourni par le modèle", async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ recette: { ...recette, ingredients: [{ ...recette.ingredients[0], produitId: "inventé" }] } }) });
    vi.stubGlobal("fetch", fetch);
    const r = await analyserRecette("Faire cuire deux portions de riz.");
    expect(r.recette.ingredients[0].produitId).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ texte: "Faire cuire deux portions de riz." });
  });
  it("refuse le serveur de développement dans une application de production sans Supabase", async () => {
    vi.stubGlobal("__DEV__", false); const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    await expect(analyserRecette("Une recette de riz toute simple")).rejects.toThrow("authentifiée");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("signale le quota sans appliquer une recette", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 429, json: async () => ({}) }));
    await expect(analyserRecette("Faire cuire deux portions de riz.")).rejects.toThrow("Quota");
  });
});
