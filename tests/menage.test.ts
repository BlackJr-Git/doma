import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNodeDb, type NodeDb } from "./helpers/nodeDb";
import { runMigrations } from "../src/db/migrate";
import { foyerActif } from "../src/db/repositories/archives";
import { upsertProduit } from "../src/db/repositories/produits";
import { entrerLot, changerNiveau } from "../src/db/repositories/stock";
import { listerListeOuverte } from "../src/db/repositories/courses";
import {
  ajouterMenagersAListe,
  ajouterTachesCourantes,
  creerTache,
  ecrireModeMenage,
  listerHistorique,
  listerProduitsMenagers,
  listerTaches,
  lireModeMenage,
  marquerFaite,
  modifierTache,
  produitsMenagersManquants,
  reporterTache,
  supprimerTache,
} from "../src/db/repositories/menage";
import {
  TACHES_COURANTES,
  contexteDepuisStock,
  frequenceAjustee,
  indiceContexte,
  prioriteMenage,
  proposerSeance,
  type ContexteMenage,
} from "../src/db/rules/menage";
import type { TacheMenage } from "../src/db/types";
import { calculerRappelsMenage } from "../src/db/rules/rappels";
import { preferencesDefaut } from "../src/db/repositories/parametres";

function tache(partiel: Partial<TacheMenage> = {}): TacheMenage {
  return {
    id: "t1", foyer_id: "f", nom: "Ranger la cuisine", piece: "Cuisine",
    frequence_jours: 7, duree_min: 10, essentielle: 0, dernier_fait_le: null, reportee_jusqua: null,
    produit_id: null, revision: 0, created_at: "2026-12-01T12:00:00.000Z", updated_at: "2026-12-01T12:00:00.000Z", deleted_at: null, ...partiel,
  };
}
const ctx: ContexteMenage = { frigoPresqueVide: false, congelateurBas: false };

