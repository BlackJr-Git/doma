import { z } from "zod";
import type { Db } from "../driver";
import { commande } from "../transaction";
import { fenetreMenusSchema, type FenetreMenus, type LigneRepas, lignesMenusSchema } from "../menus";
import { besoinsCoursesMenus, grouperBesoins, memeBesoin, sommerQuantites, type BesoinCoursesMenu } from "../rules/besoinsMenus";
import { convertirQuantite } from "../rules/unites";
import { jourLocal, reserverIngredients } from "../rules/reservations";
import { newId } from "../../lib/uuid";
import { besoinsDesRepas } from "./reservations";
import { listerStockActif } from "./stock";
import { ecrireParametre, lireParametre } from "./parametres";
import { initialiserOriginesCourses } from "./originesCourses";

const cleFenetre = "menus:fenetre:v1";
const identifiantCommande = z.string().min(1).max(200).nullable().default(null);
const etatSchema = z.union([fenetreMenusSchema.safeExtend({ commandeId: identifiantCommande }), z.object({ inactif: z.literal(true), commandeId: identifiantCommande }).strict()]);
async function lireEtat(db: Db, foyerId: string) { const v = await lireParametre(db, foyerId, cleFenetre); return v === null ? null : etatSchema.parse(v); }
type Contribution = z.infer<typeof lignesMenusSchema.contributions_courses>;
interface Article { id: string; produit_id: string | null; libelle: string; quantite: number | null; unite: string | null; magasin: "supermarche" | "marche" | null; raison: string; coche: number; deleted_at: string | null }
export interface LigneCoursesMenu { id: string | null; produitId: string | null; libelle: string; quantite: number | null; unite: string | null; magasin: Article["magasin"]; besoins: BesoinCoursesMenu[]; prioritaire: boolean; deficit: number | null }
export interface ApercuCoursesMenus { commandeId: string; fenetre: FenetreMenus | null; reintegrer: boolean; signature: string; lignes: LigneCoursesMenu[]; retirer: Article[]; aConfirmer: BesoinCoursesMenu[]; ignores: BesoinCoursesMenu[]; reintegrations: string[] }
export async function lireFenetreCoursesMenus(db: Db, foyerId: string) {
  const v = await lireEtat(db, foyerId);
  return v && "debut" in v ? v : null;
}
async function sources(db: Db, foyerId: string) {
  const articles = await db.getAllAsync<Article>("SELECT l.*, COALESCE(l.libelle_libre, p.nom) AS libelle FROM liste_courses l LEFT JOIN produits p ON p.id = l.produit_id WHERE l.foyer_id = ? ORDER BY l.id", [foyerId]);
  const contributions = await db.getAllAsync<Contribution>("SELECT * FROM contributions_courses WHERE foyer_id = ? ORDER BY id", [foyerId]);
  const repas = await db.getAllAsync<LigneRepas>("SELECT * FROM repas_planifies WHERE foyer_id = ? ORDER BY id", [foyerId]);
  const produits = await db.getAllAsync<{ id: string; type: string; deleted_at: string | null; magasin_prefere: Article["magasin"] }>("SELECT id, type, deleted_at, magasin_prefere FROM produits WHERE foyer_id = ? ORDER BY id", [foyerId]);
  return { articles, contributions, repas, produits, stock: (await listerStockActif(db, foyerId)).sort((a, b) => a.id.localeCompare(b.id)), fenetre: await lireFenetreCoursesMenus(db, foyerId) };
}
const identite = (l: Article) => ({ produitId: l.produit_id, libelle: l.libelle });
function baseQuantite(base: Contribution[], unite: string | null): number | null {
  let total = 0;
  for (const c of base) { const q = c.quantite === null ? null : convertirQuantite(c.quantite, c.unite, unite); if (q === null) return null; total = Math.max(total, q); }
  return total;
}
async function projeter(db: Db, foyerId: string, fenetre: FenetreMenus | null, reintegrer: boolean, commandeId: string, repasProposes?: LigneRepas[]): Promise<ApercuCoursesMenus> {
  const s = await sources(db, foyerId); if (repasProposes) s.repas = repasProposes; const jour = jourLocal(new Date().toISOString())!;
  const reservations = reserverIngredients(foyerId, besoinsDesRepas(s.repas, jour), s.stock);
  const calcul = besoinsCoursesMenus(reservations, fenetre, new Map(s.repas.map((r) => [r.id, r.titre])));
  const valides = new Set(s.produits.filter((p) => p.type === "alimentaire" && !p.deleted_at).map((p) => p.id));
  const ouverts = s.articles.filter((l) => !l.coche && !l.deleted_at); const articles = new Map(s.articles.map((l) => [l.id, l]));
  const ignores: BesoinCoursesMenu[] = []; const aConfirmer = [...calcul.aConfirmer]; const retenus: BesoinCoursesMenu[] = []; const reintegrations: string[] = [];
  for (const b of calcul.besoins) {
    if (b.produitId && !valides.has(b.produitId)) { aConfirmer.push(b); continue; }
    const precedentes = s.contributions.filter((c) => { const a = articles.get(c.liste_course_id)!; return c.origine === "menu" && c.origine_cle === b.cle && memeBesoin(b.produitId === null ? { produitId: null, libelle: a.libelle } : identite(a), b); });
    const supprimees = precedentes.filter((c) => { const l = articles.get(c.liste_course_id)!; return !l.coche && l.deleted_at; });
    if (supprimees.length && !reintegrer) { ignores.push(b); continue; }
    reintegrations.push(...supprimees.map((c) => c.id));
    if (b.produitId === null && precedentes.some((c) => articles.get(c.liste_course_id)!.coche)) { aConfirmer.push(b); continue; }
    retenus.push(b);
  }
  const utilises = new Set<string>(); const lignes: LigneCoursesMenu[] = [];
  const bases = (l: Article) => { const existantes = s.contributions.filter((c) => c.liste_course_id === l.id && c.origine !== "menu"); return existantes.length || l.raison === "menu" ? existantes : [{ id: l.id, foyer_id: foyerId, liste_course_id: l.id, repas_id: null, origine: "manuel" as const, origine_cle: l.id, quantite: l.quantite, unite: l.unite, prioritaire: 0 as const }]; };
  for (const g of grouperBesoins(retenus)) {
    const l = ouverts.find((l) => !utilises.has(l.id) && memeBesoin(identite(l), g) && (convertirQuantite(1, g.unite, l.unite) !== null || (l.quantite === null && l.unite === null) || (g.unite === null && l.unite === null)));
    if (l) utilises.add(l.id);
    const unite = l ? l.unite : g.unite; const base = l ? bases(l) : []; const prioritaire = base.some((c) => c.prioritaire === 1);
    const menu = g.quantite === null ? null : convertirQuantite(g.quantite, g.unite, unite); const quantiteBase = baseQuantite(base, unite);
    const quantite = prioritaire ? l!.quantite : menu === null || quantiteBase === null ? null : sommerQuantites(menu, quantiteBase);
    lignes.push({ id: l?.id ?? null, produitId: g.produitId, libelle: g.libelle, quantite, unite, magasin: l ? l.magasin : s.produits.find((p) => p.id === g.produitId)?.magasin_prefere ?? null, besoins: g.besoins, prioritaire, deficit: prioritaire && menu !== null && quantite !== null ? Math.max(0, menu - quantite) : null });
  }
  const retirer: Article[] = [];
  for (const l of ouverts) {
    if (utilises.has(l.id) || !s.contributions.some((c) => c.liste_course_id === l.id && c.origine === "menu")) continue;
    const base = bases(l);
    if (!base.length) { retirer.push(l); continue; }
    const prioritaire = base.some((c) => c.prioritaire === 1);
    lignes.push({ id: l.id, produitId: l.produit_id, libelle: l.libelle, quantite: prioritaire ? l.quantite : baseQuantite(base, l.unite), unite: l.unite, magasin: l.magasin, besoins: [], prioritaire, deficit: null });
  }
  return { commandeId, fenetre, reintegrer, lignes, retirer, aConfirmer, ignores, reintegrations, signature: JSON.stringify({ s, fenetre, reintegrer, jour }) };
}
async function appliquer(db: Db, foyerId: string, p: ApercuCoursesMenus) {
  await initialiserOriginesCourses(db, foyerId);
  const anciennes = await db.getAllAsync<Contribution>("SELECT c.* FROM contributions_courses c JOIN liste_courses l ON l.id = c.liste_course_id WHERE c.foyer_id = ? AND c.origine = 'menu' AND l.coche = 0 AND l.deleted_at IS NULL", [foyerId]);
  const attendues = new Set<string>(); const maintenant = new Date().toISOString();
  for (const l of p.lignes) {
    const id = l.id ?? newId();
    if (!l.id) await db.runAsync("INSERT INTO liste_courses (id, foyer_id, produit_id, libelle_libre, quantite, unite, magasin, raison) VALUES (?, ?, ?, ?, ?, ?, ?, 'menu')", [id, foyerId, l.produitId, l.produitId ? null : l.libelle, l.quantite, l.unite, l.magasin]);
    else if (!l.prioritaire) await db.runAsync("UPDATE liste_courses SET quantite = ?, unite = ?, updated_at = ? WHERE id = ? AND foyer_id = ? AND coche = 0 AND deleted_at IS NULL AND (quantite IS NOT ? OR unite IS NOT ?)", [l.quantite, l.unite, maintenant, id, foyerId, l.quantite, l.unite]);
    for (const b of l.besoins) {
      attendues.add(JSON.stringify([id, b.cle]));
      await db.runAsync("INSERT INTO contributions_courses (id, foyer_id, liste_course_id, repas_id, origine, origine_cle, quantite, unite) VALUES (?, ?, ?, ?, 'menu', ?, ?, ?) ON CONFLICT(liste_course_id, origine, origine_cle) DO UPDATE SET repas_id = excluded.repas_id, quantite = excluded.quantite, unite = excluded.unite WHERE contributions_courses.quantite IS NOT excluded.quantite OR contributions_courses.unite IS NOT excluded.unite OR contributions_courses.repas_id IS NOT excluded.repas_id", [newId(), foyerId, id, b.repasId, b.cle, b.quantite, b.unite]);
    }
  }
  for (const c of anciennes) if (!attendues.has(JSON.stringify([c.liste_course_id, c.origine_cle]))) await db.runAsync("DELETE FROM contributions_courses WHERE id = ? AND foyer_id = ?", [c.id, foyerId]);
  for (const id of p.reintegrations) await db.runAsync("DELETE FROM contributions_courses WHERE id = ? AND foyer_id = ?", [id, foyerId]);
  for (const l of p.retirer) await db.runAsync("UPDATE liste_courses SET deleted_at = ?, updated_at = ? WHERE id = ? AND foyer_id = ? AND coche = 0 AND deleted_at IS NULL", [maintenant, maintenant, l.id, foyerId]);
}
export type ImpactCoursesMenus = Pick<ApercuCoursesMenus, "fenetre" | "lignes" | "retirer" | "aConfirmer" | "ignores">;
export async function projeterCoursesApresRepas(db: Db, foyerId: string, repas: LigneRepas[]): Promise<ImpactCoursesMenus | null> {
  const etat = await lireFenetreCoursesMenus(db, foyerId); if (!etat) return null;
  const { fenetre, lignes, retirer, aConfirmer, ignores } = await projeter(db, foyerId, { debut: etat.debut, fin: etat.fin }, false, "projection", repas);
  return { fenetre, lignes, retirer, aConfirmer, ignores };
}
export const preparerCoursesMenus = commande(async (db: Db, foyerId: string, brut: FenetreMenus | null, reintegrer: boolean = false) => {
  const fenetre = brut === null ? null : fenetreMenusSchema.parse(brut);
  if (fenetre && fenetre.fin < jourLocal(new Date().toISOString())!) throw new Error("Choisissez une période de courses encore à venir.");
  return projeter(db, foyerId, fenetre, reintegrer, newId());
});
export const confirmerCoursesMenus = commande(async (db: Db, foyerId: string, p: ApercuCoursesMenus) => {
  if ((await lireEtat(db, foyerId))?.commandeId === p.commandeId) return;
  const fenetre = p.fenetre === null ? null : fenetreMenusSchema.parse(p.fenetre);
  const frais = await projeter(db, foyerId, fenetre, p.reintegrer, p.commandeId);
  if (frais.signature !== p.signature) throw new Error("Le stock, les courses ou le planning a changé. Vérifiez un nouvel aperçu.");
  await appliquer(db, foyerId, frais);
  await ecrireParametre(db, foyerId, cleFenetre, fenetre ? { ...fenetre, commandeId: p.commandeId } : { inactif: true, commandeId: p.commandeId });
});
export const reconcilierCoursesMenus = commande(async (db: Db, foyerId: string) => {
  const etat = await lireFenetreCoursesMenus(db, foyerId);
  await appliquer(db, foyerId, await projeter(db, foyerId, etat ? { debut: etat.debut, fin: etat.fin } : null, false, "reconciliation"));
});
