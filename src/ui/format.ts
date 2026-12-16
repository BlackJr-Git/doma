import type { Zone } from "../db/types";

const JOUR = 24 * 3600 * 1000;

export function heureCourte(d: Date = new Date()): string {
  const h = d.getHours();
  const m = d.getMinutes();
  return `${String(h).padStart(2, "0")}h${String(m).padStart(2, "0")}`;
}

export function salutation(d: Date = new Date()): string {
  const h = d.getHours();
  if (h < 12) return "Bonjour";
  if (h < 18) return "Bon après-midi";
  return "Bonsoir";
}

export function joursAvant(dateIso: string, maintenant: Date = new Date()): number {
  const ms = new Date(dateIso).getTime() - maintenant.getTime();
  return Math.ceil(ms / JOUR);
}

/** « aujourd'hui », « demain », « dans 3 jours »… */
export function echeance(dateIso: string, maintenant: Date = new Date()): string {
  const j = joursAvant(dateIso, maintenant);
  if (j <= 0) return "aujourd'hui";
  if (j === 1) return "demain";
  return `dans ${j} jours`;
}

/** « à consommer aujourd'hui », « à consommer demain », « à consommer dans 3 jours »… */
export function echeanceConsommation(dateIso: string, maintenant: Date = new Date()): string {
  const j = joursAvant(dateIso, maintenant);
  if (j <= 0) return "À consommer aujourd'hui";
  if (j === 1) return "À consommer demain";
  return `À consommer dans ${j} jours`;
}

export function nombreEnLettres(n: number): string {
  const mots = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix"];
  return n >= 0 && n <= 10 ? mots[n] : String(n);
}

export function libelleZone(zone: Zone): string {
  switch (zone) {
    case "frigo":
      return "Frigo";
    case "congelateur":
      return "Congélateur";
    case "placard":
      return "Placard";
  }
}

export function libelleQuantite(quantite: number | null, unite: string | null): string | null {
  if (quantite == null) return null;
  const q = Number.isInteger(quantite) ? String(quantite) : String(quantite).replace(".", ",");
  if (!unite) return q;
  const u = quantite > 1 && unite.length > 2 && !unite.endsWith("s") ? `${unite}s` : unite;
  return `${q} ${u}`;
}

/** « 16/12 à 12h13 » à partir d'une date ISO. */
export function dateHeure(dateIso: string): string {
  const d = new Date(dateIso);
  const jour = String(d.getDate()).padStart(2, "0");
  const mois = String(d.getMonth() + 1).padStart(2, "0");
  return `${jour}/${mois} à ${heureCourte(d)}`;
}
