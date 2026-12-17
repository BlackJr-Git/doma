import { beforeEach, describe, expect, it } from "vitest";
import { createNodeDb, type NodeDb } from "./helpers/nodeDb";
import { runMigrations } from "../src/db/migrate";
import { ensureFoyer } from "../src/db/repositories/foyer";
import { ajouterListeFond, listerListeOuverte, modifierArticleCourses } from "../src/db/repositories/courses";
import { upsertProduit } from "../src/db/repositories/produits";
import { entrerLot, getStockItem, changerNiveau, listerGaspillage } from "../src/db/repositories/stock";
import { actionAnnulable, annulerAction } from "../src/db/repositories/annulations";

describe("Annulations contrôlées", () => {
  let db: NodeDb; let foyer: string; let lot: string;
  beforeEach(async () => {
    db = createNodeDb(); await runMigrations(db); foyer = await ensureFoyer(db);
    const produitId = await upsertProduit(db, foyer, { nom: "Lait" });
    lot = await entrerLot(db, { foyerId: foyer, produitId, zone: "frigo" });
  });
  it("restaure le niveau une seule fois et conserve une révision croissante", async () => {
    const trace = await actionAnnulable(db, foyer, lot, { type: "niveau", niveau: "bas" });
    await annulerAction(db, foyer, trace.id);
    expect(await getStockItem(db, lot)).toMatchObject({ niveau: "ok", revision: 2 });
    await expect(annulerAction(db, foyer, trace.id)).rejects.toThrow("plus être annulée");
  });
  it("préserve les changements ultérieurs", async () => {
    const trace = await actionAnnulable(db, foyer, lot, { type: "niveau", niveau: "bas" });
    await changerNiveau(db, lot, "epuise");
    await expect(annulerAction(db, foyer, trace.id)).rejects.toThrow("modifié");
    expect((await getStockItem(db, lot))?.niveau).toBe("epuise");
  });
  it("retire du gaspillage un retrait annulé mais en garde la trace", async () => {
    const trace = await actionAnnulable(db, foyer, lot, { type: "jete" });
    expect(await listerGaspillage(db, foyer)).toHaveLength(1);
    await annulerAction(db, foyer, trace.id);
    expect(await listerGaspillage(db, foyer)).toHaveLength(0);
    expect(await db.getFirstAsync("SELECT COUNT(*) AS n FROM mouvements_stock WHERE annule_le IS NOT NULL")).toEqual({ n: 1 });
  });
  it("annule aussi l’ajout automatique aux courses", async () => {
    const produit = (await getStockItem(db, lot))!.produit_id;
    await ajouterListeFond(db, foyer, produit);
    const trace = await actionAnnulable(db, foyer, lot, { type: "niveau", niveau: "epuise" });
    expect(await listerListeOuverte(db, foyer)).toHaveLength(1);
    await annulerAction(db, foyer, trace.id);
    expect(await listerListeOuverte(db, foyer)).toHaveLength(0);
  });
  it("refuse toute l’annulation si les courses dérivées ont changé", async () => {
    await ajouterListeFond(db, foyer, (await getStockItem(db, lot))!.produit_id);
    const trace = await actionAnnulable(db, foyer, lot, { type: "niveau", niveau: "epuise" });
    const article = (await listerListeOuverte(db, foyer))[0];
    await modifierArticleCourses(db, foyer, article.id, { quantite: 2, unite: "L", magasin: "supermarche" });
    await expect(annulerAction(db, foyer, trace.id)).rejects.toThrow("courses ont changé");
    expect((await getStockItem(db, lot))?.niveau).toBe("epuise");
    expect((await listerListeOuverte(db, foyer))[0].quantite).toBe(2);
  });
  it("refuse les demandes expirées ou d’un autre foyer", async () => {
    const debut = new Date("2026-12-01T10:00:00Z");
    const trace = await actionAnnulable(db, foyer, lot, { type: "niveau", niveau: "bas" }, debut);
    await expect(annulerAction(db, foyer, trace.id, new Date(debut.getTime() + 8001))).rejects.toThrow();
    await expect(annulerAction(db, "autre", trace.id, debut)).rejects.toThrow();
  });
});
