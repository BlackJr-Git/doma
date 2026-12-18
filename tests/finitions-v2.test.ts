import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNodeDb, type NodeDb } from "./helpers/nodeDb";
import { runMigrations } from "../src/db/migrate";
import { foyerActif } from "../src/db/repositories/archives";
import { sauverRecette } from "../src/db/repositories/recettes";
import { upsertProduit } from "../src/db/repositories/produits";
import { entrerLot, listerStockActif } from "../src/db/repositories/stock";
import { confirmerRepas, listerRepas, preparerRepas } from "../src/db/repositories/menus";
import { lireReservations } from "../src/db/repositories/reservations";
import {
  cuisinerRepas,
  enregistrerRetour,
  listerPlatsSecours,
  listerRetours,
  servirPlatSecours,
} from "../src/db/repositories/finitionsMenus";
import { lotsUrgents, platsDeSecoursDisponibles, portionsCongelables, suggererRecettes } from "../src/db/rules/priorites";
import { calculerRappels } from "../src/db/rules/rappels";
import { preferencesDefaut } from "../src/db/repositories/parametres";
import { decoderRepas, type LigneRepas } from "../src/db/menus";
import type { StockActif } from "../src/db/types";

function lot(partiel: Partial<StockActif> = {}): StockActif {
  return {
    id: "l1", foyer_id: "f", produit_id: "p1", zone: "frigo", niveau: "ok", quantite: 1, unite: "pièce", portions: null,
    date_entree: "2026-12-10T12:00:00.000Z", date_ouverture: null, date_congelation: null, date_peremption_estimee: null,
    source: "manuel", statut: "actif", created_at: "2026-12-10T12:00:00.000Z", updated_at: "2026-12-10T12:00:00.000Z",
    deleted_at: null, nom: "Yaourt", categorie: null, type: "alimentaire", ...partiel,
  };
}

describe("Règles de finition V2", () => {
  const maintenant = new Date("2026-12-16T12:00:00.000Z");
  it("classe les lots urgents : périmé, proche, congelé ancien, bientôt", () => {
    const stock = [
      lot({ id: "ok", date_peremption_estimee: "2026-12-25T12:00:00.000Z" }),
      lot({ id: "perime", date_peremption_estimee: "2026-12-15T12:00:00.000Z", nom: "Lait" }),
      lot({ id: "proche", date_peremption_estimee: "2026-12-17T12:00:00.000Z", nom: "Yaourt" }),
      lot({ id: "congele", zone: "congelateur", date_congelation: "2026-10-01T12:00:00.000Z", date_entree: "2026-10-01T12:00:00.000Z", nom: "Poisson" }),
      lot({ id: "menager", type: "menager", date_peremption_estimee: "2026-12-15T12:00:00.000Z", nom: "Javel" }),
    ];
    expect(lotsUrgents(stock, maintenant).map((u) => u.lot.id)).toEqual(["perime", "proche", "congele"]);
  });
  it("priorise les recettes qui consomment les lots urgents et tient compte des retours", () => {
    const stock = [lot({ id: "l1", produit_id: "yaourt", nom: "Yaourt", date_peremption_estimee: "2026-12-17T12:00:00.000Z" })];
    const recettes = [
      { id: "r1", titre: "Riz blanc", ingredients: [{ libelle: "Riz", produitId: "riz" }] },
      { id: "r2", titre: "Yaourt aux fruits", ingredients: [{ libelle: "Yaourt", produitId: "yaourt" }] },
      { id: "r3", titre: "Gâteau au yaourt", ingredients: [{ libelle: "yaourt", produitId: null }] },
    ];
    const retours = [
      { id: "x", foyer_id: "f", repas_id: null, recette_id: "r1", titre: "Riz blanc", avis: "bof" as const, portions_congelees: 0, created_at: "2026-12-15T12:00:00.000Z" },
      { id: "y", foyer_id: "f", repas_id: null, recette_id: "r1", titre: "Riz blanc", avis: "bof" as const, portions_congelees: 0, created_at: "2026-12-14T12:00:00.000Z" },
      { id: "z", foyer_id: "f", repas_id: null, recette_id: "r3", titre: "Gâteau au yaourt", avis: "aime" as const, portions_congelees: 0, created_at: "2026-12-15T12:00:00.000Z" },
    ];
    const s = suggererRecettes(recettes, stock, retours, maintenant);
    expect(s[0].recette.id).toBe("r3"); // aime récent + ingrédient urgent
    expect(s.map((x) => x.recette.id)).toEqual(["r3", "r2"]); // r2 avant r1, r1 exclue (bof sans ingrédient urgent)
    expect(s[1].raisons).toContain("À cuisiner vite");
    expect(s.find((x) => x.recette.id === "r1")).toBeUndefined(); // aucun ingrédient urgent, avis négatifs
    expect(s.some((x) => x.recette.id === "r3")).toBe(true);
  });
  it("borne les portions congelables et filtre les plats de secours", () => {
    expect(portionsCongelables(4, 2)).toBe(2);
    expect(portionsCongelables(4, 9)).toBe(4);
    expect(portionsCongelables(null, 2)).toBe(0);
    expect(portionsCongelables(4, -1)).toBe(0);
    const plats = [
      { id: "a", titre: "A", portions: 2, date_congelation: "2026-12-10T12:00:00Z", deleted_at: null },
      { id: "b", titre: "B", portions: 0, date_congelation: "2026-12-01T12:00:00Z", deleted_at: null },
      { id: "c", titre: "C", portions: 1, date_congelation: "2026-12-05T12:00:00Z", deleted_at: "2026-12-06T12:00:00Z" },
    ] as Parameters<typeof platsDeSecoursDisponibles>[0];
    expect(platsDeSecoursDisponibles(plats).map((p) => p.id)).toEqual(["a"]);
  });
});

