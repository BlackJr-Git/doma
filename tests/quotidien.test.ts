import { beforeEach, describe, expect, it } from "vitest";
import { createNodeDb, type NodeDb } from "./helpers/nodeDb";
import { runMigrations } from "../src/db/migrate";
import { ensureFoyer } from "../src/db/repositories/foyer";
import { listerStockActif, entrerLot } from "../src/db/repositories/stock";
import { listProduits, upsertProduit } from "../src/db/repositories/produits";
import { lireDemarrage, sauverDemarrage, terminerDemarrage } from "../src/db/repositories/demarrage";
import { editionVide, lireBrouillon, sauverBrouillon, type BrouillonTicket } from "../src/db/repositories/brouillons";
import { ajouterArticle, ajouterListeFond, autoCompleterListe, listerListeOuverte, modifierArticleCourses, modifierHabitudes } from "../src/db/repositories/courses";
import { filtrerStock, rechercherProduits, trierStock } from "../src/db/rules/recherche";
import { coursesPourMagasin } from "../src/db/rules/magasin";
import { validerTicket } from "../src/db/repositories/ticket";
import { atomique } from "../src/db/transaction";

describe("Parcours quotidiens hors ligne", () => {
  let db: NodeDb; let foyer: string;
  beforeEach(async () => { db = createNodeDb(); await runMigrations(db); foyer = await ensureFoyer(db); });
  it("recherche sans accents et distingue le catalogue du stock", async () => {
    const id = await upsertProduit(db, foyer, { nom: "Crème fraîche" });
    await upsertProduit(db, foyer, { nom: "Crème dessert" });
    await entrerLot(db, { foyerId: foyer, produitId: id, zone: "frigo" });
    const stock = await listerStockActif(db, foyer); const catalogue = await listProduits(db, foyer);
    expect(rechercherProduits(catalogue, stock, "  CREME   fraîche  ")[0].lots).toHaveLength(1);
    expect(rechercherProduits(catalogue, stock, "dessert")[0].lots).toHaveLength(0);
    expect(rechercherProduits(catalogue, stock, "   ")).toEqual([]);
    expect(filtrerStock(stock, "creme", "ouverts")).toEqual([]);
    expect(filtrerStock(stock, "absent", "tous")).toEqual([]);
  });
  it("applique quantité habituelle et magasin sans sommer des unités", async () => {
    const produit = await upsertProduit(db, foyer, { nom: "Pommes" });
    const fond = await ajouterListeFond(db, foyer, produit);
    await modifierHabitudes(db, foyer, fond, { quantite: 500, unite: "g", magasin: "marche" });
    await autoCompleterListe(db, foyer);
    let liste = await listerListeOuverte(db, foyer);
    expect(liste[0]).toMatchObject({ quantite: 500, unite: "g", magasin: "marche" });
    await modifierArticleCourses(db, foyer, liste[0].id, { quantite: 2, unite: "kg", magasin: "supermarche" });
    liste = await listerListeOuverte(db, foyer);
    expect(coursesPourMagasin(liste, "supermarche")[0]).toMatchObject({ quantite: 2, unite: "kg" });
    expect(coursesPourMagasin(liste, "marche")).toHaveLength(0);
    await expect(modifierArticleCourses(db, foyer, liste[0].id, { quantite: Number.NaN, unite: null, magasin: "marche" })).rejects.toThrow();
  });
  it("compte les articles sans magasin avec le supermarché", async () => {
    await ajouterArticle(db, { foyerId: foyer, libelleLibre: "Éponge", raison: "manuel" });
    expect(coursesPourMagasin(await listerListeOuverte(db, foyer), "supermarche")).toHaveLength(1);
  });
  it("reprend le démarrage et ne crée jamais de stock fictif", async () => {
    expect((await lireDemarrage(db, foyer)).termine).toBe(false);
    await sauverDemarrage(db, foyer, { termine: false, etape: 1, selection: ["Lait"] });
    expect(await lireDemarrage(db, foyer)).toMatchObject({ etape: 1, selection: ["Lait"] });
    await terminerDemarrage(db, foyer, ["Lait", "Lait", "Riz"]);
    await terminerDemarrage(db, foyer, ["Lait", "Riz"]);
    expect((await lireDemarrage(db, foyer)).termine).toBe(true);
    expect(await listerStockActif(db, foyer)).toHaveLength(0);
    expect(await listerListeOuverte(db, foyer)).toHaveLength(2);
  });
  it("ne force pas le démarrage sur un foyer rempli et permet de passer", async () => {
    await upsertProduit(db, foyer, { nom: "Existant" });
    expect((await lireDemarrage(db, foyer)).termine).toBe(true);
    await terminerDemarrage(db, foyer, []);
    expect(await listerListeOuverte(db, foyer)).toHaveLength(0);
  });
  it("préserve les saisies brutes du ticket puis termine l’import atomiquement", async () => {
    const brouillon: BrouillonTicket = { version: 1, id: "ticket-test", texte: "LAIT", magasin: "supermarche", etape: "validation", lignes: [{ id: "ligne-stable", nom: "Lait", confiance: 0.4, zoneSuggeree: "frigo" }], journalId: null, edition: { ...editionVide(), corrections: { "ligne-stable": { nom: "", quantite: "1,", unite: "", portions: "", frigo: "" } }, conservation: { "ligne-stable": { dureeFrigoJ: "0." } } } };
    await sauverBrouillon(db, foyer, brouillon);
    expect(await lireBrouillon(db, foyer)).toEqual(brouillon);
    await expect(atomique(db, async (tx) => { await validerTicket(tx, foyer, [{ ...brouillon.lignes[0], quantite: -1 }]); await sauverBrouillon(tx, foyer, { ...brouillon, etape: "importe" }); })).rejects.toThrow();
    expect((await lireBrouillon(db, foyer))?.etape).toBe("validation");
    await atomique(db, async (tx) => { await validerTicket(tx, foyer, brouillon.lignes); await sauverBrouillon(tx, foyer, { ...brouillon, etape: "importe" }); });
    expect(await lireBrouillon(db, foyer)).toBeNull();
    await validerTicket(db, foyer, brouillon.lignes);
    expect(await listerStockActif(db, foyer)).toHaveLength(1);
  });
});

