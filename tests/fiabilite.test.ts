import { beforeEach, describe, expect, it } from "vitest";
import { createNodeDb, type NodeDb } from "./helpers/nodeDb";
import { runMigrations } from "../src/db/migrate";
import { ensureFoyer } from "../src/db/repositories/foyer";
import { upsertProduit } from "../src/db/repositories/produits";
import { ajouterArticle, cocherArticle, listerListeOuverte } from "../src/db/repositories/courses";
import { entrerLot, listerStockActif, ouvrirLot, transferer } from "../src/db/repositories/stock";
import { atomique } from "../src/db/transaction";
import { validerTicket, trouverFusionTicket } from "../src/features/ticket/ticket";

describe("fiabilité des commandes", () => {
  let db: NodeDb;
  let foyerId: string;
  beforeEach(async () => {
    db = createNodeDb();
    await runMigrations(db);
    foyerId = await ensureFoyer(db);
  });
  it("dédoublonne les saisies libres normalisées même concurrentes", async () => {
    const ids = await Promise.all(["Café", " cafe ", "CAFÉ"].map((libelleLibre) => ajouterArticle(db, { foyerId, libelleLibre })));
    expect(new Set(ids).size).toBe(1);
    expect(await listerListeOuverte(db, foyerId)).toHaveLength(1);
  });
  it("annule toute une commande composée sans transaction imbriquée", async () => {
    await expect(atomique(db, async (tx) => {
      const produitId = await upsertProduit(tx, foyerId, { nom: "Lait" });
      await entrerLot(tx, { foyerId, produitId, zone: "frigo" });
      throw new Error("interruption");
    })).rejects.toThrow("interruption");
    expect(await listerStockActif(db, foyerId)).toHaveLength(0);
    expect(await db.getAllAsync("SELECT * FROM produits")).toHaveLength(0);
  });
  it("calcule l’ouverture sans inventer une durée inconnue", async () => {
    const lait = await upsertProduit(db, foyerId, { nom: "Lait", dureeOuvertJ: 3 });
    const id = await entrerLot(db, { foyerId, produitId: lait, zone: "frigo" }, new Date("2026-12-10T10:00:00Z"));
    expect((await listerStockActif(db, foyerId))[0].date_peremption_estimee).toBeNull();
    await ouvrirLot(db, id, new Date("2026-12-11T10:00:00Z"));
    const lot = (await listerStockActif(db, foyerId))[0];
    expect(lot.date_ouverture).toBe("2026-12-11T10:00:00Z");
    expect(new Date(lot.date_peremption_estimee!).toISOString()).toBe("2026-12-14T10:00:00.000Z");
  });
  it("ne congèle pas un lot périmé", async () => {
    const produitId = await upsertProduit(db, foyerId, { nom: "Poisson", dureeFrigoJ: 1 });
    const id = await entrerLot(db, { foyerId, produitId, zone: "frigo" }, new Date("2026-12-10T10:00:00Z"));
    await expect(transferer(db, id, "congelateur", new Date("2026-12-12T10:00:00Z"))).rejects.toThrow("périmé");
    expect((await listerStockActif(db, foyerId))[0].zone).toBe("frigo");
  });
  it("annule tout le ticket si une ligne échoue", async () => {
    await expect(validerTicket(db, foyerId, [
      { id: "valide", nom: "Riz", zoneSuggeree: "placard" },
      { id: "invalide", nom: "Lait", quantite: -2, zoneSuggeree: "frigo" },
    ])).rejects.toThrow();
    expect(await listerStockActif(db, foyerId)).toHaveLength(0);
    expect(await db.getAllAsync("SELECT * FROM imports_ticket")).toHaveLength(0);
  });
  it("fractionne sans multiplier la quantité totale", async () => {
    await validerTicket(db, foyerId, [{ id: "fraction", nom: "Poulet", quantite: 2, unite: "kg", portions: 4, portionsFrigo: 1, zoneSuggeree: "congelateur", produit: { dureeFrigoJ: 2, dureeCongelateurJ: 180 } }]);
    const stock = await listerStockActif(db, foyerId);
    expect(stock).toHaveLength(2);
    expect(stock.reduce((total, s) => total + (s.quantite ?? 0), 0)).toBe(2);
    expect(stock.find((s) => s.zone === "frigo")?.quantite).toBe(0.5);
    expect(stock.find((s) => s.zone === "congelateur")?.portions).toBe(3);
  });
  it("renseigne la date de congélation lors de l’entrée directe", async () => {
    const produitId = await upsertProduit(db, foyerId, { nom: "Poisson" });
    await entrerLot(db, { foyerId, produitId, zone: "congelateur" }, new Date("2026-12-10T10:00:00Z"));
    expect((await listerStockActif(db, foyerId))[0].date_congelation).toBe("2026-12-10T10:00:00Z");
  });
  it("rapproche le même achat sans addition et ne rejoue pas une ligne importée", async () => {
    const produitId = await upsertProduit(db, foyerId, { nom: "Lait" });
    const id = await ajouterArticle(db, { foyerId, produitId, quantite: 2 });
    await cocherArticle(db, id);
    const fusion = await trouverFusionTicket(db, foyerId, "Lait");
    const lignes = [{ id: "import-unique:1", nom: "Lait", quantite: 2, zoneSuggeree: "frigo" as const, fusion }];
    await validerTicket(db, foyerId, lignes);
    await validerTicket(db, foyerId, lignes);
    const stock = await listerStockActif(db, foyerId);
    expect(stock).toHaveLength(1);
    expect(stock[0].quantite).toBe(2);
  });
});
