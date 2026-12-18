import type { Db } from "../driver";
import { newId } from "../../lib/uuid";
import type { RaisonListe } from "../types";

export async function assurerOrigineCourses(db: Db, foyerId: string, articleId: string, raison: RaisonListe, saisie?: { quantite: number | null; unite: string | null; prioritaire?: boolean }) {
  const l = await db.getFirstAsync<{ quantite: number | null; unite: string | null; raison: RaisonListe }>("SELECT quantite, unite, raison FROM liste_courses WHERE foyer_id = ? AND id = ?", [foyerId, articleId]);
  if (!l) throw new Error("Article introuvable dans ce foyer.");
  const origine = raison === "menu" ? "manuel" : raison;
  const quantite = saisie?.prioritaire || l.raison === "menu" ? saisie?.quantite ?? null : l.quantite;
  const unite = saisie?.prioritaire || l.raison === "menu" ? saisie?.unite ?? null : l.unite;
  await db.runAsync("INSERT INTO contributions_courses (id, foyer_id, liste_course_id, repas_id, origine, origine_cle, quantite, unite, prioritaire) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?) ON CONFLICT(liste_course_id, origine, origine_cle) DO UPDATE SET quantite = CASE WHEN excluded.prioritaire = 1 THEN excluded.quantite ELSE contributions_courses.quantite END, unite = CASE WHEN excluded.prioritaire = 1 THEN excluded.unite ELSE contributions_courses.unite END, prioritaire = MAX(contributions_courses.prioritaire, excluded.prioritaire)", [newId(), foyerId, articleId, origine, articleId, quantite, unite, saisie?.prioritaire ? 1 : 0]);
}
export async function initialiserOriginesCourses(db: Db, foyerId: string) {
  const lignes = await db.getAllAsync<{ id: string; raison: RaisonListe }>("SELECT l.id, l.raison FROM liste_courses l WHERE l.foyer_id = ? AND l.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM contributions_courses c WHERE c.liste_course_id = l.id)", [foyerId]);
  for (const l of lignes) if (l.raison !== "menu") await assurerOrigineCourses(db, foyerId, l.id, l.raison);
}
export interface OrigineCourses { origine: RaisonListe; titre: string; quantite: number | null; unite: string | null; prioritaire: boolean }
export async function lireOriginesCourses(db: Db, foyerId: string): Promise<Record<string, OrigineCourses[]>> {
  const lignes = await db.getAllAsync<{ liste_course_id: string; origine: RaisonListe; quantite: number | null; unite: string | null; prioritaire: number; titre: string | null; coche: number }>("SELECT c.*, m.titre, l.coche FROM contributions_courses c JOIN liste_courses l ON l.id = c.liste_course_id AND l.foyer_id = c.foyer_id LEFT JOIN repas_planifies m ON m.id = c.repas_id AND m.foyer_id = c.foyer_id WHERE c.foyer_id = ? AND l.deleted_at IS NULL ORDER BY c.origine, c.origine_cle", [foyerId]);
  const resultat: Record<string, OrigineCourses[]> = Object.create(null);
  for (const l of lignes) (resultat[l.liste_course_id] ??= []).push({ origine: l.origine, titre: l.origine === "menu" ? l.coche ? "Menu · achat conservé" : l.titre ?? "Menu" : ({ manuel: "Ajout manuel", assistant: "Assistant", fond: "Indispensable", epuise: "Indispensable épuisé", menu: "Menu" })[l.origine], quantite: l.quantite, unite: l.unite, prioritaire: l.prioritaire === 1 });
  return resultat;
}
