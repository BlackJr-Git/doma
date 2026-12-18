import { describe, expect, it } from "vitest";
import { PROPOSITIONS_SYSTEM, reponsePropositionsSchema, requetePropositionsSchema } from "../server/propositions";

const proposition = {
  titre: "Riz saumon express",
  description: "Un plat simple en 25 minutes.",
  portions: 2,
  preparationMin: 5,
  cuissonMin: 20,
  equipements: ["air fryer"],
  ingredients: [{ libelle: "Riz", quantite: 200, unite: "g", produitId: "p1" }, { libelle: "Saumon", quantite: 1, unite: "pièce", produitId: null }],
  etapes: ["Cuire le riz.", "Cuire le saumon à l’air fryer."],
};

describe("Propositions de recettes IA", () => {
  it("valide une requête avec un contexte libre", () => {
    const r = requetePropositionsSchema.parse({ contexte: { localisation: "RDC", equipements: ["air fryer"], stock_urgent: [{ nom: "Saumon" }] } });
    expect(r.contexte.localisation).toBe("RDC");
    expect(() => requetePropositionsSchema.parse({})).toThrow();
  });
  it("accepte jusqu’à 4 propositions complètes et remplit les valeurs par défaut", () => {
    const r = reponsePropositionsSchema.parse({ propositions: [{ ...proposition, cuissonMin: null, equipements: undefined }] });
    expect(r.propositions[0].cuissonMin).toBeNull();
    expect(r.propositions[0].equipements).toEqual([]);
    expect(r.propositions[0].portions).toBe(2);
  });
  it("refuse plus de 8 ingrédients, les portions absurdes et les champs en trop", () => {
    const tropDIngredients = { ...proposition, ingredients: Array.from({ length: 9 }, (_, i) => ({ libelle: `Ingrédient ${i}`, quantite: null, unite: null, produitId: null })) };
    expect(() => reponsePropositionsSchema.parse({ propositions: [tropDIngredients] })).toThrow();
    expect(() => reponsePropositionsSchema.parse({ propositions: [{ ...proposition, portions: 0 }] })).toThrow();
    expect(() => reponsePropositionsSchema.parse({ propositions: [{ ...proposition, extra: true }] })).toThrow();
    expect(() => reponsePropositionsSchema.parse({ propositions: [] })).toThrow();
  });
  it("garde les règles produit dans la consigne envoyée au modèle", () => {
    expect(PROPOSITIONS_SYSTEM).toContain("8 ingrédients maximum");
    expect(PROPOSITIONS_SYSTEM).toContain("allergies");
    expect(PROPOSITIONS_SYSTEM).toContain("stock_urgent");
    expect(PROPOSITIONS_SYSTEM).toContain("produitId");
  });
});