describe("Règles du ménage", () => {
  const maintenant = new Date("2026-12-16T12:00:00.000Z"); // mercredi
  it("calcule le retard par rapport à la fréquence et respecte les reports", () => {
    expect(prioriteMenage(tache({ dernier_fait_le: "2026-12-01T12:00:00.000Z" }), maintenant)).toMatchObject({ retardJours: 8, niveau: "retard" });
    expect(prioriteMenage(tache({ dernier_fait_le: "2026-12-09T12:00:00.000Z" }), maintenant)).toMatchObject({ retardJours: 0, niveau: "aujourdhui" });
    expect(prioriteMenage(tache({ dernier_fait_le: "2026-12-13T12:00:00.000Z" }), maintenant).niveau).toBe("ok");
    expect(prioriteMenage(tache({ dernier_fait_le: "2026-12-01T12:00:00.000Z", reportee_jusqua: "2026-12-18T12:00:00.000Z" }), maintenant).niveau).toBe("reportee");
  });
  it("propose un soir de semaine uniquement des micro-tâches de 15 min maximum", () => {
    const taches = [
      tache({ id: "a", nom: "Vaisselle", duree_min: 10, dernier_fait_le: "2026-12-01T12:00:00.000Z" }),
      tache({ id: "b", nom: "Salle de bain", duree_min: 20, dernier_fait_le: "2026-12-01T12:00:00.000Z" }),
      tache({ id: "c", nom: "Poubelles", duree_min: 5, dernier_fait_le: "2026-12-10T12:00:00.000Z" }),
      tache({ id: "d", nom: "Aspirateur", duree_min: 30, dernier_fait_le: "2026-11-01T12:00:00.000Z" }),
    ];
    const seance = proposerSeance(taches, maintenant, "normal", ctx);
    expect(seance.weekEnd).toBe(false);
    expect(seance.budgetMin).toBe(15);
    expect(seance.taches.every((t) => t.duree_min <= 15)).toBe(true);
    expect(seance.minutes).toBeLessThanOrEqual(15);
    expect(seance.taches[0].id).toBe("a"); // la plus en retard des micro-tâches
  });
  it("propose une séance plus longue le week-end", () => {
    const samedi = new Date("2026-12-19T09:00:00.000Z");
    const taches = [tache({ id: "a", nom: "Aspirateur", duree_min: 20, dernier_fait_le: "2026-11-01T12:00:00.000Z" }), tache({ id: "b", nom: "Dégivrer le congélateur", duree_min: 30, dernier_fait_le: "2026-10-01T12:00:00.000Z" })];
    const seance = proposerSeance(taches, samedi, "normal", ctx);
    expect(seance.weekEnd).toBe(true);
    expect(seance.budgetMin).toBe(60);
    expect(seance.taches.map((t) => t.id)).toContain("a");
    expect(seance.minutes).toBeLessThanOrEqual(60);
  });
  it("mode minimum : seulement les essentielles, dans un budget réduit", () => {
    const taches = [
      tache({ id: "ess", nom: "Poubelles", essentielle: 1, duree_min: 5, dernier_fait_le: "2026-12-10T12:00:00.000Z" }),
      tache({ id: "long", nom: "Aspirateur", essentielle: 1, duree_min: 30, dernier_fait_le: "2026-11-01T12:00:00.000Z" }),
      tache({ id: "non", nom: "Plantes", essentielle: 0, duree_min: 5, dernier_fait_le: "2026-11-01T12:00:00.000Z" }),
    ];
    const seance = proposerSeance(taches, maintenant, "minimum", ctx);
    expect(seance.mode).toBe("minimum");
    expect(seance.budgetMin).toBe(10);
    expect(seance.taches.map((t) => t.id)).toEqual(["ess"]);
    const sansEssentielle = proposerSeance([tache({ id: "non", nom: "Plantes", essentielle: 0, duree_min: 5 })], maintenant, "minimum", ctx);
    expect(sansEssentielle.taches.map((t) => t.id)).toEqual(["non"]);
  });
  it("lie le nettoyage du frigo et le dégivrage au contexte du stock", () => {
    const avec: ContexteMenage = { frigoPresqueVide: true, congelateurBas: true };
    expect(indiceContexte(tache({ nom: "Nettoyer le frigo", piece: "Cuisine" }), avec)).toBeGreaterThan(indiceContexte(tache({ nom: "Nettoyer le frigo", piece: "Cuisine" }), ctx));
    expect(indiceContexte(tache({ nom: "Dégivrer le congélateur", piece: "Cuisine" }), avec)).toBeGreaterThan(0);
    expect(indiceContexte(tache({ nom: "Nettoyer l’air fryer", piece: "Appareils" }), ctx)).toBe(1);
    expect(contexteDepuisStock([{ zone: "frigo" }, { zone: "congelateur" }, { zone: "placard" }])).toEqual({ frigoPresqueVide: true, congelateurBas: true });
    expect(contexteDepuisStock([{ zone: "frigo" }, { zone: "frigo" }, { zone: "frigo" }, { zone: "congelateur" }, { zone: "congelateur" }, { zone: "congelateur" }])).toEqual({ frigoPresqueVide: false, congelateurBas: false });
  });
  it("ajuste la fréquence sur la médiane des intervalles observés", () => {
    expect(frequenceAjustee(["2026-12-01", "2026-12-04", "2026-12-07", "2026-12-10"], 7)).toBe(3);
    expect(frequenceAjustee(["2026-12-01", "2026-12-04", "2026-12-07", "2026-12-10"], 3)).toBeNull();
    expect(frequenceAjustee(["2026-12-01", "2026-12-08", "2026-12-15"], 7)).toBeNull(); // moins de 4 réalisations
    expect(frequenceAjustee(["2026-12-01", "2026-12-03", "2026-12-05", "2026-12-07"], 1)).toBe(2);
    expect(frequenceAjustee(["2026-01-01", "2026-03-01", "2026-05-01", "2026-07-01"], 30)).toBe(61);
  });
  it("fournit une liste de tâches courantes sans doublon interne", () => {
    const cles = TACHES_COURANTES.map((t) => `${t.piece}|${t.nom}`);
    expect(new Set(cles).size).toBe(cles.length);
    expect(TACHES_COURANTES.some((t) => /frigo/i.test(t.nom))).toBe(true);
    expect(TACHES_COURANTES.some((t) => /dégivr/i.test(t.nom))).toBe(true);
    expect(TACHES_COURANTES.some((t) => /air fryer/i.test(t.nom))).toBe(true);
  });
});

