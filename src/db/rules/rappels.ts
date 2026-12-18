import type { Preferences } from "../repositories/parametres";
import type { ExceptionRappel } from "../repositories/rappels";
import type { ListeCourse, StockActif, TacheMenage } from "../types";
import { proposerSeance, type ContexteMenage, type ModeMenage } from "./menage";
import type { Repas } from "../menus";

export interface Rappel { cle: string; date: Date; titre: string; texte: string; destination: "/stock" | "/courses" | "/menus" | "/menage"; lots: string[]; raison?: string }
const minutes = (heure: string) => { const [h, m] = heure.split(":").map(Number); return h * 60 + m; };
export function pendantAbsence(date: Date, p: Preferences): boolean {
  const debut = minutes(p.absenceDebut);
  const fin = minutes(p.absenceFin);
  const minute = date.getHours() * 60 + date.getMinutes();
  if (debut === fin) return false;
  if (debut < fin) return p.joursAbsence.includes(date.getDay()) && minute >= debut && minute < fin;
  const veille = new Date(date); veille.setDate(veille.getDate() - 1);
  return (minute >= debut && p.joursAbsence.includes(date.getDay())) || (minute < fin && p.joursAbsence.includes(veille.getDay()));
}
export function prochainHoraireAutorise(date: Date, p: Preferences): Date {
  const resultat = new Date(date);
  for (let i = 0; i < 8 * 24 * 60 && pendantAbsence(resultat, p); i++) resultat.setMinutes(resultat.getMinutes() + 1);
  return resultat;
}
function aHeure(jour: Date, heure: string) {
  const date = new Date(jour);
  const [h, m] = heure.split(":").map(Number);
  date.setHours(h, m, 0, 0);
  return date;
}
export function calculerRappels(stock: StockActif[], liste: ListeCourse[], p: Preferences, maintenant = new Date(), dernierControle?: string | null, exceptions: ExceptionRappel[] = [], repas: Repas[] = []): Rappel[] {
  if (!p.notifications) return [];
  const rappels: Rappel[] = [];
  const disponibles = stock.filter((s) => s.statut === "actif" && !s.deleted_at && s.niveau !== "epuise");
  const autorise = (lotId: string, type: ExceptionRappel["type"], date: Date) => {
    const e = exceptions.find((e) => e.lotId === lotId && e.type === type);
    return !e?.ignore && (!e?.reporteAu || Date.parse(e.reporteAu) <= date.getTime());
  };
  const cleJour = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  for (let j = 0; j < 7; j++) {
    const jour = new Date(maintenant); jour.setDate(jour.getDate() + j);
    const matin = prochainHoraireAutorise(aHeure(jour, p.rappelMatin), p);
    const limite = matin.getTime() + 2 * 86400000;
    const proches = disponibles.filter((s) => autorise(s.id, "peremption", matin) && s.zone !== "congelateur" && s.date_peremption_estimee && new Date(s.date_peremption_estimee).getTime() <= limite);
    if (matin > maintenant && proches.length) rappels.push({ cle: `peremption:${cleJour(matin)}`, date: matin, titre: "À consommer bientôt", raison: "Ces lots ont une date de péremption connue ou estimée atteinte dans les deux jours.", texte: proches.map((s) => s.nom).slice(0, 5).join(", "), destination: "/stock", lots: proches.map((s) => s.id) });
    let courses = aHeure(jour, p.rappelCourses);
    if (!p.exceptionCourses) courses = prochainHoraireAutorise(courses, p);
    if (courses > maintenant && (liste.length > p.seuilCourses || liste.some((l) => l.raison === "epuise" || (l.raison === "fond" && !disponibles.some((s) => s.produit_id === l.produit_id))))) {
      rappels.push({ cle: `courses:${cleJour(courses)}`, date: courses, titre: "Un passage au magasin ?", raison: `Un indispensable est épuisé ou la liste dépasse ${p.seuilCourses} articles.`, texte: `${liste.length} article${liste.length > 1 ? "s" : ""} sur votre liste.`, destination: "/courses", lots: [] });
    }
    const soir = prochainHoraireAutorise(aHeure(jour, "18:30"), p);
    const ancien = disponibles.find((s) => autorise(s.id, "controle", soir) && s.zone === "frigo" && soir.getTime() - new Date(s.date_entree).getTime() > 5 * 86400000);
    if (ancien && dernierControle !== cleJour(soir) && soir > maintenant) rappels.push({ cle: `controle:${cleJour(soir)}`, date: soir, titre: "Une petite vérification", raison: "Ce lot est au frigo depuis plus de cinq jours. Il s’agit d’une vérification, pas d’une date limite.", texte: `Il vous reste ${ancien.nom.toLowerCase()} ?`, destination: "/stock", lots: [ancien.id] });
  }
  // Rappels de décongélation (V2) : un repas prévu demain avec un ingrédient
  // encore congelé → la veille au soir (19h, hors absence) ou le matin même avant 8h.
  const congelés = disponibles.filter((s) => s.zone === "congelateur");
  for (const ligne of repas) {
    const contenu = ligne.recette;
    if (ligne.statut !== "prevu" || ligne.type !== "recette" || !contenu) continue;
    const auCongel = congelés.filter((lot) => contenu.ingredients.some((i) => (i.produitId && i.produitId === lot.produit_id) || lot.nom.toLocaleLowerCase() === i.libelle.trim().toLocaleLowerCase()));
    if (!auCongel.length) continue;
    const soir = new Date(`${ligne.dateSoir}T12:00:00`); soir.setDate(soir.getDate() - 1); soir.setHours(19, 0, 0, 0);
    const veille = prochainHoraireAutorise(soir, p);
    const matin = prochainHoraireAutorise(aHeure(new Date(`${ligne.dateSoir}T12:00:00`), p.rappelMatin), p);
    const date = veille.getTime() > maintenant.getTime() ? veille : matin.getTime() > maintenant.getTime() ? matin : null;
    if (!date) continue;
    const cle = `decongelation:${ligne.dateSoir}:${ligne.id}`;
    rappels.push({ cle, date, titre: "À sortir du congélateur", raison: "Un repas prévu utilise un ingrédient encore congelé : sortez-le à l’avance pour qu’il décongèle tranquillement.", texte: `${contenu.titre} · ${auCongel.map((l) => l.nom).slice(0, 4).join(", ")}`, destination: "/menus", lots: auCongel.map((l) => l.id) });
  }
  return [...new Map(rappels.map((r) => [r.cle, r])).values()].sort((a, b) => a.date.getTime() - b.date.getTime());
}

