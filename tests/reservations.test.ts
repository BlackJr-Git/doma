import { describe, expect, it } from "vitest";
import type { StockActif } from "../src/db/types";
import { convertirQuantite } from "../src/db/rules/unites";
import { reserverIngredients, type BesoinRepas } from "../src/db/rules/reservations";

const date = "2026-12-01T12:00:00Z";
function lot(id: string, quantite: number | null, unite: string | null, autres: Partial<StockActif> = {}): StockActif {
  return { id, foyer_id: "foyer", produit_id: "riz", revision: 0, zone: "placard", niveau: "ok", quantite, unite, portions: null, date_entree: date, date_ouverture: null, date_congelation: null, date_peremption_estimee: null, source: "manuel", statut: "actif", created_at: date, updated_at: date, deleted_at: null, nom: "Riz", categorie: null, type: "alimentaire", ...autres };
}
function besoin(repasId: string, quantite: number | null = 200, autres: Partial<BesoinRepas> = {}): BesoinRepas {
  return { repasId, ingredientCle: "riz", dateSoir: "2026-12-20", produitId: "riz", libelle: "Riz", quantite, unite: "g", ...autres };
}
describe("Unités prudentes", () => {
  it("convertit seulement les familles compatibles", () => {
    expect(convertirQuantite(0.5, "kg", "g")).toBe(500);
    expect(convertirQuantite(250, "mL", "L")).toBe(0.25);
    expect(convertirQuantite(2, "pièces", "unités")).toBe(2);
    expect(convertirQuantite(2, "pièces", "g")).toBeNull();
    expect(convertirQuantite(2, "cuillère", "g")).toBeNull();
    expect(convertirQuantite(2, "L", "kg")).toBeNull();
    expect(convertirQuantite(2, null, null)).toBeNull();
    expect(convertirQuantite(2, "portions", "pièces")).toBeNull();
  });
  it("refuse les nombres non finis et les quantités négatives", () => {
    expect(() => convertirQuantite(Infinity, "g", "kg")).toThrow();
    expect(() => convertirQuantite(-1, "g", "kg")).toThrow();
  });
});
describe("Réservations sans consommation", () => {
  it("alloue une seule fois le stock partagé entre deux soirs", () => {
    const stock = [lot("a", 0.3, "kg")]; const avant = JSON.stringify(stock);
    const r = reserverIngredients("foyer", [besoin("1"), besoin("2")], stock);
    expect(r.map((l) => l.etat)).toEqual(["disponible", "partiel"]);
    expect(r[1].manquant).toBeCloseTo(100);
    expect(r[0].allocations[0].quantite).toBeCloseTo(0.2);
    expect(JSON.stringify(stock)).toBe(avant);
  });
  it("priorise les péremptions et ignore les lots périmés le soir du repas", () => {
    const r = reserverIngredients("foyer", [besoin("1")], [lot("ancien", 500, "g", { date_peremption_connue: "2026-12-19" }), lot("urgent", 200, "g", { date_peremption_connue: "2026-12-20" }), lot("recent", 200, "g", { date_peremption_connue: "2026-12-25" })]);
    expect(r[0].allocations.map((a) => a.lotId)).toEqual(["urgent"]);
  });
  it("privilégie les anciens surgelés à péremption égale", () => {
    const r = reserverIngredients("foyer", [besoin("1")], [lot("recent", 200, "g", { zone: "congelateur", date_congelation: "2026-12-10" }), lot("ancien", 200, "g", { zone: "congelateur", date_congelation: "2026-10-10" })]);
    expect(r[0].allocations[0].lotId).toBe("ancien");
  });
  it("ne garantit pas qu’un lot de quantité inconnue suffit à deux repas", () => {
    const r = reserverIngredients("foyer", [besoin("1"), besoin("2")], [lot("a", null, null)]);
    expect(r.map((l) => l.etat)).toEqual(["incertain", "incertain"]);
    expect(r.every((l) => l.partage && l.manquant === null && l.allocations[0].quantite === null)).toBe(true);
  });
  it("ne fait pas confiance à une quantité d’achat quand le niveau est devenu bas", () => {
    const r = reserverIngredients("foyer", [besoin("1")], [lot("a", 1000, "g", { niveau: "bas" })]);
    expect(r[0].etat).toBe("incertain");
    expect(r[0].allocations[0].quantite).toBeNull();
  });
  it("réserve indicativement les unités incompatibles et les doses non renseignées", () => {
    expect(reserverIngredients("foyer", [besoin("1")], [lot("a", 2, "pièces")])[0].etat).toBe("incertain");
    const r = reserverIngredients("foyer", [besoin("1", null), besoin("2")], [lot("a", 200, "g")]);
    expect(r.map((l) => l.etat)).toEqual(["incertain", "incertain"]);
  });
  it("n’utilise ni un lot épuisé, ni un produit ménager, ni le stock d’un autre foyer", () => {
    const r = reserverIngredients("foyer", [besoin("1")], [lot("a", 200, "g", { niveau: "epuise" }), lot("b", 200, "g", { foyer_id: "autre" }), lot("c", 200, "g", { type: "menager" })]);
    expect(r[0].etat).toBe("manquant"); expect(r[0].manquant).toBe(200);
  });
  it("ne rapproche pas un ingrédient libre au stock par une simple ressemblance de nom", () => {
    expect(reserverIngredients("foyer", [besoin("1", 200, { produitId: null })], [lot("a", 200, "g")])[0].etat).toBe("manquant");
  });
  it("ne génère pas un déficit infinitésimal à cause des virgules flottantes", () => {
    const r = reserverIngredients("foyer", [besoin("1", 0.3, { unite: "kg" })], [lot("a", 0.1, "kg"), lot("b", 0.2, "kg")]);
    expect(r[0].etat).toBe("disponible"); expect(r[0].manquant).toBe(0);
  });
  it("refuse les dates impossibles et les besoins dupliqués", () => {
    expect(() => reserverIngredients("foyer", [besoin("1", 200, { dateSoir: "2026-02-31" })], [])).toThrow("Date");
    expect(() => reserverIngredients("foyer", [besoin("1"), besoin("1")], [])).toThrow("dupliqué");
  });
});
