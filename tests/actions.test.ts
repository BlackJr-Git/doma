import { beforeEach, describe, expect, it } from "vitest";

import { runMigrations } from "../src/db/migrate";
import { ajouterListeFond, listerListeOuverte } from "../src/db/repositories/courses";
import { ensureFoyer } from "../src/db/repositories/foyer";
import { listProduits, upsertProduit } from "../src/db/repositories/produits";
import { entrerLot, listerStockActif } from "../src/db/repositories/stock";
import { appliquerActionsIA } from "../src/features/ai/actions";
import type { ActionIA } from "../src/features/ai/client";
import { createNodeDb, type NodeDb } from "./helpers/nodeDb";

const action = (outil: ActionIA["outil"], params: Record<string, unknown> = {}): ActionIA => ({ outil, params }) as ActionIA;
const JOUR = 24 * 3600 * 1000;

describe("actions du moteur IA sur la base réelle", () => {
  let db: NodeDb;
  let foyerId: string;

  beforeEach(async () => {
    db = createNodeDb();
    await runMigrations(db);
    foyerId = await ensureFoyer(db);
  });

  it("ajouter_stock crée produit, lot, mouvement d'entrée et source « dictee »", async () => {
    const faits = await appliquerActionsIA(
      db,
      foyerId,
      [action("ajouter_stock", { produit: "Tomates", zone: "frigo", quantite: 6, unite: "pièce" })],
      { source: "dictee" },
    );

    expect(faits).toEqual(["Tomates ajouté au frigo"]);
    const stock = await listerStockActif(db, foyerId);
    expect(stock).toHaveLength(1);
    expect(stock[0]).toMatchObject({ nom: "Tomates", zone: "frigo", quantite: 6, unite: "pièce", source: "dictee", niveau: "ok" });

    const mouvements = await db.getAllAsync<{ type: string; source: string; zone_vers: string }>(
      "SELECT type, source, zone_vers FROM mouvements_stock WHERE produit_id = ?",
      [stock[0].produit_id],
    );
    expect(mouvements).toEqual([{ type: "entree", source: "dictee", zone_vers: "frigo" }]);
  });

  it("ajouter_stock réutilise le produit connu (nom normalisé) et transmet portions et durée de vie", async () => {
    const poulet = await upsertProduit(db, foyerId, {
      nom: "Poulet fermier",
      zoneConseillee: "congelateur",
      dureeFrigoJ: 2,
      dureeCongelateurJ: 270,
    });
    const maintenant = new Date("2026-12-10T10:00:00Z");
    const faits = await appliquerActionsIA(db, foyerId, [
      action("ajouter_stock", { produit: "poulet fermier", zone: "congelateur", quantite: 1, unite: "kg", portions: 4 }),
    ]);

    expect(faits).toEqual(["poulet fermier ajouté au congélateur"]);
    const produits = await listProduits(db, foyerId);
    expect(produits).toHaveLength(1);
    expect(produits[0].id).toBe(poulet);

    const stock = await listerStockActif(db, foyerId);
    expect(stock).toHaveLength(1);
    expect(stock[0]).toMatchObject({ produit_id: poulet, zone: "congelateur", quantite: 1, unite: "kg", portions: 4, source: "assistant" });
    expect(stock[0].date_peremption_estimee).not.toBeNull();
    expect(maintenant).toBeInstanceOf(Date);
  });

  it("changer_niveau met à jour le lot, trace un mouvement et déclenche la liste automatique", async () => {
    const lait = await upsertProduit(db, foyerId, { nom: "Lait", zoneConseillee: "frigo", dureeFrigoJ: 5 });
    const lot = await entrerLot(db, { foyerId, produitId: lait, zone: "frigo", quantite: 1, unite: "L" });
    await ajouterListeFond(db, foyerId, lait, "epuise");

    const faits = await appliquerActionsIA(db, foyerId, [action("changer_niveau", { produit: "Lait", niveau: "epuise" })]);

    expect(faits).toEqual(["Lait → « Plus rien »"]);
    const item = await db.getFirstAsync<{ niveau: string }>("SELECT niveau FROM stock_items WHERE id = ?", [lot]);
    expect(item?.niveau).toBe("epuise");

    const mouvement = await db.getFirstAsync<{ type: string; niveau_vers: string; zone_depuis: string }>(
      "SELECT type, niveau_vers, zone_depuis FROM mouvements_stock WHERE stock_item_id = ? AND type = 'niveau'",
      [lot],
    );
    expect(mouvement).toEqual({ type: "niveau", niveau_vers: "epuise", zone_depuis: "frigo" });

    const liste = await listerListeOuverte(db, foyerId);
    expect(liste).toHaveLength(1);
    expect(liste[0]).toMatchObject({ produit_id: lait, libelle: "Lait", raison: "epuise" });

    // Une deuxième action sur le même produit ne crée pas de doublon dans la liste.
    await appliquerActionsIA(db, foyerId, [action("changer_niveau", { produit: "Lait", niveau: "bas" })]);
    expect(await listerListeOuverte(db, foyerId)).toHaveLength(1);
  });

  it("retirer_stock enregistre consommé ou jeté et alimente la mesure du gaspillage", async () => {
    const yaourt = await upsertProduit(db, foyerId, { nom: "Yaourt", zoneConseillee: "frigo", dureeFrigoJ: 10 });
    const salade = await upsertProduit(db, foyerId, { nom: "Salade", zoneConseillee: "frigo", dureeFrigoJ: 3 });
    const lotYaourt = await entrerLot(db, { foyerId, produitId: yaourt, zone: "frigo" });
    const lotSalade = await entrerLot(db, { foyerId, produitId: salade, zone: "frigo" });

    const faits = await appliquerActionsIA(db, foyerId, [
      action("retirer_stock", { produit: "Yaourt", raison: "consomme" }),
      action("retirer_stock", { produit: "Salade", raison: "jete" }),
    ]);

    expect(faits).toEqual(["Yaourt consommé", "Salade jeté"]);
    const statuts = await db.getAllAsync<{ produit_id: string; statut: string }>(
      "SELECT produit_id, statut FROM stock_items WHERE id IN (?, ?) ORDER BY statut",
      [lotYaourt, lotSalade],
    );
    expect(statuts.map((s) => s.statut)).toEqual(["consomme", "jete"]);
    expect(await listerStockActif(db, foyerId)).toHaveLength(0);

    const jete = await db.getFirstAsync<{ n: number }>(
      "SELECT COUNT(*) AS n FROM mouvements_stock WHERE type = 'jete' AND produit_id = ?",
      [salade],
    );
    const consomme = await db.getFirstAsync<{ n: number }>(
      "SELECT COUNT(*) AS n FROM mouvements_stock WHERE type = 'consomme' AND produit_id = ?",
      [yaourt],
    );
    expect(jete?.n).toBe(1);
    expect(consomme?.n).toBe(1);
  });

  it("retirer_stock sur un produit de fond bas le remet dans la liste automatique", async () => {
    const pain = await upsertProduit(db, foyerId, { nom: "Pain", zoneConseillee: "placard", dureePlacardJ: 3 });
    await entrerLot(db, { foyerId, produitId: pain, zone: "placard" });
    await ajouterListeFond(db, foyerId, pain, "bas");

    await appliquerActionsIA(db, foyerId, [action("retirer_stock", { produit: "Pain", raison: "consomme" })]);

    const liste = await listerListeOuverte(db, foyerId);
    expect(liste).toHaveLength(1);
    expect(liste[0]).toMatchObject({ produit_id: pain, raison: "fond" });
  });

  it("transferer déplace le lot, renseigne date_congelation et recalcule la péremption", async () => {
    const poulet = await upsertProduit(db, foyerId, {
      nom: "Poulet fermier",
      zoneConseillee: "frigo",
      dureeFrigoJ: 2,
      dureeCongelateurJ: 270,
    });
    const lot = await entrerLot(db, { foyerId, produitId: poulet, zone: "frigo" });

    const faits = await appliquerActionsIA(db, foyerId, [action("transferer", { produit: "Poulet fermier", zone_vers: "congelateur" })]);

    expect(faits).toEqual(["Poulet fermier transféré vers congélateur"]);
    const item = await db.getFirstAsync<{
      zone: string;
      date_congelation: string | null;
      date_peremption_estimee: string | null;
      updated_at: string;
    }>("SELECT zone, date_congelation, date_peremption_estimee, updated_at FROM stock_items WHERE id = ?", [lot]);
    expect(item?.zone).toBe("congelateur");
    expect(item?.date_congelation).toBe(item?.updated_at);
    const jours = (new Date(item!.date_peremption_estimee!).getTime() - Date.now()) / JOUR;
    expect(jours).toBeGreaterThan(269);
    expect(jours).toBeLessThan(271);

    const mouvement = await db.getFirstAsync<{ type: string; zone_depuis: string; zone_vers: string }>(
      "SELECT type, zone_depuis, zone_vers FROM mouvements_stock WHERE stock_item_id = ? AND type = 'transfert'",
      [lot],
    );
    expect(mouvement).toEqual({ type: "transfert", zone_depuis: "frigo", zone_vers: "congelateur" });
  });

  it("ajouter_liste gère produit connu et libellé libre sans doublon ; retirer_liste retire l'article", async () => {
    const lait = await upsertProduit(db, foyerId, { nom: "Lait", zoneConseillee: "frigo", dureeFrigoJ: 5 });

    await appliquerActionsIA(db, foyerId, [
      action("ajouter_liste", { produit: "Lait", quantite: 2, unite: "L", magasin: "supermarche" }),
      action("ajouter_liste", { produit: "Lait" }),
      action("ajouter_liste", { produit_ou_libelle: "Sopalin", magasin: "marche" }),
    ]);

    const liste = await listerListeOuverte(db, foyerId);
    expect(liste).toHaveLength(2);
    const ligneLait = liste.find((l) => l.produit_id === lait);
    expect(ligneLait).toMatchObject({ libelle: "Lait", quantite: 2, unite: "L", magasin: "supermarche", raison: "assistant", libelle_libre: null });
    const ligneLibre = liste.find((l) => l.produit_id === null);
    expect(ligneLibre).toMatchObject({ libelle: "Sopalin", libelle_libre: "Sopalin", magasin: "marche" });

    const faits = await appliquerActionsIA(db, foyerId, [action("retirer_liste", { produit_ou_libelle: "sopalin" })]);
    expect(faits).toEqual(["Sopalin retiré de la liste"]);
    const restantes = await listerListeOuverte(db, foyerId);
    expect(restantes.map((l) => l.libelle)).toEqual(["Lait"]);
    const supprime = await db.getFirstAsync<{ deleted_at: string | null }>(
      "SELECT deleted_at FROM liste_courses WHERE id = ?",
      [ligneLibre!.id],
    );
    expect(supprime?.deleted_at).not.toBeNull();
  });

  it("refuse une cible ambiguë au lieu de prendre le premier lot", async () => {
    const produitId = await upsertProduit(db, foyerId, { nom: "Lait" });
    await entrerLot(db, { foyerId, produitId, zone: "frigo" });
    const cible = await entrerLot(db, { foyerId, produitId, zone: "placard" });
    await expect(appliquerActionsIA(db, foyerId, [action("changer_niveau", { produit: "Lait", niveau: "bas" })])).rejects.toThrow("Plusieurs lots");
    await appliquerActionsIA(db, foyerId, [action("changer_niveau", { produit: "Lait", stock_item_id: cible, niveau: "bas" })]);
    expect((await listerStockActif(db, foyerId)).filter((s) => s.niveau === "bas")).toHaveLength(1);
  });

  it("les consultations ne modifient rien et les actions sans cible sont ignorées", async () => {
    const lait = await upsertProduit(db, foyerId, { nom: "Lait", zoneConseillee: "frigo", dureeFrigoJ: 5 });
    await entrerLot(db, { foyerId, produitId: lait, zone: "frigo" });
    const avant = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM mouvements_stock");

    const faits = await appliquerActionsIA(db, foyerId, [
      action("consulter_stock", { zone: "congelateur" }),
      action("conseil_conservation", { produit: "Lait" }),
    ]);
    expect(faits).toEqual([]);
    await expect(appliquerActionsIA(db, foyerId, [action("changer_niveau", { produit: "Inconnu", niveau: "bas" })])).rejects.toThrow("Aucun lot");
    await expect(appliquerActionsIA(db, foyerId, [action("transferer", { produit: "Lait", zone_vers: "grenier" })])).rejects.toThrow();
    const apres = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM mouvements_stock");
    expect(apres?.n).toBe(avant?.n);
  });
});
