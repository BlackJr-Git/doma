import type { Produit, StockActif, Zone } from "../types";
export function normaliserRecherche(texte: string): string {
  return texte.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr").trim().replace(/\s+/g, " ");
}
export function correspondRecherche(nom: string, recherche: string): boolean {
  const normalise = normaliserRecherche(nom);
  return normaliserRecherche(recherche).split(" ").every((mot) => normalise.includes(mot));
}
export function rechercherProduits(catalogue: Produit[], stock: StockActif[], recherche: string) {
  if (!normaliserRecherche(recherche)) return [];
  const lots = new Map<string, StockActif[]>();
  for (const s of stock) if (s.statut === "actif" && !s.deleted_at && s.niveau !== "epuise") { const groupe = lots.get(s.produit_id) ?? []; groupe.push(s); lots.set(s.produit_id, groupe); }
  return catalogue.filter((p) => !p.deleted_at && correspondRecherche(p.nom, recherche)).map((produit) => ({ produit, lots: lots.get(produit.id) ?? [] }));
}
export type FiltreStock = "tous" | "ouverts" | "bientot";
export interface VueStock { zone: Zone; recherche: string; filtre: FiltreStock }
export function filtrerStock(stock: StockActif[], recherche: string, filtre: FiltreStock, maintenant = new Date()) {
  return stock.filter((s) => correspondRecherche(s.nom, recherche) && (filtre !== "ouverts" || s.date_ouverture) && (filtre !== "bientot" || (s.date_peremption_estimee && Date.parse(s.date_peremption_estimee) <= maintenant.getTime() + 2 * 86400000)));
}

/**
 * Ordre « à manger en premier » : les dates de péremption les plus proches
 * d'abord, puis les congelés sans échéance (congélation la plus ancienne
 * en premier), puis les articles sans date, par ordre alphabétique.
 */
export function trierStock(items: StockActif[]): StockActif[] {
  const cle = (s: StockActif): [number, number] => {
    const dates = [s.date_peremption_connue, s.date_peremption_estimee].filter((d): d is string => Boolean(d)).map((d) => Date.parse(d)).filter((t) => Number.isFinite(t));
    if (dates.length) return [0, Math.min(...dates)];
    if (s.zone === "congelateur") {
      const congele = Date.parse(s.date_congelation ?? s.date_entree);
      if (Number.isFinite(congele)) return [1, congele];
    }
    return [2, 0];
  };
  return [...items].sort((a, b) => {
    const [ra, ea] = cle(a); const [rb, eb] = cle(b);
    if (ra !== rb) return ra - rb;
    if (ea !== eb) return ea - eb;
    return a.nom.localeCompare(b.nom, "fr");
  });
}
