import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNodeDb, type NodeDb } from "./helpers/nodeDb";
import { MIGRATIONS, runMigrations } from "../src/db/migrate";
import { foyerActif } from "../src/db/repositories/archives";
import { sauverRecette } from "../src/db/repositories/recettes";
import { upsertProduit } from "../src/db/repositories/produits";
import { entrerLot, changerNiveau } from "../src/db/repositories/stock";
import { preparerRepas, confirmerRepas, listerRepas, annulerRepas } from "../src/db/repositories/menus";
import { reconcilierReservations, lireReservations } from "../src/db/repositories/reservations";
import { semaineDu } from "../src/db/menus";
import { exporterFoyer, lireSauvegarde, restaurerCopie } from "../src/db/repositories/sauvegardes";

const recette = { titre: "Riz aux légumes", portions: 2, ingredients: [{ libelle: "Riz", produitId: null as string | null, quantite: 200, unite: "g" }], etapes: ["Cuire le riz."] };
describe("Planning des soirs", () => {
  let db: NodeDb; let foyer: string; let produit: string; let idRecette: string;
  beforeEach(async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));
    db = createNodeDb(); await runMigrations(db); foyer = await foyerActif(db);
    produit = await upsertProduit(db, foyer, { nom: "Riz", zoneConseillee: "placard" });
    idRecette = await sauverRecette(db, foyer, { ...recette, ingredients: [{ ...recette.ingredients[0], produitId: produit }] });
  });
  afterEach(() => { vi.useRealTimers(); db.raw.close(); });
  const entree = (recetteId: string) => ({ dateSoir: "2026-12-21", type: "recette" as const, recetteId, portions: 2 });
  it("prépare un aperçu sans écrire le planning ni consommer le stock", async () => {
    await entrerLot(db, { foyerId: foyer, produitId: produit, zone: "placard", quantite: 500, unite: "g" });
    const p = await preparerRepas(db, foyer, entree(idRecette));
    expect(p.reservations[0].etat).toBe("disponible");
    expect(await listerRepas(db, foyer)).toHaveLength(0);
    await confirmerRepas(db, foyer, p);
    expect((await lireReservations(db, foyer))[0].etat).toBe("disponible");
    expect(await db.getFirstAsync("SELECT quantite, revision FROM stock_items")).toEqual({ quantite: 500, revision: 0 });
    expect(await db.getFirstAsync("SELECT COUNT(*) AS n FROM mouvements_stock")).toEqual({ n: 1 });
  });
  it("garde la version de recette retenue malgré une édition ultérieure", async () => {
    await confirmerRepas(db, foyer, await preparerRepas(db, foyer, entree(idRecette)));
    await sauverRecette(db, foyer, { ...recette, titre: "Riz modifié", ingredients: [{ ...recette.ingredients[0], quantite: 900 }] }, { id: idRecette, revision: 0 });
    const repas = (await listerRepas(db, foyer))[0];
    expect(repas.recette?.ingredients[0].quantite).toBe(200);
    expect(repas.titre).toBe("Riz aux légumes");
  });
  it("refuse l’aperçu si le stock a changé entre proposition et validation", async () => {
    const lot = await entrerLot(db, { foyerId: foyer, produitId: produit, zone: "placard", quantite: 500, unite: "g" });
    const p = await preparerRepas(db, foyer, entree(idRecette));
    await changerNiveau(db, lot, "bas");
    await expect(confirmerRepas(db, foyer, p)).rejects.toThrow("changé");
    expect(await listerRepas(db, foyer)).toHaveLength(0);
  });
  it("rend une validation répétée idempotente et empêche deux repas actifs le même soir", async () => {
    const p = await preparerRepas(db, foyer, entree(idRecette));
    expect(await confirmerRepas(db, foyer, p)).toBe(await confirmerRepas(db, foyer, p));
    await expect(preparerRepas(db, foyer, { dateSoir: "2026-12-21", type: "sortie" })).rejects.toThrow("soir");
    expect(await listerRepas(db, foyer)).toHaveLength(1);
  });
  it("déplace, ajuste les portions et libère les réservations à l’annulation", async () => {
    const id = await confirmerRepas(db, foyer, await preparerRepas(db, foyer, entree(idRecette)));
    const p = await preparerRepas(db, foyer, { ...entree(idRecette), dateSoir: "2026-12-22", portions: 4, id, revision: 0 });
    await confirmerRepas(db, foyer, p);
    expect((await lireReservations(db, foyer))[0].besoin.quantite).toBe(400);
    await annulerRepas(db, foyer, id, 1);
    expect(await lireReservations(db, foyer)).toHaveLength(0);
    expect((await listerRepas(db, foyer))[0].statut).toBe("annule");
  });
  it("refuse les recettes étrangères au foyer et les dates impossibles", async () => {
    await expect(preparerRepas(db, "autre", entree(idRecette))).rejects.toThrow();
    await expect(preparerRepas(db, foyer, { ...entree(idRecette), dateSoir: "2026-02-31" })).rejects.toThrow();
  });
  it("ne réserve plus les repas passés et laisse les cases libres sans faux stock", async () => {
    await confirmerRepas(db, foyer, await preparerRepas(db, foyer, { ...entree(idRecette), dateSoir: "2026-12-19" }));
    await confirmerRepas(db, foyer, await preparerRepas(db, foyer, { dateSoir: "2026-12-21", type: "libre" }));
    await reconcilierReservations(db, foyer);
    expect(await lireReservations(db, foyer)).toHaveLength(0);
    expect(await db.getFirstAsync("SELECT COUNT(*) AS n FROM stock_items")).toEqual({ n: 0 });
  });
  it("actualise les réservations après une action manuelle V1", async () => {
    const lot = await entrerLot(db, { foyerId: foyer, produitId: produit, zone: "placard", quantite: 500, unite: "g" });
    await confirmerRepas(db, foyer, await preparerRepas(db, foyer, entree(idRecette)));
    await changerNiveau(db, lot, "epuise");
    await reconcilierReservations(db, foyer);
    expect((await lireReservations(db, foyer))[0].etat).toBe("manquant");
  });
  it("annule toute la commande si la persistance des réservations échoue", async () => {
    const p = await preparerRepas(db, foyer, entree(idRecette));
    await db.execAsync("CREATE TRIGGER refuser_reservation BEFORE INSERT ON reservations_repas BEGIN SELECT RAISE(ABORT, 'disque'); END");
    await expect(confirmerRepas(db, foyer, p)).rejects.toThrow("disque");
    expect(await listerRepas(db, foyer)).toHaveLength(0);
  });
  it("restaure les repas, snapshots et allocations vers de nouveaux identifiants", async () => {
    await entrerLot(db, { foyerId: foyer, produitId: produit, zone: "placard", quantite: 500, unite: "g" });
    await confirmerRepas(db, foyer, await preparerRepas(db, foyer, entree(idRecette)));
    const copie = await restaurerCopie(db, await exporterFoyer(db, foyer));
    const s = await exporterFoyer(db, copie);
    expect(s.schema).toBe(8);
    const r = (await listerRepas(db, copie))[0];
    expect(r.recette?.ingredients[0].produitId).toBe(s.donnees.produits[0].id);
    expect(r.recetteId).toBe(s.donnees.recettes[0].id);
    expect((await lireReservations(db, copie))[0].allocations[0].lotId).toBe(s.donnees.stock_items[0].id);
    expect(s.donnees.repas_planifies[0].derniere_commande_id).toBeNull();
  });
  it("conserve le lecteur V2 au schéma 7", async () => {
    const actuel = await exporterFoyer(db, foyer);
    const donnees = Object.fromEntries(Object.entries(actuel.donnees).filter(([t]) => !["repas_planifies", "reservations_repas", "allocations_repas", "contributions_courses"].includes(t)));
    const copie = await restaurerCopie(db, lireSauvegarde(JSON.stringify({ ...Object.fromEntries(Object.entries(actuel).filter(([k]) => k !== "fenetreMenus")), version: 2, schema: 7, donnees })));
    expect((await exporterFoyer(db, copie)).donnees.recettes).toHaveLength(1);
    expect(await listerRepas(db, copie)).toHaveLength(0);
  });
  it("refuse les références étrangères cachées dans un snapshot sans créer de foyer", async () => {
    await confirmerRepas(db, foyer, await preparerRepas(db, foyer, entree(idRecette)));
    const s = await exporterFoyer(db, foyer); const r = JSON.parse(s.donnees.repas_planifies[0].recette_snapshot!);
    r.ingredients[0].produitId = "intrus"; s.donnees.repas_planifies[0].recette_snapshot = JSON.stringify(r);
    const avant = await db.getFirstAsync("SELECT COUNT(*) AS n FROM foyers");
    await expect(restaurerCopie(db, s)).rejects.toThrow("Référence");
    expect(await db.getFirstAsync("SELECT COUNT(*) AS n FROM foyers")).toEqual(avant);
  });
  it("détecte aussi un autre repas ou une recette modifiée pendant l’aperçu", async () => {
    const p = await preparerRepas(db, foyer, entree(idRecette));
    await confirmerRepas(db, foyer, await preparerRepas(db, foyer, { dateSoir: "2026-12-22", type: "sortie" }));
    await expect(confirmerRepas(db, foyer, p)).rejects.toThrow("changé");
    const nouveau = await preparerRepas(db, foyer, entree(idRecette));
    await sauverRecette(db, foyer, { ...recette, titre: "Autre version" }, { id: idRecette, revision: 0 });
    await expect(confirmerRepas(db, foyer, nouveau)).rejects.toThrow("changé");
  });
  it("rejette un déplacement vers un soir occupé et une annulation périmée", async () => {
    const id = await confirmerRepas(db, foyer, await preparerRepas(db, foyer, entree(idRecette)));
    await confirmerRepas(db, foyer, await preparerRepas(db, foyer, { dateSoir: "2026-12-22", type: "sortie" }));
    await expect(preparerRepas(db, foyer, { ...entree(idRecette), dateSoir: "2026-12-22", id, revision: 0 })).rejects.toThrow("soir");
    await confirmerRepas(db, foyer, await preparerRepas(db, foyer, { ...entree(idRecette), portions: 3, id, revision: 0 }));
    await expect(annulerRepas(db, foyer, id, 0)).rejects.toThrow("changé");
    expect((await listerRepas(db, foyer))[0].statut).toBe("prevu");
  });
  it("garde des semaines de sept jours aux changements d’année et d’heure", () => {
    expect(semaineDu("2026-03-29")).toEqual(["2026-03-23", "2026-03-24", "2026-03-25", "2026-03-26", "2026-03-27", "2026-03-28", "2026-03-29"]);
    expect(semaineDu("2026-12-31")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
  });
  it("migre le schéma 7 sans perdre une recette ni une ligne de courses", async () => {
    const ancien = createNodeDb(); await runMigrations(ancien, MIGRATIONS.filter((m) => m.version <= 7));
    const f = await foyerActif(ancien); await sauverRecette(ancien, f, recette);
    await ancien.runAsync("INSERT INTO liste_courses (id, foyer_id, libelle_libre, raison) VALUES ('achat', ?, 'Savon', 'manuel')", [f]);
    await runMigrations(ancien);
    expect(await ancien.getFirstAsync("SELECT COUNT(*) AS n FROM recettes")).toEqual({ n: 1 });
    expect(await ancien.getFirstAsync("SELECT COUNT(*) AS n FROM contributions_courses")).toEqual({ n: 1 });
    ancien.raw.close();
  });
});
