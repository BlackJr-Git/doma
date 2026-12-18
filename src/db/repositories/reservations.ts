import type { z } from "zod";
import type { Db } from "../driver";
import { commande } from "../transaction";
import { decoderRepas, lignesMenusSchema, type LigneRepas } from "../menus";
import { jourLocal, reserverIngredients, type BesoinRepas, type ReservationIngredient } from "../rules/reservations";
import { newId } from "../../lib/uuid";
import { listerStockActif } from "./stock";

export function besoinsDesRepas(lignes: LigneRepas[], aujourdHui = jourLocal(new Date().toISOString())!): BesoinRepas[] {
  return lignes.filter((l) => l.statut === "prevu" && l.type === "recette" && l.date_soir >= aujourdHui).flatMap((l) => {
    const r = decoderRepas(l);
    return r.recette!.ingredients.map((i, index) => ({ repasId: r.id, ingredientCle: String(index), dateSoir: r.dateSoir, produitId: i.produitId, libelle: i.libelle, quantite: i.quantite === null ? null : i.quantite * r.portions! / r.recette!.portions, unite: i.unite }));
  });
}
export const lireReservations = commande(async (db: Db, foyerId: string): Promise<ReservationIngredient[]> => {
  const lignes = await db.getAllAsync<z.infer<typeof lignesMenusSchema.reservations_repas> & { date_soir: string }>("SELECT r.*, m.date_soir FROM reservations_repas r JOIN repas_planifies m ON m.id = r.repas_id AND m.foyer_id = r.foyer_id WHERE r.foyer_id = ? ORDER BY m.date_soir, r.repas_id, r.ingredient_cle", [foyerId]);
  const allocations = await db.getAllAsync<z.infer<typeof lignesMenusSchema.allocations_repas>>("SELECT * FROM allocations_repas WHERE foyer_id = ? ORDER BY ordre", [foyerId]);
  const parReservation = new Map<string, ReservationIngredient["allocations"]>();
  for (const a of allocations) {
    const groupe = parReservation.get(a.reservation_id) ?? [];
    groupe.push({ lotId: a.stock_item_id, revision: a.revision_lot, quantite: a.quantite, unite: a.unite }); parReservation.set(a.reservation_id, groupe);
  }
  return lignes.map((l) => ({ besoin: { repasId: l.repas_id, ingredientCle: l.ingredient_cle, dateSoir: l.date_soir, produitId: l.produit_id, libelle: l.libelle, quantite: l.quantite, unite: l.unite }, allocations: parReservation.get(l.id) ?? [], etat: l.etat, manquant: l.manquant, partage: l.partage === 1 }));
});
export const reconcilierReservations = commande(async (db: Db, foyerId: string): Promise<ReservationIngredient[]> => {
  const repas = await db.getAllAsync<LigneRepas>("SELECT * FROM repas_planifies WHERE foyer_id = ?", [foyerId]);
  const stock = await listerStockActif(db, foyerId);
  const attendues = reserverIngredients(foyerId, besoinsDesRepas(repas), stock);
  if (JSON.stringify(attendues) === JSON.stringify(await lireReservations(db, foyerId))) return attendues;
  const precedentes = await db.getAllAsync<{ id: string; repas_id: string; ingredient_cle: string }>("SELECT id, repas_id, ingredient_cle FROM reservations_repas WHERE foyer_id = ?", [foyerId]);
  const ids = new Map(precedentes.map((r) => [JSON.stringify([r.repas_id, r.ingredient_cle]), r.id]));
  await db.runAsync("DELETE FROM allocations_repas WHERE foyer_id = ?", [foyerId]);
  await db.runAsync("DELETE FROM reservations_repas WHERE foyer_id = ?", [foyerId]);
  for (const r of attendues) {
    const b = r.besoin; const id = ids.get(JSON.stringify([b.repasId, b.ingredientCle])) ?? newId();
    await db.runAsync("INSERT INTO reservations_repas (id, foyer_id, repas_id, ingredient_cle, produit_id, libelle, quantite, unite, etat, manquant, partage) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [id, foyerId, b.repasId, b.ingredientCle, b.produitId, b.libelle, b.quantite, b.unite, r.etat, r.manquant, r.partage ? 1 : 0]);
    for (const [ordre, a] of r.allocations.entries()) await db.runAsync("INSERT INTO allocations_repas (id, foyer_id, reservation_id, stock_item_id, revision_lot, quantite, unite, ordre) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [newId(), foyerId, id, a.lotId, a.revision, a.quantite, a.unite, ordre]);
  }
  return attendues;
});
