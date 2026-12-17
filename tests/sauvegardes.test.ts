import { beforeEach, describe, expect, it } from "vitest";
import { createNodeDb, type NodeDb } from "./helpers/nodeDb";
import { runMigrations } from "../src/db/migrate";
import { foyerActif, activerArchive } from "../src/db/repositories/archives";
import { exporterFoyer, lireSauvegarde, restaurerCopie } from "../src/db/repositories/sauvegardes";
import { ajouterArticle, cocherArticle, decocherArticle } from "../src/db/repositories/courses";
import { changerException } from "../src/db/repositories/rappels";
import { entrerLot } from "../src/db/repositories/stock";
import { upsertProduit } from "../src/db/repositories/produits";

describe("Sauvegardes locales", () => {
  let db: NodeDb; let foyerId: string;
  beforeEach(async () => { db = createNodeDb(); await runMigrations(db); foyerId = await foyerActif(db); });
  it("restaure une copie indépendante sans activer ni écraser le foyer", async () => {
    const produitId = await upsertProduit(db, foyerId, { nom: "Café" });
    await entrerLot(db, { foyerId, produitId, zone: "placard" });
    const s = await exporterFoyer(db, foyerId);
    const copie = await restaurerCopie(db, lireSauvegarde(JSON.stringify(s)));
    expect(copie).not.toBe(foyerId);
    expect(await foyerActif(db)).toBe(foyerId);
    expect((await exporterFoyer(db, foyerId)).donnees.stock_items).toHaveLength(1);
    const restaure = await exporterFoyer(db, copie);
    expect(restaure.donnees.produits[0].id).not.toBe(produitId);
    expect(restaure.donnees.stock_items[0].produit_id).toBe(restaure.donnees.produits[0].id);
    await activerArchive(db, copie);
    expect(await foyerActif(db)).toBe(copie);
  });
  it("refuse un fichier futur, tronqué ou contenant une référence étrangère", async () => {
    const produitId = await upsertProduit(db, foyerId, { nom: "Lait" });
    await entrerLot(db, { foyerId, produitId, zone: "frigo" });
    const s = await exporterFoyer(db, foyerId);
    expect(() => lireSauvegarde('{"format":')).toThrow("JSON");
    await expect(restaurerCopie(db, { ...s, version: 99 })).rejects.toThrow("incompatible");
    s.donnees.stock_items[0].produit_id = "absent";
    await expect(restaurerCopie(db, s)).rejects.toThrow("Référence");
    expect(await db.getFirstAsync("SELECT COUNT(*) AS n FROM foyers")).toEqual({ n: 1 });
  });
  it("remappe les achats cochés et les exceptions de rappels", async () => {
    const produitId = await upsertProduit(db, foyerId, { nom: "Lait" });
    const achat = await ajouterArticle(db, { foyerId, produitId, raison: "manuel" });
    await cocherArticle(db, achat);
    const lot = await db.getFirstAsync<{ id: string }>("SELECT id FROM stock_items WHERE liste_course_id = ?", [achat]);
    await changerException(db, foyerId, { lotId: lot!.id, type: "peremption", ignore: true, reporteAu: null });
    const copie = await restaurerCopie(db, await exporterFoyer(db, foyerId));
    const restaure = await exporterFoyer(db, copie);
    expect(restaure.exceptions[0].lotId).toBe(restaure.donnees.stock_items[0].id);
    await decocherArticle(db, restaure.donnees.liste_courses[0].id);
    expect(await db.getFirstAsync("SELECT COUNT(*) AS n FROM stock_items WHERE foyer_id = ? AND deleted_at IS NULL", [copie])).toEqual({ n: 0 });
    expect(await db.getFirstAsync("SELECT COUNT(*) AS n FROM stock_items WHERE foyer_id = ? AND deleted_at IS NULL", [foyerId])).toEqual({ n: 1 });
  });
  it("annule toute la copie si une écriture échoue", async () => {
    const produitId = await upsertProduit(db, foyerId, { nom: "Riz" });
    await entrerLot(db, { foyerId, produitId, zone: "placard" });
    const s = await exporterFoyer(db, foyerId);
    await db.execAsync("CREATE TRIGGER refuser_copie BEFORE INSERT ON stock_items BEGIN SELECT RAISE(ABORT, 'disque indisponible'); END");
    await expect(restaurerCopie(db, s)).rejects.toThrow("disque");
    expect(await db.getFirstAsync("SELECT COUNT(*) AS n FROM foyers")).toEqual({ n: 1 });
    expect(await db.getFirstAsync("SELECT COUNT(*) AS n FROM produits")).toEqual({ n: 1 });
  });
  it("n’exporte ni sessions ni journal brut ni commandes différées", async () => {
    await db.runAsync("INSERT INTO parametres (foyer_id, cle, valeur) VALUES (?, 'session', 'prive')", [foyerId]);
    const texte = JSON.stringify(await exporterFoyer(db, foyerId));
    expect(texte).not.toContain("prive"); expect(texte).not.toContain("journal_ia");
  });
});
