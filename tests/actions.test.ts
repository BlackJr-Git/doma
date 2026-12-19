import { beforeEach, describe, expect, it } from "vitest";

import { runMigrations } from "../src/db/migrate";
import { ajouterListeFond, listerListeOuverte } from "../src/db/repositories/courses";
import { ensureFoyer } from "../src/db/repositories/foyer";
import { listProduits, upsertProduit } from "../src/db/repositories/produits";
import { entrerLot, listerStockActif } from "../src/db/repositories/stock";
import { creerTache, listerHistorique, listerTaches } from "../src/db/repositories/menage";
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

  it("ajouter_tache crée la tâche, reprend les réglages des tâches courantes et évite les doublons", async () => {
    const faits = await appliquerActionsIA(db, foyerId, [
      action("ajouter_tache", { nom: "Laver les vitres", piece: "Salon", frequence_jours: 15, duree_min: 20 }),
      action("ajouter_tache", { nom: "Sortir les poubelles" }),
    ]);
    expect(faits).toEqual([
      "Tâche « Laver les vitres » ajoutée au ménage (Salon, tous les 15 j)",
      "Tâche « Sortir les poubelles » ajoutée au ménage (Cuisine, tous les 2 j)",
    ]);
    const taches = await listerTaches(db, foyerId);
    expect(taches).toHaveLength(2);
    expect(taches.find((t) => t.nom === "Laver les vitres")).toMatchObject({ piece: "Salon", frequence_jours: 15, duree_min: 20, essentielle: 0 });
    expect(taches.find((t) => t.nom === "Sortir les poubelles")).toMatchObject({ piece: "Cuisine", frequence_jours: 2, duree_min: 5, essentielle: 1 });

    const doublon = await appliquerActionsIA(db, foyerId, [action("ajouter_tache", { nom: "laver les vitres", piece: "salon" })]);
    expect(doublon).toEqual(["« Laver les vitres » (Salon) est déjà dans le ménage"]);
    expect(await listerTaches(db, foyerId)).toHaveLength(2);
  });

  it("marquer_tache_faite trace l'historique, signale les ambiguïtés et refuse une tâche inconnue", async () => {
    await creerTache(db, foyerId, { nom: "Nettoyer la salle de bain", piece: "Salle de bain", frequenceJours: 7, dureeMin: 20, essentielle: true, produitId: null });
    const faits = await appliquerActionsIA(db, foyerId, [action("marquer_tache_faite", { tache: "salle de bain" })]);
    expect(faits).toEqual(["« Nettoyer la salle de bain » (Salle de bain) marquée faite"]);
    const tache = (await listerTaches(db, foyerId))[0];
    expect(tache.dernier_fait_le).not.toBeNull();
    expect(await listerHistorique(db, foyerId, tache.id)).toHaveLength(1);

    await creerTache(db, foyerId, { nom: "Ranger la cuisine", piece: "Cuisine", frequenceJours: 1, dureeMin: 10, essentielle: true, produitId: null });
    await creerTache(db, foyerId, { nom: "Ranger le salon", piece: "Salon", frequenceJours: 7, dureeMin: 10, essentielle: false, produitId: null });
    await expect(appliquerActionsIA(db, foyerId, [action("marquer_tache_faite", { tache: "Ranger" })])).rejects.toThrow("Plusieurs tâches");
    const avecPiece = await appliquerActionsIA(db, foyerId, [action("marquer_tache_faite", { tache: "Ranger", piece: "Salon" })]);
    expect(avecPiece).toEqual(["« Ranger le salon » (Salon) marquée faite"]);
    expect((await listerTaches(db, foyerId)).find((t) => t.nom === "Ranger la cuisine")?.dernier_fait_le).toBeNull();
    await expect(appliquerActionsIA(db, foyerId, [action("marquer_tache_faite", { tache: "Nettoyer le four" })])).rejects.toThrow("Aucune tâche");
  });

  it("reporter_tache repousse la tâche des jours demandés", async () => {
    await creerTache(db, foyerId, { nom: "Sortir les poubelles", piece: "Cuisine", frequenceJours: 2, dureeMin: 5, essentielle: true, produitId: null });
    const faits = await appliquerActionsIA(db, foyerId, [action("reporter_tache", { tache: "poubelles", jours: 2 })]);
    expect(faits).toEqual(["« Sortir les poubelles » (Cuisine) reportée de 2 jours"]);
    const tache = (await listerTaches(db, foyerId))[0];
    expect(tache.reportee_jusqua).not.toBeNull();
    expect(Date.parse(tache.reportee_jusqua!)).toBeGreaterThan(Date.now());
  });

  it("proposer_seance_menage propose des tâches réelles sans rien modifier", async () => {
    await creerTache(db, foyerId, { nom: "Ranger et essuyer la cuisine", piece: "Cuisine", frequenceJours: 1, dureeMin: 10, essentielle: true, produitId: null });
    await creerTache(db, foyerId, { nom: "Changer les draps", piece: "Chambre", frequenceJours: 14, dureeMin: 15, essentielle: false, produitId: null });
    const faits = await appliquerActionsIA(db, foyerId, [action("proposer_seance_menage", { mode: "normal" })]);
    expect(faits).toHaveLength(1);
    expect(faits[0]).toContain("min) : ");
    expect(faits[0]).toContain("Cuisine");
    const taches = await listerTaches(db, foyerId);
    expect(taches.every((t) => t.dernier_fait_le === null && t.reportee_jusqua === null)).toBe(true);
  });
});
