import { beforeEach, describe, expect, it } from "vitest";

import { runMigrations } from "../src/db/migrate";
import { autoCompleterListe, ajouterArticle, ajouterListeFond, cocherArticle, decocherArticle, listerListeFond, listerListeOuverte, marquerAcheteApresTicket, niveauEffectif } from "../src/db/repositories/courses";
import { ensureFoyer } from "../src/db/repositories/foyer";
import { upsertProduit } from "../src/db/repositories/produits";
import { changerNiveau, entrerLot, listerBientotPerimes, listerStockActif, retirer, transferer } from "../src/db/repositories/stock";
import { createNodeDb, type NodeDb } from "./helpers/nodeDb";

describe("boucle courses / frigo", () => {
  let db: NodeDb;
  let foyerId: string;
  let lait: string;

  beforeEach(async () => {
    db = createNodeDb();
    await runMigrations(db);
    foyerId = await ensureFoyer(db);
    lait = await upsertProduit(db, foyerId, {
      nom: "Lait",
      zoneConseillee: "frigo",
      dureeFrigoJ: 5,
      dureeOuvertJ: 3,
      dureeCongelateurJ: 90,
    });
  });

  it("crée un foyer avec ses 6 rayons une seule fois", async () => {
    const rayons = await db.getAllAsync<{ nom: string }>("SELECT nom FROM rayons WHERE foyer_id = ?", [foyerId]);
    expect(rayons).toHaveLength(6);
    expect(await ensureFoyer(db)).toBe(foyerId);
  });

  it("entrer un lot calcule la péremption et trace un mouvement", async () => {
    const maintenant = new Date("2026-12-10T10:00:00Z");
    await entrerLot(db, { foyerId, produitId: lait, zone: "frigo", quantite: 1, unite: "L", source: "manuel" }, maintenant);

    const stock = await listerStockActif(db, foyerId);
    expect(stock).toHaveLength(1);
    expect(stock[0].date_peremption_estimee).toBe("2026-12-15T10:00:00Z");

    const mouvements = await db.getAllAsync<{ type: string }>("SELECT type FROM mouvements_stock WHERE produit_id = ?", [lait]);
    expect(mouvements.map((m) => m.type)).toEqual(["entree"]);
  });

  it("un produit de fond bas passe dans la liste, sans doublon", async () => {
    const lot = await entrerLot(db, { foyerId, produitId: lait, zone: "frigo" });
    await ajouterListeFond(db, foyerId, lait, "bas");
    await changerNiveau(db, lot, "bas");

    const ajoutes = await autoCompleterListe(db, foyerId);
    expect(ajoutes).toHaveLength(1);

    // relance : rien de plus, aucun doublon
    const encore = await autoCompleterListe(db, foyerId);
    expect(encore).toHaveLength(0);
    const liste = await listerListeOuverte(db, foyerId);
    expect(liste.filter((l) => l.produit_id === lait)).toHaveLength(1);
    expect(liste[0].raison).toBe("fond");
  });

  it("cocher un article au magasin le fait entrer dans le stock, décocher l'annule", async () => {
    const lot = await entrerLot(db, { foyerId, produitId: lait, zone: "frigo" });
    await ajouterListeFond(db, foyerId, lait, "epuise");
    await retirer(db, lot, "consomme"); // plus de lait
    expect(await niveauEffectif(db, lait)).toBe("epuise");

    const ajoutes = await autoCompleterListe(db, foyerId);
    expect(ajoutes).toHaveLength(1);

    await cocherArticle(db, ajoutes[0]);
    expect(await niveauEffectif(db, lait)).toBe("ok");
    const stock = await listerStockActif(db, foyerId);
    expect(stock).toHaveLength(1);
    expect(stock[0].source).toBe("liste");
    expect(stock[0].zone).toBe("frigo");

    await decocherArticle(db, ajoutes[0]);
    expect(await listerStockActif(db, foyerId)).toHaveLength(0);
  });

  it("transférer au congélateur recalcule la péremption et renseigne date_congelation", async () => {
    const lot = await entrerLot(db, { foyerId, produitId: lait, zone: "frigo" }, new Date("2026-12-10T10:00:00Z"));
    await transferer(db, lot, "congelateur", new Date("2026-12-11T10:00:00Z"));

    const item = await db.getFirstAsync<{ zone: string; date_congelation: string; date_peremption_estimee: string }>(
      "SELECT zone, date_congelation, date_peremption_estimee FROM stock_items WHERE id = ?",
      [lot],
    );
    expect(item?.zone).toBe("congelateur");
    expect(item?.date_congelation).toBe("2026-12-11T10:00:00Z");
    expect(item?.date_peremption_estimee).toBe("2027-03-11T10:00:00Z");
  });

  it("retirer en jeté alimente la mesure du gaspillage", async () => {
    const lot = await entrerLot(db, { foyerId, produitId: lait, zone: "frigo" });
    await retirer(db, lot, "jete");

    const jete = await db.getAllAsync<{ n: number }>(
      "SELECT COUNT(*) AS n FROM mouvements_stock WHERE produit_id = ? AND type = 'jete'",
      [lait],
    );
    expect(jete[0].n).toBe(1);
    expect(await listerStockActif(db, foyerId)).toHaveLength(0);
  });

  it("la liste de fond indique quels produits sont déjà sur la liste ouverte", async () => {
    await ajouterListeFond(db, foyerId, lait, "bas");
    expect((await listerListeFond(db, foyerId)).map((f) => [f.nom, f.sur_liste])).toEqual([["Lait", 0]]);

    const article = await ajouterArticle(db, { foyerId, produitId: lait, raison: "fond" });

    expect((await listerListeFond(db, foyerId))[0].sur_liste).toBe(1);

    // Un ticket a déjà rangé le produit : l'article sort de la liste sans créer de lot.
    await marquerAcheteApresTicket(db, foyerId, lait);
    expect(await listerListeOuverte(db, foyerId)).toHaveLength(0);
    expect(await db.getFirstAsync<{ ajoute_au_stock: number }>("SELECT ajoute_au_stock FROM liste_courses WHERE id = ?", [article])).toEqual({ ajoute_au_stock: 1 });
    expect(await listerStockActif(db, foyerId)).toHaveLength(0);
  });

  it("la vue v_bientot_perimes ignore le congélateur", async () => {
    const maintenant = new Date();
    const ilYA4Jours = new Date(maintenant.getTime() - 4 * 24 * 3600 * 1000);
    // Entré il y a 4 jours au frigo (durée 5 j) => périme dans 1 jour.
    const frigo = await entrerLot(db, { foyerId, produitId: lait, zone: "frigo", dateEntree: ilYA4Jours.toISOString().replace(/\.\d{3}Z$/, "Z") }, maintenant);
    const congel = await entrerLot(db, { foyerId, produitId: lait, zone: "congelateur" }, maintenant);

    const bientot = await listerBientotPerimes(db, foyerId);
    expect(bientot.map((b) => b.id)).toContain(frigo);
    expect(bientot.map((b) => b.id)).not.toContain(congel);
  });
});
