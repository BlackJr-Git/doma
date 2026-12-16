import { beforeEach, describe, expect, it } from "vitest";

import { runMigrations } from "../src/db/migrate";
import {
  ajouterArticle,
  ajouterListeFond,
  autoCompleterListe,
  changerDeclencheurFond,
  cocherArticle,
  decocherArticle,
  listerCochesRecents,
  listerListeFond,
  listerListeOuverte,
  retirerListeFond,
} from "../src/db/repositories/courses";
import { ensureFoyer } from "../src/db/repositories/foyer";
import { enregistrerCorrectionsIA, journaliserReponseIA, listerJournalIA } from "../src/db/repositories/journal";
import { listProduits, upsertProduit } from "../src/db/repositories/produits";
import { listerGaspillage, listerStockActif, retirer, fusionnerLot } from "../src/db/repositories/stock";
import { trouverFusionTicket, validerTicket } from "../src/features/ticket/ticket";
import { createNodeDb, type NodeDb } from "./helpers/nodeDb";

describe("interactions ajoutées : liste, fond, fusion, journal, gaspillage", () => {
  let db: NodeDb;
  let foyerId: string;
  let lait: string;

  beforeEach(async () => {
    db = createNodeDb();
    await runMigrations(db);
    foyerId = await ensureFoyer(db);
    lait = await upsertProduit(db, foyerId, { nom: "Lait", zoneConseillee: "frigo", dureeFrigoJ: 5 });
  });

  it("cocher un article libre avec une zone crée le produit, le lot et rattache l'article", async () => {
    const article = await ajouterArticle(db, { foyerId, libelleLibre: "Baguette", magasin: "supermarche" });

    await cocherArticle(db, article, new Date(), { zoneLibre: "placard" });

    const produits = await listProduits(db, foyerId);
    const pain = produits.find((p) => p.nom === "Baguette");
    expect(pain).toBeDefined();
    expect(pain?.zone_conseillee).toBe("placard");

    const stock = await listerStockActif(db, foyerId);
    expect(stock).toHaveLength(1);
    expect(stock[0]).toMatchObject({ nom: "Baguette", zone: "placard", source: "liste", niveau: "ok" });

    const ligne = await db.getFirstAsync<{ produit_id: string | null; coche: number; ajoute_au_stock: number }>(
      "SELECT produit_id, coche, ajoute_au_stock FROM liste_courses WHERE id = ?",
      [article],
    );
    expect(ligne).toMatchObject({ produit_id: pain?.id, coche: 1, ajoute_au_stock: 1 });

    // Décocher annule le lot intact et remet l'article sur la liste.
    expect(await decocherArticle(db, article)).toBe("lot_annule");
    expect(await listerStockActif(db, foyerId)).toHaveLength(0);
    expect(await listerListeOuverte(db, foyerId)).toHaveLength(1);
  });

  it("sans zone, un article libre reste coché sans entrer au stock ; décocher conserve un lot modifié", async () => {
    const libre = await ajouterArticle(db, { foyerId, libelleLibre: "Sopalin" });
    await cocherArticle(db, libre);
    expect(await listerStockActif(db, foyerId)).toHaveLength(0);
    const ligneLibre = await db.getFirstAsync<{ ajoute_au_stock: number }>(
      "SELECT ajoute_au_stock FROM liste_courses WHERE id = ?",
      [libre],
    );
    expect(ligneLibre?.ajoute_au_stock).toBe(0);

    const article = await ajouterArticle(db, { foyerId, produitId: lait, raison: "fond" });
    await cocherArticle(db, article);
    const lot = (await listerStockActif(db, foyerId))[0];
    // Le lot est modifié après le cochage (fusion d'un achat) : décocher ne l'annule plus.
    await fusionnerLot(db, lot.id, { quantite: 1, unite: "L" }, new Date(Date.now() + 60000));
    expect(await decocherArticle(db, article)).toBe("lot_conserve");
    expect(await listerStockActif(db, foyerId)).toHaveLength(1);
  });

  it("listerCochesRecents ne montre que les cochages des dernières heures", async () => {
    const article = await ajouterArticle(db, { foyerId, produitId: lait, raison: "manuel" });
    const maintenant = new Date();
    await cocherArticle(db, article, maintenant);

    expect((await listerCochesRecents(db, foyerId, 12, maintenant)).map((l) => l.libelle)).toEqual(["Lait"]);
    // 13 h plus tard, le cochage n'est plus proposé à l'annulation.
    const plusTard = new Date(maintenant.getTime() + 13 * 3600 * 1000);
    expect(await listerCochesRecents(db, foyerId, 12, plusTard)).toHaveLength(0);
  });

  it("gérer la liste de fond : ajout, bascule de déclencheur, retrait", async () => {
    const fondId = await ajouterListeFond(db, foyerId, lait, "epuise");

    await changerDeclencheurFond(db, fondId, "bas");
    expect((await listerListeFond(db, foyerId))[0].declencheur).toBe("bas");

    // Produit de fond sans stock (épuisé) → entre dans la liste automatique.
    expect(await autoCompleterListe(db, foyerId)).toHaveLength(1);

    await retirerListeFond(db, fondId);
    expect(await listerListeFond(db, foyerId)).toHaveLength(0);
    const fond = await db.getFirstAsync<{ actif: number; deleted_at: string | null }>(
      "SELECT actif, deleted_at FROM liste_fond WHERE id = ?",
      [fondId],
    );
    expect(fond?.actif).toBe(0);
    expect(fond?.deleted_at).not.toBeNull();
  });

  it("trouverFusionTicket propose la fusion avec un cochage récent puis l'oublie après 6 h", async () => {
    expect(await trouverFusionTicket(db, foyerId, "Lait")).toBeNull();

    const article = await ajouterArticle(db, { foyerId, produitId: lait, quantite: 2, unite: "L", raison: "fond" });
    const maintenant = new Date();
    await cocherArticle(db, article, maintenant);

    const fusion = await trouverFusionTicket(db, foyerId, "lait", 6, maintenant);
    expect(fusion).not.toBeNull();
    expect(fusion?.libelle).toBe("Lait");
    expect(fusion?.heures).toBeLessThan(0.01);

    const plusTard = new Date(maintenant.getTime() + 7 * 3600 * 1000);
    expect(await trouverFusionTicket(db, foyerId, "Lait", 6, plusTard)).toBeNull();
  });

  it("valider un ticket avec fusion additionne la quantité au lot existant au lieu de créer un second lot", async () => {
    const article = await ajouterArticle(db, { foyerId, produitId: lait, quantite: 2, unite: "L", raison: "fond" });
    await cocherArticle(db, article);
    const lot = (await listerStockActif(db, foyerId))[0];
    const fusion = await trouverFusionTicket(db, foyerId, "Lait");
    expect(fusion?.lotId).toBe(lot.id);

    await validerTicket(db, foyerId, [
      { id: "1", nom: "Lait", quantite: 1, unite: "L", zoneSuggeree: "frigo", fusion },
    ]);

    const stock = await listerStockActif(db, foyerId);
    expect(stock).toHaveLength(1);
    expect(stock[0].id).toBe(lot.id);
    expect(stock[0].quantite).toBe(3);

    const entrees = await db.getAllAsync<{ source: string }>(
      "SELECT source FROM mouvements_stock WHERE produit_id = ? AND type = 'entree' ORDER BY rowid",
      [lait],
    );
    expect(entrees.map((e) => e.source)).toEqual(["liste", "ticket"]);
  });

  it("sans fusion demandée, le ticket crée bien un second lot", async () => {
    const article = await ajouterArticle(db, { foyerId, produitId: lait, quantite: 2, unite: "L", raison: "fond" });
    await cocherArticle(db, article);

    await validerTicket(db, foyerId, [
      { id: "1", nom: "Lait", quantite: 1, unite: "L", zoneSuggeree: "frigo", fusion: null },
    ]);

    expect(await listerStockActif(db, foyerId)).toHaveLength(2);
  });

  it("journalise les réponses IA et les corrections", async () => {
    const id = await journaliserReponseIA(db, foyerId, "assistant", "plus de lait", {
      reponse: "C'est noté",
      actions: [{ outil: "changer_niveau", params: { produit: "Lait", niveau: "epuise" } }],
    });
    await enregistrerCorrectionsIA(db, id, { supprimees: ["Lait"], zonesChangees: [] });

    const journal = await listerJournalIA(db, foyerId);
    expect(journal).toHaveLength(1);
    expect(journal[0]).toMatchObject({ id, fonction: "assistant", entree: "plus de lait" });
    expect(JSON.parse(journal[0].reponse_json).reponse).toBe("C'est noté");
    expect(JSON.parse(journal[0].corrections!)).toEqual({ supprimees: ["Lait"], zonesChangees: [] });
  });

  it("le gaspillage liste les produits jetés sur 30 jours seulement", async () => {
    const { entrerLot } = await import("../src/db/repositories/stock");
    const lot = await entrerLot(db, { foyerId, produitId: lait, zone: "frigo" });
    await retirer(db, lot, "jete");

    const jetes = await listerGaspillage(db, foyerId);
    expect(jetes).toHaveLength(1);
    expect(jetes[0]).toMatchObject({ nom: "Lait", zone: "frigo" });

    const dans31Jours = new Date(Date.now() + 31 * 24 * 3600 * 1000);
    expect(await listerGaspillage(db, foyerId, 30, dans31Jours)).toHaveLength(0);
  });
});
