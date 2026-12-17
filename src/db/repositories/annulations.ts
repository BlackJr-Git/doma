import type { Db, SqlParam } from "../driver";
import { commande } from "../transaction";
import { newId } from "../../lib/uuid";
import type { Niveau, StockItem, Zone } from "../types";
import { changerNiveau, retirer, transferer } from "./stock";
import { autoCompleterListe } from "./courses";

type Ligne = Record<string, SqlParam>;
type ActionStock = { type: "niveau"; niveau: Niveau } | { type: "transfert"; zone: Zone } | { type: "consomme" | "jete" };
interface Trace { avant: StockItem; apres: StockItem; courses: { avant: Ligne | null; apres: Ligne }[]; mouvements: string[] }
export interface Annulation { id: string; expireLe: string }
export const actionAnnulable = commande(async (db: Db, foyerId: string, lotId: string, action: ActionStock, maintenant: Date = new Date()): Promise<Annulation> => {
  const avant = await db.getFirstAsync<StockItem>("SELECT * FROM stock_items WHERE id = ? AND foyer_id = ? AND deleted_at IS NULL", [lotId, foyerId]);
  if (!avant || avant.statut !== "actif") throw new Error("Ce lot n’est plus disponible.");
  const avantCourses = await db.getAllAsync<Ligne>("SELECT * FROM liste_courses WHERE foyer_id = ?", [foyerId]);
  const avantMouvements = new Set((await db.getAllAsync<{ id: string }>("SELECT id FROM mouvements_stock WHERE stock_item_id = ?", [lotId])).map((m) => m.id));
  if (action.type === "niveau") await changerNiveau(db, lotId, action.niveau);
  else if (action.type === "transfert") await transferer(db, lotId, action.zone, maintenant);
  else await retirer(db, lotId, action.type);
  await autoCompleterListe(db, foyerId);
  const apres = (await db.getFirstAsync<StockItem>("SELECT * FROM stock_items WHERE id = ?", [lotId]))!;
  const apresCourses = await db.getAllAsync<Ligne>("SELECT * FROM liste_courses WHERE foyer_id = ?", [foyerId]);
  const indexCourses = new Map(avantCourses.map((c) => [c.id, c]));
  const courses = apresCourses.flatMap((ligne) => {
    const original = indexCourses.get(ligne.id) ?? null;
    return JSON.stringify(original) === JSON.stringify(ligne) ? [] : [{ avant: original, apres: ligne }];
  });
  const mouvements = (await db.getAllAsync<{ id: string }>("SELECT id FROM mouvements_stock WHERE stock_item_id = ?", [lotId])).map((m) => m.id).filter((id) => !avantMouvements.has(id));
  const id = newId(); const expireLe = new Date(maintenant.getTime() + 8000).toISOString();
  await db.runAsync("INSERT INTO annulations (id, foyer_id, donnees, expire_le) VALUES (?, ?, ?, ?)", [id, foyerId, JSON.stringify({ avant, apres, courses, mouvements } satisfies Trace), expireLe]);
  return { id, expireLe };
});
export const annulerAction = commande(async (db: Db, foyerId: string, id: string, maintenant: Date = new Date()): Promise<void> => {
  const entree = await db.getFirstAsync<{ donnees: string; expire_le: string; annule_le: string | null }>("SELECT donnees, expire_le, annule_le FROM annulations WHERE id = ? AND foyer_id = ?", [id, foyerId]);
  if (!entree || entree.annule_le || Date.parse(entree.expire_le) <= maintenant.getTime()) throw new Error("Cette action ne peut plus être annulée.");
  const trace = JSON.parse(entree.donnees) as Trace;
  const actuel = await db.getFirstAsync<StockItem>("SELECT * FROM stock_items WHERE id = ? AND foyer_id = ?", [trace.apres.id, foyerId]);
  if (JSON.stringify(actuel) !== JSON.stringify(trace.apres)) throw new Error("Ce lot a été modifié depuis. L’annulation a été refusée pour préserver vos changements.");
  for (const c of trace.courses) {
    const ligne = await db.getFirstAsync<Ligne>("SELECT * FROM liste_courses WHERE id = ? AND foyer_id = ?", [c.apres.id, foyerId]);
    if (JSON.stringify(ligne) !== JSON.stringify(c.apres)) throw new Error("Les courses ont changé depuis. Aucune donnée n’a été annulée.");
  }
  const iso = maintenant.toISOString();
  await db.runAsync("UPDATE stock_items SET zone = ?, niveau = ?, statut = ?, date_congelation = ?, date_peremption_estimee = ?, revision = revision + 1, updated_at = ? WHERE id = ?", [trace.avant.zone, trace.avant.niveau, trace.avant.statut, trace.avant.date_congelation, trace.avant.date_peremption_estimee, iso, trace.avant.id]);
  const champs = ["produit_id", "libelle_libre", "quantite", "unite", "magasin", "raison", "coche", "date_coche", "ajoute_au_stock", "deleted_at"];
  for (const c of trace.courses) {
    if (c.avant) await db.runAsync(`UPDATE liste_courses SET ${champs.map((c) => `${c} = ?`).join(", ")}, updated_at = ? WHERE id = ?`, [...champs.map((cle) => c.avant![cle]), iso, c.apres.id]);
    else await db.runAsync("UPDATE liste_courses SET deleted_at = ?, updated_at = ? WHERE id = ?", [iso, iso, c.apres.id]);
  }
  for (const mouvement of trace.mouvements) await db.runAsync("UPDATE mouvements_stock SET annule_le = ? WHERE id = ?", [iso, mouvement]);
  await db.runAsync("UPDATE annulations SET annule_le = ? WHERE id = ?", [iso, id]);
  await autoCompleterListe(db, foyerId);
});