describe("Repas cuisiné, retours et plats de secours : base réelle", () => {
  let db: NodeDb; let foyer: string; let riz: string; let saumon: string; let recetteId: string;
  beforeEach(async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));
    db = createNodeDb(); await runMigrations(db); foyer = await foyerActif(db);
    riz = await upsertProduit(db, foyer, { nom: "Riz", zoneConseillee: "placard" });
    saumon = await upsertProduit(db, foyer, { nom: "Saumon", zoneConseillee: "congelateur", dureeCongelateurJ: 180 });
    recetteId = await sauverRecette(db, foyer, {
      titre: "Riz au saumon", portions: 2,
      ingredients: [{ libelle: "Riz", produitId: riz, quantite: 200, unite: "g" }, { libelle: "Saumon", produitId: saumon, quantite: 1, unite: "pièce" }],
      etapes: ["Cuire le riz.", "Ajouter le saumon."],
    });
  });
  afterEach(() => { vi.useRealTimers(); db.raw.close(); });

  it("déduit le stock quand le repas est cuisiné et libère les réservations", async () => {
    const lotRiz = await entrerLot(db, { foyerId: foyer, produitId: riz, zone: "placard", quantite: 500, unite: "g" });
    const lotSaumon = await entrerLot(db, { foyerId: foyer, produitId: saumon, zone: "congelateur", quantite: 1, unite: "pièce" });
    const apercu = await preparerRepas(db, foyer, { dateSoir: "2026-12-20", type: "recette", recetteId, portions: 2 });
    const repasId = await confirmerRepas(db, foyer, apercu);
    expect((await lireReservations(db, foyer)).every((r) => r.etat === "disponible")).toBe(true);
    const r = await cuisinerRepas(db, foyer, repasId, 0);
    expect(r.portionsCongelables).toBe(2);
    const stock = await listerStockActif(db, foyer);
    expect(stock.find((s) => s.id === lotRiz)?.quantite).toBeCloseTo(300);
    expect(stock.find((s) => s.id === lotSaumon)).toBeUndefined(); // vidé → consommé
    const statut = await db.getFirstAsync<{ statut: string }>("SELECT statut FROM repas_planifies WHERE id = ?", [repasId]);
    expect(statut?.statut).toBe("cuisine");
    expect(await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM allocations_repas WHERE foyer_id = ?", [foyer])).toEqual({ n: 0 });
    const mouvements = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM mouvements_stock WHERE type = 'consomme' AND stock_item_id IN (?, ?)", [lotRiz, lotSaumon]);
    expect(mouvements?.n).toBe(2);
    await expect(cuisinerRepas(db, foyer, repasId, 0)).rejects.toThrow("déjà été cuisiné");
  });

  it("passe un lot sans quantité connue à « bas » sans le vider", async () => {
    const lotRiz = await entrerLot(db, { foyerId: foyer, produitId: riz, zone: "placard", quantite: null, unite: null });
    const lotSaumon = await entrerLot(db, { foyerId: foyer, produitId: saumon, zone: "congelateur", quantite: null, unite: null });
    const repasId = await confirmerRepas(db, foyer, await preparerRepas(db, foyer, { dateSoir: "2026-12-20", type: "recette", recetteId, portions: 2 }));
    await cuisinerRepas(db, foyer, repasId, 0);
    const stock = await listerStockActif(db, foyer);
    expect(stock.find((s) => s.id === lotRiz)?.niveau).toBe("bas");
    expect(stock.find((s) => s.id === lotSaumon)?.niveau).toBe("bas");
    expect(stock.find((s) => s.id === lotRiz)?.statut).toBe("actif");
  });

  it("enregistre un retour et congèle les portions restantes dans le menu de secours", async () => {
    const lotRiz = await entrerLot(db, { foyerId: foyer, produitId: riz, zone: "placard", quantite: 500, unite: "g" });
    const lotSaumon = await entrerLot(db, { foyerId: foyer, produitId: saumon, zone: "congelateur", quantite: 1, unite: "pièce" });
    void lotRiz; void lotSaumon;
    const repasId = await confirmerRepas(db, foyer, await preparerRepas(db, foyer, { dateSoir: "2026-12-20", type: "recette", recetteId, portions: 2 }));
    await cuisinerRepas(db, foyer, repasId, 0);
    const { platSecoursId } = await enregistrerRetour(db, foyer, { repasId, recetteId, titre: "Riz au saumon", avis: "aime", portionsCongelees: 1 });
    expect(platSecoursId).not.toBeNull();
    expect((await listerRetours(db, foyer))[0]).toMatchObject({ avis: "aime", portions_congelees: 1 });
    let plats = await listerPlatsSecours(db, foyer);
    expect(plats).toHaveLength(1);
    expect(plats[0]).toMatchObject({ titre: "Riz au saumon", portions: 1, recette_id: recetteId });
    expect(await servirPlatSecours(db, foyer, platSecoursId!)).toBe(0);
    plats = await listerPlatsSecours(db, foyer);
    expect(plats).toHaveLength(0);
    await expect(servirPlatSecours(db, foyer, platSecoursId!)).rejects.toThrow("plus disponible");
  });

  it("planifie un rappel de décongélation la veille du repas au soir", async () => {
    await entrerLot(db, { foyerId: foyer, produitId: saumon, zone: "congelateur", quantite: 2, unite: "pièce" });
    const repasId = await confirmerRepas(db, foyer, await preparerRepas(db, foyer, { dateSoir: "2026-12-22", type: "recette", recetteId, portions: 2 }));
    const lignes = await db.getAllAsync<LigneRepas>("SELECT * FROM repas_planifies WHERE foyer_id = ?", [foyer]);
    const repas = lignes.map(decoderRepas);
    expect(repas[0].id).toBe(repasId);
    const p = { ...preferencesDefaut, notifications: true };
    const lots = await listerStockActif(db, foyer);
    const rappels = calculerRappels(lots, [], p, new Date("2026-12-20T12:00:00"), null, [], repas);
    const rappel = rappels.find((r) => r.cle.startsWith("decongelation:"));
    expect(rappel).toBeDefined();
    expect(rappel?.destination).toBe("/menus");
    expect(rappel?.date.getDate()).toBe(21);
    expect(rappel?.date.getHours()).toBe(19);
    expect(rappel?.texte).toContain("Riz au saumon");
    // Plus de rappel une fois le repas cuisiné
    await cuisinerRepas(db, foyer, repasId, 0);
    const apres = (await db.getAllAsync<LigneRepas>("SELECT * FROM repas_planifies WHERE foyer_id = ?", [foyer])).map(decoderRepas);
    expect(calculerRappels(await listerStockActif(db, foyer), [], p, new Date("2026-12-20T12:00:00"), null, [], apres).some((r) => r.cle.startsWith("decongelation:"))).toBe(false);
  });
});
