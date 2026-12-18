import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNodeDb, type NodeDb } from "./helpers/nodeDb";
import { runMigrations } from "../src/db/migrate";
import { foyerActif } from "../src/db/repositories/archives";
import { sauverRecette } from "../src/db/repositories/recettes";
import { upsertProduit } from "../src/db/repositories/produits";
import { entrerLot } from "../src/db/repositories/stock";
import { annulerRepas, confirmerRepas, preparerRepas, chargerPlanning } from "../src/db/repositories/menus";
import { confirmerCoursesMenus, lireFenetreCoursesMenus, preparerCoursesMenus, reconcilierCoursesMenus } from "../src/db/repositories/besoinsMenus";
import { ajouterArticle, cocherArticle, listerListeOuverte, modifierArticleCourses, retirerArticle } from "../src/db/repositories/courses";
import { lireOriginesCourses } from "../src/db/repositories/originesCourses";
import { validerTicket } from "../src/db/repositories/ticket";
import { exporterFoyer, restaurerCopie } from "../src/db/repositories/sauvegardes";

const semaine = { debut: "2026-12-21", fin: "2026-12-27" };
describe("Courses des menus", () => {
  let db: NodeDb; let foyer: string; let produit: string; let idRecette: string;
  beforeEach(async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));
    db = createNodeDb(); await runMigrations(db); foyer = await foyerActif(db);
    produit = await upsertProduit(db, foyer, { nom: "Riz", zoneConseillee: "placard" });
    idRecette = await sauverRecette(db, foyer, { titre: "Riz", portions: 2, ingredients: [{ libelle: "Riz", produitId: produit, quantite: 200, unite: "g" }], etapes: ["Cuire le riz."] });
  });
  afterEach(() => { vi.useRealTimers(); db.raw.close(); });
  async function planifier(dateSoir: string, recetteId = idRecette) { return confirmerRepas(db, foyer, await preparerRepas(db, foyer, { dateSoir, type: "recette", recetteId, portions: 2 })); }
  async function activer() { const p = await preparerCoursesMenus(db, foyer, semaine); await confirmerCoursesMenus(db, foyer, p); return p; }
  it("additionne les besoins de deux repas seulement après un aperçu validé", async () => {
    await planifier("2026-12-21"); await planifier("2026-12-22");
    const p = await preparerCoursesMenus(db, foyer, semaine);
    expect(p.lignes[0].quantite).toBe(400);
    expect(await listerListeOuverte(db, foyer)).toHaveLength(0);
    await confirmerCoursesMenus(db, foyer, p); await confirmerCoursesMenus(db, foyer, p);
    const liste = await listerListeOuverte(db, foyer);
    expect(liste).toHaveLength(1); expect(liste[0].quantite).toBe(400);
    expect((await lireOriginesCourses(db, foyer))[liste[0].id]).toHaveLength(2);
    expect(await db.getFirstAsync("SELECT COUNT(*) AS n FROM stock_items")).toEqual({ n: 0 });
  });
  it("conserve le besoin manuel quand un ou tous les repas sont annulés", async () => {
    const manuel = await ajouterArticle(db, { foyerId: foyer, produitId: produit, quantite: 500, unite: "g", magasin: "marche" });
    const a = await planifier("2026-12-21"); const b = await planifier("2026-12-22"); await activer();
    expect((await listerListeOuverte(db, foyer))[0].quantite).toBe(900);
    await annulerRepas(db, foyer, a, 0);
    expect((await listerListeOuverte(db, foyer))[0].quantite).toBe(700);
    await annulerRepas(db, foyer, b, 0);
    const l = (await listerListeOuverte(db, foyer))[0];
    expect(l.id).toBe(manuel); expect(l.quantite).toBe(500); expect(l.magasin).toBe("marche");
    expect((await lireOriginesCourses(db, foyer))[manuel].map((c) => c.origine)).toEqual(["manuel"]);
  });
  it("alloue le stock une fois pour toute la période et traite l’achat partiel", async () => {
    await entrerLot(db, { foyerId: foyer, produitId: produit, zone: "placard", quantite: 300, unite: "g" });
    await planifier("2026-12-21"); await planifier("2026-12-22"); await activer();
    let l = (await listerListeOuverte(db, foyer))[0]; expect(l.quantite).toBe(100);
    await modifierArticleCourses(db, foyer, l.id, { quantite: 40, unite: "g", magasin: "supermarche" });
    await cocherArticle(db, l.id); await chargerPlanning(db, foyer);
    l = (await listerListeOuverte(db, foyer))[0]; expect(l.quantite).toBe(60);
  });
  it("ne mélange pas masse et volume d’un produit", async () => {
    const autre = await sauverRecette(db, foyer, { titre: "Riz liquide", portions: 2, ingredients: [{ libelle: "Riz", produitId: produit, quantite: 200, unite: "ml" }], etapes: ["Préparer."] });
    await planifier("2026-12-21"); await planifier("2026-12-22", autre); await activer();
    const l = await listerListeOuverte(db, foyer);
    expect(l).toHaveLength(2); expect(l.map((i) => i.unite).sort()).toEqual(["g", "ml"]);
    expect(l.every((i) => i.quantite === 200)).toBe(true);
  });
  it("préserve une correction explicite et rend visible son déficit", async () => {
    await planifier("2026-12-21"); await planifier("2026-12-22"); await activer();
    const l = (await listerListeOuverte(db, foyer))[0];
    await modifierArticleCourses(db, foyer, l.id, { quantite: 50, unite: "g", magasin: "marche" });
    await reconcilierCoursesMenus(db, foyer);
    const p = await preparerCoursesMenus(db, foyer, semaine);
    expect(p.lignes[0].prioritaire).toBe(true); expect(p.lignes[0].deficit).toBe(350);
    expect((await listerListeOuverte(db, foyer))[0]).toMatchObject({ quantite: 50, magasin: "marche" });
  });
  it("conserve les achats et leurs lots lorsqu’un repas est annulé", async () => {
    const repas = await planifier("2026-12-21"); await activer();
    const l = (await listerListeOuverte(db, foyer))[0]; await cocherArticle(db, l.id);
    await annulerRepas(db, foyer, repas, 0);
    expect(await db.getFirstAsync("SELECT coche FROM liste_courses WHERE id = ?", [l.id])).toEqual({ coche: 1 });
    expect(await db.getFirstAsync("SELECT quantite, statut FROM stock_items WHERE liste_course_id = ?", [l.id])).toEqual({ quantite: 200, statut: "actif" });
    expect((await lireOriginesCourses(db, foyer))[l.id][0].titre).toContain("achat conservé");
  });
  it("conserve un retrait manuel jusqu’à réintégration explicite", async () => {
    await planifier("2026-12-21"); await activer();
    await retirerArticle(db, (await listerListeOuverte(db, foyer))[0].id); await reconcilierCoursesMenus(db, foyer);
    expect(await listerListeOuverte(db, foyer)).toHaveLength(0);
    expect((await preparerCoursesMenus(db, foyer, semaine)).ignores).toHaveLength(1);
    await confirmerCoursesMenus(db, foyer, await preparerCoursesMenus(db, foyer, semaine, true));
    expect(await listerListeOuverte(db, foyer)).toHaveLength(1);
  });
  it("ne transforme pas les quantités de stock inconnues en courses devinées", async () => {
    await entrerLot(db, { foyerId: foyer, produitId: produit, zone: "placard" });
    await planifier("2026-12-21"); const p = await activer();
    expect(p.aConfirmer).toHaveLength(1); expect(await listerListeOuverte(db, foyer)).toHaveLength(0);
  });
  it("ne recrée pas indéfiniment un ingrédient libre après son achat", async () => {
    const r = await sauverRecette(db, foyer, { titre: "Pâtes", portions: 2, ingredients: [{ libelle: "Pâtes", quantite: 200, unite: "g" }], etapes: ["Cuire."] });
    await planifier("2026-12-21", r); await activer();
    await cocherArticle(db, (await listerListeOuverte(db, foyer))[0].id, new Date(), { zoneLibre: "placard" });
    await chargerPlanning(db, foyer);
    expect(await listerListeOuverte(db, foyer)).toHaveLength(0);
    expect((await preparerCoursesMenus(db, foyer, semaine)).aConfirmer).toHaveLength(1);
  });
  it("refuse un aperçu périmé sans changer la liste", async () => {
    await planifier("2026-12-21"); const p = await preparerCoursesMenus(db, foyer, semaine);
    await ajouterArticle(db, { foyerId: foyer, libelleLibre: "Savon" });
    await expect(confirmerCoursesMenus(db, foyer, p)).rejects.toThrow("changé");
    expect((await listerListeOuverte(db, foyer)).map((l) => l.libelle)).toEqual(["Savon"]);
  });
  it("annule aussi la création des lignes si les contributions ne peuvent pas être écrites", async () => {
    await planifier("2026-12-21"); const p = await preparerCoursesMenus(db, foyer, semaine);
    await db.execAsync("CREATE TRIGGER refuser_contribution BEFORE INSERT ON contributions_courses WHEN NEW.origine = 'menu' BEGIN SELECT RAISE(ABORT, 'disque'); END");
    await expect(confirmerCoursesMenus(db, foyer, p)).rejects.toThrow("disque");
    expect(await listerListeOuverte(db, foyer)).toHaveLength(0); expect(await lireFenetreCoursesMenus(db, foyer)).toBeNull();
  });
  it("un ticket ne coche pas une quantité exprimée dans une dimension incompatible", async () => {
    const r = await sauverRecette(db, foyer, { titre: "Riz au verre", portions: 2, ingredients: [{ libelle: "Riz", produitId: produit, quantite: 200, unite: "ml" }], etapes: ["Préparer."] });
    await planifier("2026-12-21"); await planifier("2026-12-22", r); await activer();
    await validerTicket(db, foyer, [{ id: "ticket-masse", nom: "Riz", zoneSuggeree: "placard", quantite: 200, unite: "g" }]);
    await chargerPlanning(db, foyer);
    expect(await db.getAllAsync("SELECT unite, coche FROM liste_courses WHERE foyer_id = ? ORDER BY unite", [foyer])).toEqual([{ unite: "g", coche: 1 }, { unite: "ml", coche: 0 }]);
    expect((await listerListeOuverte(db, foyer))[0]).toMatchObject({ quantite: 200, unite: "ml" });
  });
  it("un ticket partiel réduit les besoins existants sans effacer leur origine", async () => {
    await ajouterArticle(db, { foyerId: foyer, produitId: produit, quantite: 500, unite: "g" });
    await planifier("2026-12-21"); await activer();
    await validerTicket(db, foyer, [{ id: "ticket-partiel", nom: "Riz", zoneSuggeree: "placard", quantite: 600, unite: "g" }]);
    await chargerPlanning(db, foyer);
    const l = (await listerListeOuverte(db, foyer))[0];
    expect(l.quantite).toBe(100);
    expect((await lireOriginesCourses(db, foyer))[l.id]).toMatchObject([{ origine: "manuel", quantite: 100 }]);
    expect(await db.getFirstAsync("SELECT SUM(quantite) AS q FROM stock_items WHERE foyer_id = ?", [foyer])).toEqual({ q: 600 });
  });
  it("rapprocher le même achat ne coche pas une seconde commande", async () => {
    await planifier("2026-12-21"); await activer(); await cocherArticle(db, (await listerListeOuverte(db, foyer))[0].id);
    await planifier("2026-12-22");
    const lot = await db.getFirstAsync<{ id: string }>("SELECT id FROM stock_items WHERE foyer_id = ?", [foyer]);
    await validerTicket(db, foyer, [{ id: "ticket-rapproche", nom: "Riz", zoneSuggeree: "placard", quantite: 200, unite: "g", fusion: { lotId: lot!.id, libelle: "Riz", heures: 0 } }]);
    await chargerPlanning(db, foyer);
    expect(await db.getFirstAsync("SELECT COUNT(*) AS n FROM liste_courses WHERE foyer_id = ? AND coche = 1", [foyer])).toEqual({ n: 1 });
    expect((await listerListeOuverte(db, foyer))[0].quantite).toBe(200);
  });
  it("un ticket partiel respecte aussi une quantité totale corrigée et reste idempotent", async () => {
    await planifier("2026-12-21"); await activer();
    const l = (await listerListeOuverte(db, foyer))[0]; await modifierArticleCourses(db, foyer, l.id, { quantite: 50, unite: "g", magasin: "supermarche" });
    const lignes = [{ id: "ticket-correction", nom: "Riz", zoneSuggeree: "placard" as const, quantite: 20, unite: "g" }];
    await validerTicket(db, foyer, lignes); await validerTicket(db, foyer, lignes); await chargerPlanning(db, foyer);
    expect((await listerListeOuverte(db, foyer))[0].quantite).toBe(30);
    expect((await preparerCoursesMenus(db, foyer, semaine)).lignes[0].deficit).toBe(150);
  });
  it("ne réécrit pas les lignes et origines inchangées à chaque rafraîchissement", async () => {
    await planifier("2026-12-21"); await activer();
    const avant = await db.getAllAsync("SELECT * FROM contributions_courses ORDER BY id");
    const liste = await db.getAllAsync("SELECT * FROM liste_courses ORDER BY id");
    vi.setSystemTime(new Date("2026-12-20T13:00:00Z")); await chargerPlanning(db, foyer);
    expect(await db.getAllAsync("SELECT * FROM contributions_courses ORDER BY id")).toEqual(avant);
    expect(await db.getAllAsync("SELECT * FROM liste_courses ORDER BY id")).toEqual(liste);
  });
  it("sauvegarde la période et remappe les contributions sans rejouer une validation", async () => {
    await planifier("2026-12-21"); await activer();
    const copie = await restaurerCopie(db, await exporterFoyer(db, foyer));
    const s = await exporterFoyer(db, copie);
    expect(s.fenetreMenus).toEqual(semaine);
    expect(s.donnees.contributions_courses[0].repas_id).toBe(s.donnees.repas_planifies[0].id);
    expect(s.donnees.contributions_courses[0].origine_cle).toBe(`${s.donnees.repas_planifies[0].id}:0`);
    expect((await lireFenetreCoursesMenus(db, copie))?.commandeId).toBeNull();
  });
  it("change de période et désactive sans supprimer les achats manuels", async () => {
    await ajouterArticle(db, { foyerId: foyer, libelleLibre: "Savon" });
    await planifier("2026-12-21"); await planifier("2026-12-28"); await activer();
    await confirmerCoursesMenus(db, foyer, await preparerCoursesMenus(db, foyer, { debut: "2026-12-28", fin: "2027-01-03" }));
    expect((await listerListeOuverte(db, foyer)).find((l) => l.produit_id === produit)?.quantite).toBe(200);
    const p = await preparerCoursesMenus(db, foyer, null); await confirmerCoursesMenus(db, foyer, p); await confirmerCoursesMenus(db, foyer, p);
    expect((await listerListeOuverte(db, foyer)).map((l) => l.libelle)).toEqual(["Savon"]);
  });
});
