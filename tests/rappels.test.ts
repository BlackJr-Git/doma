import { describe, expect, it } from "vitest";
import { calculerRappels, pendantAbsence, prochainHoraireAutorise } from "../src/db/rules/rappels";
import { preferencesDefaut, preferencesSchema } from "../src/db/repositories/parametres";
import type { ListeCourse, StockActif } from "../src/db/types";

const p = { ...preferencesDefaut, notifications: true };
const lundi = new Date(2026, 11, 14, 12, 0);
const lot = { id: "lot", nom: "Lait", produit_id: "p", statut: "actif", niveau: "ok", zone: "frigo", date_entree: new Date(2026, 11, 10).toISOString(), date_peremption_estimee: new Date(2026, 11, 15).toISOString(), deleted_at: null } as StockActif;
const courses = [{ id: "c", raison: "epuise" }] as ListeCourse[];

describe("planification locale", () => {
  it("respecte la plage d’absence et les week-ends", () => {
    expect(pendantAbsence(lundi, p)).toBe(true);
    expect(pendantAbsence(new Date(2026, 11, 19, 12), p)).toBe(false);
    expect(prochainHoraireAutorise(lundi, p).getHours()).toBe(18);
  });
  it("gère une absence traversant minuit", () => {
    const nuit = { ...p, absenceDebut: "22:00", absenceFin: "06:00" };
    expect(pendantAbsence(new Date(2026, 11, 15, 3), nuit)).toBe(true);
    expect(pendantAbsence(new Date(2026, 11, 14, 3), { ...nuit, joursAbsence: [1] })).toBe(false);
  });
  it("autorise uniquement le rappel courses durant l’absence si choisi", () => {
    const autorises = calculerRappels([lot], courses, p, lundi);
    const rappel = autorises.find((r) => r.cle.startsWith("courses:"))!;
    expect(rappel.date.getHours()).toBe(17);
    expect(rappel.date.getMinutes()).toBe(30);
    const restreints = calculerRappels([lot], courses, { ...p, exceptionCourses: false }, lundi);
    expect(restreints.every((r) => !pendantAbsence(r.date, p))).toBe(true);
  });
  it("ne planifie rien quand les rappels sont désactivés", () => {
    expect(calculerRappels([lot], courses, preferencesDefaut, lundi)).toEqual([]);
  });
  it("regroupe les péremptions sans doublon de date et ignore les lots épuisés", () => {
    const rappels = calculerRappels([lot, { ...lot, id: "b" }], [], p, lundi);
    expect(new Set(rappels.map((r) => r.cle)).size).toBe(rappels.length);
    expect(rappels.find((r) => r.cle.startsWith("peremption:"))?.lots).toEqual(["lot", "b"]);
    expect(calculerRappels([{ ...lot, niveau: "epuise" }], [], p, lundi)).toEqual([]);
  });
  it("ignore un lot sans supprimer les autres du rappel groupé", () => {
    const rappels = calculerRappels([lot, { ...lot, id: "autre" }], [], p, lundi, null, [{ lotId: "lot", type: "peremption", ignore: true, reporteAu: null }]);
    expect(rappels.filter((r) => r.cle.startsWith("peremption:")).every((r) => !r.lots.includes("lot"))).toBe(true);
    expect(rappels.find((r) => r.cle.startsWith("peremption:"))?.lots).toEqual(["autre"]);
  });
  it("reporte une vérification à demain et reste à une par jour", () => {
    const ancien = { ...lot, date_entree: new Date(2026, 11, 1).toISOString() };
    const report = new Date(2026, 11, 15, 18, 30).toISOString();
    const rappels = calculerRappels([ancien], [], p, lundi, null, [{ lotId: "lot", type: "controle", ignore: false, reporteAu: report }]);
    const controles = rappels.filter((r) => r.cle.startsWith("controle:"));
    expect(controles[0].date.toISOString()).toBe(report);
    expect(new Set(controles.map((r) => r.cle)).size).toBe(controles.length);
    expect(controles.every((r) => !pendantAbsence(r.date, p))).toBe(true);
  });
  it("rejette les horaires et seuils invalides", () => {
    expect(preferencesSchema.safeParse({ rappelMatin: "25:60" }).success).toBe(false);
    expect(preferencesSchema.safeParse({ seuilCourses: -1 }).success).toBe(false);
  });
});