describe("Tri du stock : à manger en premier", () => {
  const lot = (id: string, nom: string, extra: Partial<import("../src/db/types").StockActif> = {}) => ({
    id, foyer_id: "f", produit_id: "p-" + id, revision: 0, zone: "frigo" as const, niveau: "ok" as const, quantite: null, unite: null, portions: null,
    date_entree: "2026-12-10T12:00:00.000Z", date_ouverture: null, date_congelation: null, date_peremption_estimee: null,
    source: "manuel" as const, statut: "actif" as const, created_at: "2026-12-10T12:00:00.000Z", updated_at: "2026-12-10T12:00:00.000Z", deleted_at: null,
    nom, categorie: null, type: "alimentaire" as const, ...extra,
  });
  it("place les péremptions les plus proches devant, puis les congelés anciens, puis les sans date", () => {
    const stock = [
      lot("a", "Riz"),
      lot("b", "Yaourt", { date_peremption_estimee: "2026-12-20T12:00:00.000Z" }),
      lot("c", "Lait", { date_peremption_connue: "2026-12-17T12:00:00.000Z", date_peremption_estimee: "2026-12-25T12:00:00.000Z" }),
      lot("d", "Poisson", { zone: "congelateur", date_congelation: "2026-10-01T12:00:00.000Z" }),
      lot("e", "Poulet", { zone: "congelateur", date_congelation: "2026-12-01T12:00:00.000Z" }),
    ];
    expect(trierStock(stock).map((s) => s.id)).toEqual(["c", "b", "d", "e", "a"]);
    expect(stock.map((s) => s.id)).toEqual(["a", "b", "c", "d", "e"]); // pas de mutation
  });
});
