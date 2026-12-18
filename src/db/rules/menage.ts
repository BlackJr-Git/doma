import type { TacheMenage } from "../types";

/**
 * Règles pures du ménage (brief V3) :
 * priorité selon le retard, micro-tâches des soirs de semaine, séance plus longue
 * le week-end, mode minimum pour les semaines chargées, liens avec le frigo, le
 * congélateur et les appareils, ajustement des fréquences selon le comportement réel.
 */

export type ModeMenage = "normal" | "minimum";
export const JOUR_MS = 86400000;
const MICRO_MAX_MIN = 15;

export interface PrioriteMenage {
  /** Jours écoulés depuis la dernière réalisation (ou la création). */
  joursEcoules: number;
  /** Jours de retard (> 0) ou marge avant la prochaine échéance (< 0). */
  retardJours: number;
  /** Score de tri : plus il est élevé, plus la tâche est prioritaire. */
  score: number;
  niveau: "retard" | "aujourdhui" | "bientot" | "ok" | "reportee";
  libelle: string;
}

function joursEntre(depuis: string, maintenant: Date): number {
  const t = Date.parse(depuis);
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((maintenant.getTime() - t) / JOUR_MS));
}

function dateSeule(iso: string): Date {
  return new Date(`${iso.slice(0, 10)}T12:00:00`);
}

export function estReportee(t: TacheMenage, maintenant: Date): boolean {
  if (!t.reportee_jusqua) return false;
  const fin = Date.parse(t.reportee_jusqua);
  return Number.isFinite(fin) && fin > maintenant.getTime();
}

/** Priorité d'une tâche : retard par rapport à la fréquence souhaitée, sans culpabilisation. */
export function prioriteMenage(t: TacheMenage, maintenant: Date): PrioriteMenage {
  // Une tâche jamais faite depuis son ajout est due dès aujourd’hui (retard 0).
  const joursEcoules = t.dernier_fait_le ? joursEntre(t.dernier_fait_le, maintenant) : t.frequence_jours;
  const retardJours = joursEcoules - t.frequence_jours;
  if (estReportee(t, maintenant)) {
    return { joursEcoules, retardJours: 0, score: -1000, niveau: "reportee", libelle: "Reportée" };
  }
  const ratio = t.frequence_jours > 0 ? joursEcoules / t.frequence_jours : 0;
  const score = retardJours + Math.min(ratio, 3);
  if (retardJours > 0) return { joursEcoules, retardJours, score, niveau: "retard", libelle: `En retard de ${retardJours} j` };
  if (retardJours === 0) return { joursEcoules, retardJours, score, niveau: "aujourdhui", libelle: "À faire aujourd’hui" };
  const dans = -retardJours;
  return { joursEcoules, retardJours, score, niveau: dans <= 2 ? "bientot" : "ok", libelle: dans === 1 ? "Prévue demain" : `Prévue dans ${dans} j` };
}

/** Marge de contexte : frigo presque vide avant les courses, congélateur bas à dégivrer. */
export interface ContexteMenage {
  frigoPresqueVide: boolean;
  congelateurBas: boolean;
}

export function indiceContexte(t: TacheMenage, contexte: ContexteMenage): number {
  const texte = `${t.nom} ${t.piece}`.toLocaleLowerCase();
  let bonus = 0;
  if (contexte.frigoPresqueVide && /frigo/.test(texte)) bonus += 4;
  if (contexte.congelateurBas && /cong[ée]lateur|d[ée]givr/.test(texte)) bonus += 3;
  if (/air ?fryer|micro-?ondes|four|friteuse|huile/.test(texte)) bonus += 1;
  return bonus;
}

export function contexteDepuisStock(lots: { zone: string; statut?: string; deleted_at?: string | null }[]): ContexteMenage {
  const actifs = lots.filter((l) => (l.statut ?? "actif") === "actif" && !l.deleted_at);
  return {
    frigoPresqueVide: actifs.filter((l) => l.zone === "frigo").length <= 1,
    congelateurBas: actifs.filter((l) => l.zone === "congelateur").length <= 2,
  };
}

export interface SeanceMenage {
  taches: TacheMenage[];
  minutes: number;
  budgetMin: number;
  weekEnd: boolean;
  mode: ModeMenage;
  libelle: string;
}

/**
 * Propose la séance du moment :
 * - soir de semaine : micro-tâches de 5 à 15 min, 15 min maximum ;
 * - week-end : séance plus longue (jusqu'à 60 min) ;
 * - mode minimum : une ou deux essentielles seulement, budget réduit.
 */