/**
 * Rappels du ménage (V3) : la séance proposée du jour ou du lendemain proche.
 * Soirs de semaine à 19 h (après le retour), week-end à 10 h ; jamais pendant
 * la plage d'absence, et rien à annoncer quand la séance est vide.
 */
export function calculerRappelsMenage(taches: TacheMenage[], p: Preferences, mode: ModeMenage, contexte: ContexteMenage, maintenant = new Date()): Rappel[] {
  if (!p.notifications || !taches.length) return [];
  const rappels: Rappel[] = [];
  const cleJour = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  for (let j = 0; j < 3; j++) {
    const jour = new Date(maintenant);
    jour.setDate(jour.getDate() + j);
    const weekEnd = jour.getDay() === 0 || jour.getDay() === 6;
    let date = aHeure(jour, weekEnd ? "10:00" : "19:00");
    if (date.getTime() <= maintenant.getTime()) continue;
    date = prochainHoraireAutorise(date, p);
    const seance = proposerSeance(taches, date, mode, contexte);
    if (!seance.taches.length) continue;
    rappels.push({
      cle: `menage:${cleJour(date)}`,
      date,
      titre: weekEnd ? "Votre séance ménage du week-end" : "Votre petite séance ménage",
      raison: weekEnd ? "Une séance plus longue est proposée le week-end, en plusieurs tâches." : "Quelques minutes suffisent ce soir : ce sont les tâches les plus en retard.",
      texte: `${seance.taches.map((t) => t.nom).join(", ")} · ${seance.minutes} min`,
      destination: "/menage",
      lots: [],
    });
  }
  return rappels;
}
