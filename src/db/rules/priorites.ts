import type { AvisRepas, PlatSecours, RetourRepas, StockActif } from "../types";

/**
 * Règles pures de la finition V2 : priorité aux produits qui vont périmer et aux
 * congelés anciens, retour d'expérience sur les repas, plats de secours.
 */

export interface IngredientPrioritaire {
  libelle: string;
  produitId: string | null;
}

export interface RecetteCandidate {
  id: string;
  titre: string;
  ingredients: IngredientPrioritaire[];
}

export interface UrgenceLot {
  lot: StockActif;
  joursRestants: number | null;
  rang: number;
  raison: "perime" | "tres_proche" | "proche" | "congele_ancien" | "bientot_expire";
  libelle: string;
}

/**
 * Classe les lots du stock à cuisiner en priorité :
 * périmés > périment sous 2 jours > congelés depuis plus de 60 jours > périment sous 5 jours.
 */
export function lotsUrgents(stock: StockActif[], maintenant: Date = new Date()): UrgenceLot[] {
  const lots = stock.filter((s) => s.statut === "actif" && !s.deleted_at && s.niveau !== "epuise" && s.type === "alimentaire");
  const resultat: UrgenceLot[] = [];
  for (const lot of lots) {
    const dates = [lot.date_peremption_connue, lot.date_peremption_estimee].filter((d): d is string => Boolean(d)).map((d) => Date.parse(d));
    const echeance = dates.length ? Math.min(...dates) : NaN;
    const joursRestants = Number.isFinite(echeance) ? Math.floor((echeance - maintenant.getTime()) / 86400000) : null;
    const congelLe = Date.parse(lot.date_congelation ?? lot.date_entree);
    const ancienCongele = lot.zone === "congelateur" && Number.isFinite(congelLe) && (maintenant.getTime() - congelLe) / 86400000 >= 60;
    if (joursRestants !== null && joursRestants < 0) resultat.push({ lot, joursRestants, rang: 5, raison: "perime", libelle: "À cuisiner ou à jeter" });
    else if (joursRestants !== null && joursRestants <= 2) resultat.push({ lot, joursRestants, rang: 4, raison: joursRestants <= 1 ? "tres_proche" : "proche", libelle: joursRestants <= 1 ? "À cuisiner vite" : "À finir sous 2 jours" });
    else if (ancienCongele) resultat.push({ lot, joursRestants, rang: 3, raison: "congele_ancien", libelle: "Congelé ancien, à écouler" });
    else if (joursRestants !== null && joursRestants <= 5) resultat.push({ lot, joursRestants, rang: 1, raison: "bientot_expire", libelle: "Bientôt périmé" });
  }
  return resultat.sort((a, b) => b.rang - a.rang || (a.joursRestants ?? 9999) - (b.joursRestants ?? 9999) || a.lot.id.localeCompare(b.lot.id));
}

function normaliser(v: string): string {
  return v.toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}

export interface SuggestionRecette {
  recette: RecetteCandidate;
  score: number;
  lots: UrgenceLot[];
  raisons: string[];
}

/**
 * Classe les recettes du répertoire selon l'urgence du stock qu'elles consomment
 * et les retours passés (aimé / trop long / bof). Aucune proposition sans
 * ingrédient relié au stock ou au répertoire : pas de recette poussée au hasard.
 */
export function suggererRecettes(
  recettes: RecetteCandidate[],
  stock: StockActif[],
  retours: RetourRepas[] = [],
  maintenant: Date = new Date(),
): SuggestionRecette[] {
  const urgents = lotsUrgents(stock, maintenant);
  const parProduit = new Map<string, UrgenceLot>();
  for (const u of urgents) {
    const cle = u.lot.produit_id;
    if (!parProduit.has(cle) || parProduit.get(cle)!.rang < u.rang) parProduit.set(cle, u);
  }
  const suggestions: SuggestionRecette[] = [];
  for (const recette of recettes) {
    const lots: UrgenceLot[] = [];
    const raisons = new Set<string>();
    const vus = new Set<string>();
    for (const ing of recette.ingredients) {
      let urgence: UrgenceLot | undefined;
      if (ing.produitId) urgence = parProduit.get(ing.produitId);
      if (!urgence) {
        const mot = normaliser(ing.libelle);
        if (mot.length >= 3) urgence = urgents.find((u) => !vus.has(u.lot.id) && (normaliser(u.lot.nom).includes(mot) || mot.includes(normaliser(u.lot.nom))));
      }
      if (urgence && !vus.has(urgence.lot.id)) {
        vus.add(urgence.lot.id);
        lots.push(urgence);
        raisons.add(urgence.libelle);
      }
    }
    const historique = retours.filter((r) => r.recette_id === recette.id).slice(0, 5);
    let bonusAvis = 0;
    if (historique.length) {
      const recents = historique.slice(0, 3);
      const aimes = recents.filter((r) => r.avis === "aime").length;
      const longs = recents.filter((r) => r.avis === "trop_long").length;
      const bofs = recents.filter((r) => r.avis === "bof").length;
      bonusAvis = aimes * 1.5 - longs * 2 - bofs * 1.5;
      if (longs >= 2 && !lots.some((l) => l.rang >= 3)) raisons.add("Souvent trop long");
    }
    const score = lots.reduce((total, l) => total + l.rang, 0) + bonusAvis;
    if (lots.length || bonusAvis > 0) suggestions.push({ recette, score, lots, raisons: [...raisons] });
  }
  return suggestions.sort((a, b) => b.score - a.score || a.recette.titre.localeCompare(b.recette.titre));
}

/**
 * Portions restantes à congeler après un repas : jamais plus que les portions
 * prévues, jamais négatif. Sert au batch cooking et au « menu de secours ».
 */
export function portionsCongelables(portionsPrevues: number | null, portionsRestantes: number | null): number {
  if (portionsPrevues === null || portionsRestantes === null) return 0;
  if (!Number.isFinite(portionsPrevues) || !Number.isFinite(portionsRestantes)) return 0;
  return Math.max(0, Math.min(Math.floor(portionsPrevues), Math.floor(portionsRestantes)));
}

/** Un plat de secours encore disponible : portions > 0 et non supprimé. */
export function platsDeSecoursDisponibles(plats: PlatSecours[]): PlatSecours[] {
  return plats
    .filter((p) => !p.deleted_at && p.portions > 0)
    .sort((a, b) => a.date_congelation.localeCompare(b.date_congelation) || a.id.localeCompare(b.id));
}

/** Décote un avis de retour pour l'apprentissage (utilisé par les suggestions IA et locales). */
export function poidsAvis(avis: AvisRepas): number {
  return avis === "aime" ? 1 : avis === "bof" ? 0 : -1;
}