export function proposerSeance(
  taches: TacheMenage[],
  maintenant: Date,
  mode: ModeMenage = "normal",
  contexte: ContexteMenage = { frigoPresqueVide: false, congelateurBas: false },
): SeanceMenage {
  const jour = maintenant.getDay();
  const weekEnd = jour === 0 || jour === 6;
  const budgetMin = mode === "minimum" ? (weekEnd ? 25 : 10) : weekEnd ? 60 : MICRO_MAX_MIN;
  const actives = taches.filter((t) => !t.deleted_at && !estReportee(t, maintenant));

  const classer = (liste: TacheMenage[]) =>
    liste
      .map((t) => ({ t, p: prioriteMenage(t, maintenant), bonus: indiceContexte(t, contexte) }))
      .sort((a, b) => b.p.score + b.bonus - (a.p.score + a.bonus) || a.t.duree_min - b.t.duree_min || a.t.nom.localeCompare(b.t.nom))
      .map((e) => e.t);

  let candidates: TacheMenage[];
  if (mode === "minimum") {
    const essentielles = actives.filter((t) => t.essentielle === 1 && t.duree_min <= budgetMin);
    candidates = essentielles.length ? essentielles : actives.filter((t) => t.duree_min <= budgetMin).slice(0, 1);
  } else if (weekEnd) {
    candidates = actives.filter((t) => t.duree_min <= budgetMin);
  } else {
    candidates = actives.filter((t) => t.duree_min <= MICRO_MAX_MIN);
  }
  const classees = classer(candidates);
  const choisies: TacheMenage[] = [];
  let minutes = 0;
  // En soir de semaine, on ne dépasse pas 2 micro-tâches même si le budget restant le permet.
  const maxTaches = weekEnd ? 4 : mode === "minimum" ? 1 : 2;
  for (const t of classees) {
    if (choisies.length >= maxTaches) break;
    if (minutes + t.duree_min > budgetMin) continue;
    choisies.push(t);
    minutes += t.duree_min;
  }
  const libelle = weekEnd
    ? mode === "minimum" ? "Le minimum du week-end" : "La séance du week-end"
    : mode === "minimum" ? "Le minimum de ce soir" : "Ce soir, en quelques minutes";
  return { taches: choisies, minutes, budgetMin, weekEnd, mode, libelle };
}

/**
 * Ajustement automatique de la fréquence : à partir d'au moins 3 intervalles
 * observés (4 réalisations), la médiane des intervalles remplace la fréquence
 * si l'écart est significatif. Bornée à [1, 90] jours, jamais d'écrasement
 * sans retour : la valeur n'est renvoyée que si elle diffère.
 */
export function frequenceAjustee(datesRealisation: string[], frequenceActuelle: number): number | null {
  const dates = datesRealisation
    .map((d) => Date.parse(d.length <= 10 ? `${d}T12:00:00` : d))
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b);
  if (dates.length < 4) return null;
  const intervalles: number[] = [];
  for (let i = 1; i < dates.length; i++) {
    const jours = Math.round((dates[i] - dates[i - 1]) / JOUR_MS);
    if (jours > 0) intervalles.push(jours);
  }
  if (intervalles.length < 3) return null;
  const tries = [...intervalles].sort((a, b) => a - b);
  const milieu = Math.floor(tries.length / 2);
  const median = tries.length % 2 ? tries[milieu] : (tries[milieu - 1] + tries[milieu]) / 2;
  const nouvelle = Math.min(90, Math.max(1, Math.round(median)));
  return nouvelle === frequenceActuelle ? null : nouvelle;
}

/** Tâches courantes proposées à l'ajout (l'utilisateur choisit celles qu'il garde). */
export const TACHES_COURANTES: { nom: string; piece: string; frequenceJours: number; dureeMin: number; essentielle: boolean }[] = [
  { nom: "Ranger et essuyer la cuisine", piece: "Cuisine", frequenceJours: 1, dureeMin: 10, essentielle: true },
  { nom: "Sortir les poubelles", piece: "Cuisine", frequenceJours: 2, dureeMin: 5, essentielle: true },
  { nom: "Nettoyer la salle de bain", piece: "Salle de bain", frequenceJours: 7, dureeMin: 20, essentielle: true },
  { nom: "Aspirer et nettoyer les sols", piece: "Maison", frequenceJours: 7, dureeMin: 30, essentielle: false },
  { nom: "Changer les draps", piece: "Chambre", frequenceJours: 14, dureeMin: 15, essentielle: false },
  { nom: "Nettoyer le frigo", piece: "Cuisine", frequenceJours: 30, dureeMin: 20, essentielle: false },
  { nom: "Dégivrer le congélateur", piece: "Cuisine", frequenceJours: 120, dureeMin: 40, essentielle: false },
  { nom: "Nettoyer l’air fryer", piece: "Appareils", frequenceJours: 14, dureeMin: 15, essentielle: false },
  { nom: "Nettoyer le micro-ondes", piece: "Appareils", frequenceJours: 14, dureeMin: 10, essentielle: false },
  { nom: "Nettoyer le four", piece: "Appareils", frequenceJours: 30, dureeMin: 30, essentielle: false },
  { nom: "Filtrer l’huile de la friteuse", piece: "Appareils", frequenceJours: 30, dureeMin: 15, essentielle: false },
];

export function dateDepuis(maintenant: Date, jours: number): Date {
  const d = new Date(maintenant);
  d.setDate(d.getDate() + jours);
  return d;
}

export { dateSeule };