describe("Ménage : base réelle", () => {
  let db: NodeDb; let foyer: string; let menager: string;
  beforeEach(async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-16T12:00:00Z"));
    db = createNodeDb(); await runMigrations(db); foyer = await foyerActif(db);
    menager = await upsertProduit(db, foyer, { nom: "Liquide vaisselle", type: "menager", zoneConseillee: "placard", uniteDefaut: "flacon" });
  });
  afterEach(() => { vi.useRealTimers(); db.raw.close(); });

  it("crée, modifie, marque faite (avec historique) et retire une tâche", async () => {
    const id = await creerTache(db, foyer, { nom: "Ranger la cuisine", piece: "Cuisine", frequenceJours: 7, dureeMin: 10, essentielle: false, produitId: menager });
    let t = (await listerTaches(db, foyer))[0];
    expect(t).toMatchObject({ id, nom: "Ranger la cuisine", frequence_jours: 7, produit_id: menager, revision: 0 });
    await modifierTache(db, foyer, id, 0, { nom: "Ranger et essuyer la cuisine", piece: "Cuisine", frequenceJours: 7, dureeMin: 12, essentielle: true, produitId: null });
    t = (await listerTaches(db, foyer))[0];
    expect(t).toMatchObject({ nom: "Ranger et essuyer la cuisine", duree_min: 12, essentielle: 1, revision: 1 });
    await expect(modifierTache(db, foyer, id, 0, { nom: "X", piece: "Cuisine", frequenceJours: 7, dureeMin: 5, essentielle: false, produitId: null })).rejects.toThrow("changé");
    const r = await marquerFaite(db, foyer, id);
    expect(r.frequenceAjustee).toBeNull();
    t = (await listerTaches(db, foyer))[0];
    expect(t.dernier_fait_le).toBe("2026-12-16T12:00:00.000Z");
    expect(await listerHistorique(db, foyer, id)).toHaveLength(1);
    await reporterTache(db, foyer, id, 2);
    expect((await listerTaches(db, foyer))[0].reportee_jusqua).toBe("2026-12-18T12:00:00.000Z");
    await supprimerTache(db, foyer, id, (await listerTaches(db, foyer))[0].revision);
    expect(await listerTaches(db, foyer)).toHaveLength(0);
    await expect(supprimerTache(db, foyer, id, 0)).rejects.toThrow("changé");
  });

  it("ajuste automatiquement la fréquence après quatre réalisations régulières", async () => {
    const id = await creerTache(db, foyer, { nom: "Salle de bain", piece: "Salle de bain", frequenceJours: 7, dureeMin: 20, essentielle: true, produitId: null });
    const jours = ["2026-12-16T12:00:00Z", "2026-12-19T12:00:00Z", "2026-12-22T12:00:00Z", "2026-12-25T12:00:00Z"];
    let ajustement: number | null = null;
    for (const j of jours) ajustement = (await marquerFaite(db, foyer, id, new Date(j))).frequenceAjustee;
    expect(ajustement).toBe(3);
    expect((await listerTaches(db, foyer))[0].frequence_jours).toBe(3);
    expect(await listerHistorique(db, foyer, id)).toHaveLength(4);
  });

  it("ajoute les tâches courantes choisies sans doublon", async () => {
    expect(await ajouterTachesCourantes(db, foyer, ["Nettoyer le frigo", "Dégivrer le congélateur"])).toBe(2);
    expect(await ajouterTachesCourantes(db, foyer, ["Nettoyer le frigo"])).toBe(0);
    expect((await listerTaches(db, foyer)).map((t) => t.nom).sort()).toEqual(["Dégivrer le congélateur", "Nettoyer le frigo"]);
  });

  it("suit les produits ménagers du stock et les ajoute à la liste de courses quand il en manque", async () => {
    const lot = await entrerLot(db, { foyerId: foyer, produitId: menager, zone: "placard", quantite: 2, unite: "flacon" });
    let lots = await listerProduitsMenagers(db, foyer);
    expect(lots).toHaveLength(1);
    expect(await produitsMenagersManquants(db, foyer)).toHaveLength(0);
    await changerNiveau(db, lot, "epuise");
    lots = await listerProduitsMenagers(db, foyer);
    expect(lots[0].niveau).toBe("epuise");
    const manquants = await produitsMenagersManquants(db, foyer);
    expect(manquants.map((m) => m.nom)).toEqual(["Liquide vaisselle"]);
    expect(await ajouterMenagersAListe(db, foyer)).toBe(1);
    expect(await ajouterMenagersAListe(db, foyer)).toBe(0);
    const liste = await listerListeOuverte(db, foyer);
    expect(liste.some((l) => l.produit_id === menager && l.raison === "epuise")).toBe(true);
    expect((await produitsMenagersManquants(db, foyer))[0].sur_liste).toBe(1);
  });

  it("garde le mode minimum dans les paramètres du foyer", async () => {
    expect(await lireModeMenage(db, foyer)).toBe("normal");
    await ecrireModeMenage(db, foyer, "minimum");
    expect(await lireModeMenage(db, foyer)).toBe("minimum");
    await ecrireModeMenage(db, foyer, "normal");
    expect(await lireModeMenage(db, foyer)).toBe("normal");
  });

  it("refuse une tâche associée à un produit qui n’est pas ménager", async () => {
    const aliment = await upsertProduit(db, foyer, { nom: "Lait", zoneConseillee: "frigo" });
    await expect(creerTache(db, foyer, { nom: "Test", piece: "Cuisine", frequenceJours: 7, dureeMin: 5, essentielle: false, produitId: aliment })).rejects.toThrow("produit ménager");
    await expect(creerTache(db, foyer, { nom: "", piece: "Cuisine", frequenceJours: 7, dureeMin: 5, essentielle: false, produitId: null })).rejects.toThrow();
  });
});

