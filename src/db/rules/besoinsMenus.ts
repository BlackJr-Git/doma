import type { ReservationIngredient } from "./reservations";
import type { FenetreMenus } from "../menus";
import { convertirQuantite } from "./unites";

export interface BesoinCoursesMenu { cle: string; repasId: string; titreRepas: string; ingredientCle: string; produitId: string | null; libelle: string; quantite: number | null; unite: string | null }
export interface GroupeBesoins { produitId: string | null; libelle: string; unite: string | null; quantite: number | null; besoins: BesoinCoursesMenu[] }
const nom = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
export function memeBesoin(a: { produitId: string | null; libelle: string }, b: { produitId: string | null; libelle: string }) { return a.produitId !== null ? a.produitId === b.produitId : b.produitId === null && nom(a.libelle) === nom(b.libelle); }
export function sommerQuantites(a: number, b: number): number { const q = a + b; if (!Number.isFinite(q)) throw new Error("Quantité cumulée trop grande. Vérifiez les recettes."); return q; }
export function besoinsCoursesMenus(reservations: ReservationIngredient[], fenetre: FenetreMenus | null, titres: ReadonlyMap<string, string> = new Map()) {
  const besoins: BesoinCoursesMenu[] = []; const aConfirmer: BesoinCoursesMenu[] = [];
  for (const r of reservations) {
    const b = r.besoin;
    if (!fenetre || b.dateSoir < fenetre.debut || b.dateSoir > fenetre.fin || r.etat === "disponible") continue;
    const besoin = { cle: `${b.repasId}:${b.ingredientCle}`, repasId: b.repasId, titreRepas: titres.get(b.repasId) ?? "Repas", ingredientCle: b.ingredientCle, produitId: b.produitId, libelle: b.libelle, quantite: r.manquant, unite: b.unite };
    if (r.etat === "incertain") aConfirmer.push(besoin); else besoins.push(besoin);
  }
  return { besoins, aConfirmer };
}
export function grouperBesoins(besoins: BesoinCoursesMenu[]): GroupeBesoins[] {
  const groupes: GroupeBesoins[] = [];
  for (const b of besoins) {
    const g = groupes.find((g) => memeBesoin(g, b) && (convertirQuantite(1, b.unite, g.unite) !== null || (g.unite === null && b.unite === null)));
    if (!g) { groupes.push({ produitId: b.produitId, libelle: b.libelle, quantite: b.quantite, unite: b.unite, besoins: [b] }); continue; }
    const convertie = b.quantite === null ? null : convertirQuantite(b.quantite, b.unite, g.unite);
    g.quantite = g.quantite === null || convertie === null ? null : sommerQuantites(g.quantite, convertie);
    g.besoins.push(b);
  }
  return groupes;
}
