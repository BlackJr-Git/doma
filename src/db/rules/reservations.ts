import type { StockActif } from "../types";
import { convertirQuantite } from "./unites";

export interface BesoinRepas {
  repasId: string; ingredientCle: string; dateSoir: string; produitId: string | null;
  libelle: string; quantite: number | null; unite: string | null;
}
export interface AllocationLot {
  lotId: string; revision: number; quantite: number | null; unite: string | null;
}
export interface ReservationIngredient {
  besoin: BesoinRepas; allocations: AllocationLot[];
  etat: "disponible" | "partiel" | "incertain" | "manquant";
  manquant: number | null; partage: boolean;
}
export function jourLocal(v: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const d = new Date(`${v}T12:00:00`);
    return Number.isFinite(d.getTime()) && `${String(d.getFullYear()).padStart(4, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` === v ? v : null;
  }
  const d = new Date(v);
  return Number.isFinite(d.getTime()) ? `${String(d.getFullYear()).padStart(4, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : null;
}
function restant(avant: number, utilise: number): number { const difference = avant - utilise; return difference <= Math.max(avant, utilise) * Number.EPSILON * 16 ? 0 : difference; }
function peremption(l: StockActif): string | null { return l.date_peremption_connue ?? l.date_peremption_estimee; }
function anciennete(l: StockActif): number { const d = Date.parse(l.zone === "congelateur" ? l.date_congelation ?? l.date_entree : l.date_entree); return Number.isFinite(d) ? d : Infinity; }
export function reserverIngredients(foyerId: string, besoins: BesoinRepas[], stock: StockActif[]): ReservationIngredient[] {
  const clefs = new Set<string>();
  for (const b of besoins) {
    const cle = JSON.stringify([b.repasId, b.ingredientCle]);
    if (clefs.has(cle)) throw new Error("Besoin de repas dupliqué.");
    clefs.add(cle);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.dateSoir) || !jourLocal(b.dateSoir)) throw new Error("Date de repas invalide.");
    if (b.quantite !== null && (!Number.isFinite(b.quantite) || b.quantite <= 0)) throw new Error("Quantité de recette invalide.");
  }
  const lots = stock.filter((l) => l.foyer_id === foyerId && l.type === "alimentaire" && l.statut === "actif" && !l.deleted_at && l.niveau !== "epuise");
  if (new Set(lots.map((l) => l.id)).size !== lots.length) throw new Error("Lot dupliqué dans le stock.");
  const restants = new Map(lots.map((l) => [l.id, l.quantite]));
  const indicatifs = new Set<string>();
  const resultats: ReservationIngredient[] = [];
  const ordre = [...besoins].sort((a, b) => a.dateSoir.localeCompare(b.dateSoir) || a.repasId.localeCompare(b.repasId) || a.ingredientCle.localeCompare(b.ingredientCle));
  for (const b of ordre) {
    const candidats = lots.filter((l) => {
      if (!b.produitId || l.produit_id !== b.produitId) return false;
      const p = peremption(l);
      if (p && (!jourLocal(p) || jourLocal(p)! < b.dateSoir)) return false;
      return restants.get(l.id) !== 0;
    }).sort((a, c) => (peremption(a) ? jourLocal(peremption(a)!)! : "9999-12-31").localeCompare(peremption(c) ? jourLocal(peremption(c)!)! : "9999-12-31") || anciennete(a) - anciennete(c) || a.id.localeCompare(c.id));
    const allocations: AllocationLot[] = [];
    let reste = b.quantite;
    let incertain = false;
    for (const l of candidats) {
      if (reste === 0) break;
      const disponible = restants.get(l.id) ?? null;
      const converti = disponible !== null && Number.isFinite(disponible) && disponible > 0 && l.niveau === "ok" && !indicatifs.has(l.id) ? convertirQuantite(disponible, l.unite, b.unite) : null;
      if (reste === null || converti === null) {
        allocations.push({ lotId: l.id, revision: l.revision ?? 0, quantite: null, unite: l.unite });
        indicatifs.add(l.id); incertain = true;
        break;
      }
      const utilise = Math.min(reste, converti);
      const quantiteLot = convertirQuantite(utilise, b.unite, l.unite)!;
      allocations.push({ lotId: l.id, revision: l.revision ?? 0, quantite: quantiteLot, unite: l.unite });
      restants.set(l.id, restant(disponible!, quantiteLot));
      reste = restant(reste, utilise);
    }
    resultats.push({ besoin: b, allocations, etat: incertain ? "incertain" : reste === 0 ? "disponible" : allocations.length ? "partiel" : "manquant", manquant: incertain ? null : reste, partage: false });
  }
  const usages = new Map<string, Set<string>>();
  for (const r of resultats) for (const a of r.allocations) {
    const repas = usages.get(a.lotId) ?? new Set<string>(); repas.add(r.besoin.repasId); usages.set(a.lotId, repas);
  }
  return resultats.map((r) => ({ ...r, partage: r.allocations.some((a) => indicatifs.has(a.lotId) && usages.get(a.lotId)!.size > 1) }));
}