describe("Rappels du ménage", () => {
  const p = { ...preferencesDefaut, notifications: true };
  const taches = [
    tache({ id: "a", nom: "Ranger la cuisine", essentielle: 1, duree_min: 10, frequence_jours: 1 }),
    tache({ id: "b", nom: "Nettoyer le frigo", essentielle: 0, duree_min: 20, frequence_jours: 30 }),
  ];
  it("ne planifie rien si les notifications sont désactivées ou sans tâche", () => {
    expect(calculerRappelsMenage(taches, { ...p, notifications: false }, "normal", ctx, new Date(2026, 11, 16, 7, 0))).toEqual([]);
    expect(calculerRappelsMenage([], p, "normal", ctx, new Date(2026, 11, 16, 7, 0))).toEqual([]);
  });
  it("propose un rappel le soir en semaine, à 19 h, vers l’onglet Ménage", () => {
    const rappels = calculerRappelsMenage(taches, p, "normal", ctx, new Date(2026, 11, 16, 7, 0));
    const soir = rappels.find((r) => r.cle === "menage:2026-12-16")!;
    expect(soir).toBeDefined();
    expect(soir.destination).toBe("/menage");
    expect(soir.date.getHours()).toBe(19);
    expect(soir.texte).toContain("Ranger la cuisine");
    expect(soir.texte).toMatch(/min/);
    expect(rappels.every((r) => r.date.getTime() > new Date(2026, 11, 16, 7, 0).getTime())).toBe(true);
  });
  it("planifie une séance plus longue le samedi à 10 h", () => {
    const rappels = calculerRappelsMenage(taches, p, "normal", ctx, new Date(2026, 11, 19, 7, 0));
    const weekEnd = rappels.find((r) => r.cle === "menage:2026-12-19")!;
    expect(weekEnd.date.getHours()).toBe(10);
    expect(weekEnd.titre).toContain("week-end");
    expect(weekEnd.texte).toContain("Nettoyer le frigo");
  });
  it("en mode minimum, n’annonce que les tâches essentielles", () => {
    const rappels = calculerRappelsMenage(taches, p, "minimum", ctx, new Date(2026, 11, 16, 7, 0));
    const soir = rappels.find((r) => r.cle === "menage:2026-12-16")!;
    expect(soir.texte).toContain("Ranger la cuisine");
    expect(soir.texte).not.toContain("Nettoyer le frigo");
  });
  it("ne programme rien dans le passé et décale si la plage d’absence couvre 19 h", () => {
    expect(calculerRappelsMenage(taches, p, "normal", ctx, new Date(2026, 11, 16, 20, 0)).some((r) => r.cle === "menage:2026-12-16")).toBe(false);
    const absenceSoir = { ...p, absenceDebut: "18:00", absenceFin: "20:00" };
    const rappels = calculerRappelsMenage(taches, absenceSoir, "normal", ctx, new Date(2026, 11, 16, 7, 0));
    const soir = rappels.find((r) => r.cle.startsWith("menage:2026-12-16"))!;
    expect(soir.date.getHours()).toBe(20);
  });
});
