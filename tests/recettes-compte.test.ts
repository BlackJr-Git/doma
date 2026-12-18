import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { analyserRecette } from "../src/features/ai/client";

const etat = vi.hoisted(() => ({ utilisateur: "alice" as string | null, token: "session-test" }));
vi.mock("../src/features/auth/supabase", () => ({ SUPABASE_URL: "https://exemple.supabase.co", SUPABASE_KEY: "cle-test", supabase: { auth: { getSession: async () => ({ data: { session: etat.utilisateur ? { access_token: etat.token, user: { id: etat.utilisateur } } : null } }) } } }));
const recette = { titre: "Riz", portions: 2, ingredients: [{ libelle: "Riz" }], etapes: ["Cuire le riz."] };
describe("Réponses IA et changement de compte", () => {
  beforeEach(() => { etat.utilisateur = "alice"; etat.token = "session-test"; });
  afterEach(() => vi.unstubAllGlobals());
  it("refuse une réponse lancée depuis un autre compte", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => { etat.utilisateur = "bob"; return { ok: true, json: async () => ({ recette }) }; }));
    await expect(analyserRecette("Une recette de riz toute simple")).rejects.toThrow("compte a changé");
  });
  it("refuse la réponse après une déconnexion", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => { etat.utilisateur = null; return { ok: true, json: async () => ({ recette }) }; }));
    await expect(analyserRecette("Une recette de riz toute simple")).rejects.toThrow("compte a changé");
  });
  it("tolère un renouvellement de jeton du même compte", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => { etat.token = "nouveau-jeton"; return { ok: true, json: async () => ({ recette }) }; }));
    expect((await analyserRecette("Une recette de riz toute simple")).recette.titre).toBe("Riz");
  });
});
