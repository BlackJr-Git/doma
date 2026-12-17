import { beforeEach, describe, expect, it } from "vitest";

import { runMigrations } from "../src/db/migrate";
import { ajouterArticle, listerListeOuverte } from "../src/db/repositories/courses";
import { ensureFoyer } from "../src/db/repositories/foyer";
import { listProduits, upsertProduit } from "../src/db/repositories/produits";
import { listerStockActif } from "../src/db/repositories/stock";
import { validerTicket } from "../src/features/ticket/ticket";
import { createNodeDb, type NodeDb } from "./helpers/nodeDb";

const JOUR = 24 * 3600 * 1000;

describe("validation d'un ticket (écriture réelle)", () => {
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
      dureeCongelateurJ: 30,
    });
  });

  it("crée produit + lot + mouvement par ligne et solde l'article déjà sur la liste", async () => {
    const article = await ajouterArticle(db, { foyerId, produitId: lait, raison: "fond" });

    const nb = await validerTicket(db, foyerId, [
      { id: "1", nom: "lait", quantite: 2, unite: "L", zoneSuggeree: "frigo" },
      { id: "2", nom: "Escalopes de dinde", quantite: 0.5, unite: "kg", zoneSuggeree: "congelateur", portions: 2, produit: { dureeCongelateurJ: 180 } },
    ]);

    expect(nb).toBe(2);
    // Le produit existant est réutilisé (nom normalisé), pas dupliqué.
    const produits = await listProduits(db, foyerId);
    expect(produits).toHaveLength(2);

    const stock = await listerStockActif(db, foyerId);
    expect(stock).toHaveLength(2);
    const lotLait = stock.find((l) => l.nom === "Lait");
    const lotDinde = stock.find((l) => l.nom === "Escalopes de dinde");

    expect(lotLait).toMatchObject({ produit_id: lait, zone: "frigo", quantite: 2, unite: "L", source: "ticket", niveau: "ok" });
    const joursLait = (new Date(lotLait!.date_peremption_estimee!).getTime() - Date.now()) / JOUR;
    expect(joursLait).toBeGreaterThan(4);
    expect(joursLait).toBeLessThan(6);

    expect(lotDinde).toMatchObject({ zone: "congelateur", quantite: 0.5, unite: "kg", portions: 2, source: "ticket" });
    const joursDinde = (new Date(lotDinde!.date_peremption_estimee!).getTime() - Date.now()) / JOUR;
    expect(joursDinde).toBeGreaterThan(179);
    expect(joursDinde).toBeLessThan(181);

    const mouvements = await db.getAllAsync<{ type: string; source: string }>(
      "SELECT type, source FROM mouvements_stock WHERE foyer_id = ?",
      [foyerId],
    );
    expect(mouvements).toHaveLength(2);
    expect(mouvements.every((m) => m.type === "entree" && m.source === "ticket")).toBe(true);

    // L'article du ticket était sur la liste ouverte : il est coché et marqué ajouté au stock.
    const liste = await listerListeOuverte(db, foyerId);
    expect(liste).toHaveLength(0);
    const articleMisAJour = await db.getFirstAsync<{ coche: number; ajoute_au_stock: number; date_coche: string | null }>(
      "SELECT coche, ajoute_au_stock, date_coche FROM liste_courses WHERE id = ?",
      [article],
    );
    expect(articleMisAJour).toMatchObject({ coche: 1, ajoute_au_stock: 1 });
    expect(articleMisAJour?.date_coche).not.toBeNull();
  });

  it("sans article en liste, une ligne produit un seul lot par validation", async () => {
    await validerTicket(db, foyerId, [{ id: "1", nom: "Poulet fermier", quantite: 1, unite: "kg", zoneSuggeree: "congelateur" }]);

    const stock = await listerStockActif(db, foyerId);
    expect(stock).toHaveLength(1);
    expect(stock[0].nom).toBe("Poulet fermier");
    const produit = (await listProduits(db, foyerId)).find((p) => p.nom === "Poulet fermier");
    expect(produit?.duree_vie_congelateur_j).toBeNull();
    expect(produit?.zone_conseillee).toBe("congelateur");
  });
});
