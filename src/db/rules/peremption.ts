import type { Zone } from "../types";

export interface DureesVie {
  frigoJ?: number | null;
  congelateurJ?: number | null;
  placardJ?: number | null;
  ouvertJ?: number | null;
}

export interface PeremptionParams {
  zone: Zone;
  dateEntree: string;
  dateOuverture?: string | null;
  durees: DureesVie;
}

/** ISO 8601 sans millisecondes, cohérent avec les valeurs par défaut du schéma. */
export function iso(date: Date = new Date()): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(isoDate);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}

/**
 * Règle métier « péremption estimée » (brief, §9) :
 * - à l'entrée : date_entree + durée de vie de la zone ;
 * - après ouverture : minimum avec date_ouverture + durée de vie après ouverture.
 */
export function computePeremption(params: PeremptionParams): string | null {
  const duree =
    params.zone === "frigo"
      ? params.durees.frigoJ
      : params.zone === "congelateur"
        ? params.durees.congelateurJ
        : params.durees.placardJ;

  let peremption = duree == null ? null : addDays(params.dateEntree, duree);

  if (params.dateOuverture && params.durees.ouvertJ != null) {
    const apresOuverture = addDays(params.dateOuverture, params.durees.ouvertJ);
    if (!peremption || apresOuverture < peremption) peremption = apresOuverture;
  }

  return peremption;
}

/** Filtre « à consommer dans les 2 jours » (vue v_bientot_perimes, hors congélateur). */
export function isBientotPerime(datePeremption: string | null, maintenant: Date = new Date(), jours = 2): boolean {
  if (!datePeremption) return false;
  const limite = new Date(maintenant.getTime() + jours * 24 * 3600 * 1000);
  return new Date(datePeremption).getTime() <= limite.getTime();
}
