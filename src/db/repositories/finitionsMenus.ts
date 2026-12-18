import { z } from "zod";
import type { Db } from "../driver";
import { commande } from "../transaction";
import type { AvisRepas, Niveau, PlatSecours, RetourRepas, StockItem } from "../types";
import { decoderRepas, type LigneRepas } from "../menus";
import type { RecetteCandidate } from "../rules/priorites";
import { portionsCongelables } from "../rules/priorites";
import { newId } from "../../lib/uuid";
import { iso } from "../rules/peremption";
import { reconcilierCoursesMenus } from "./besoinsMenus";
import { reconcilierReservations } from "./reservations";
import { listerStockActif } from "./stock";

const avisSchema = z.enum(["aime", "trop_long", "bof"]);

async function mouvement(db: Db, m: { foyerId: string; stockItemId: string | null; produitId: string; type: "consomme" | "niveau"; zoneDepuis: string | null; niveauVers?: Niveau | null }) {
  await db.runAsync(
    "INSERT INTO mouvements_stock (id, foyer_id, stock_item_id, produit_id, type, zone_depuis, niveau_vers) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [newId(), m.foyerId, m.stockItemId, m.produitId, m.type, m.zoneDepuis, m.niveauVers ?? null],
  );
}

/**
 * Marque un repas « cuisiné » et déduit du stock les ingrédients réservés :
 * - quantité connue : le lot est décrémenté (puis passé en consommé s'il ne reste rien) ;
 * - quantité incertaine : un lot au niveau « ok » passe à « bas », sans être vidé ;
 *   l'utilisateur garde la main pour confirmer le reste.
 */
export const cuisinerRepas = commande(async (db: Db, foyerId: string, repasId: string, revision: number, maintenant: Date = new Date()): Promise<{ portionsCongelables: number }> => {
  const ligne = await db.getFirstAsync<LigneRepas>("SELECT * FROM repas_planifies WHERE foyer_id = ? AND id = ?", [foyerId, repasId]);
  if (!ligne || ligne.statut !== "prevu" || ligne.revision !== revision) throw new Error("Ce repas a changé ou a déjà été cuisiné. Rechargez le planning.");
  const repas = decoderRepas(ligne);
  const maintenantIso = iso(maintenant);

  const reservations = await db.getAllAsync<{ id: string }>("SELECT id FROM reservations_repas WHERE foyer_id = ? AND repas_id = ?", [foyerId, repasId]);
  const allocations = reservations.length
    ? await db.getAllAsync<{ stock_item_id: string; quantite: number | null }>(
        `SELECT a.stock_item_id, a.quantite FROM allocations_repas a WHERE a.foyer_id = ? AND a.reservation_id IN (${reservations.map(() => "?").join(",")}) ORDER BY a.ordre`,
        [foyerId, ...reservations.map((r) => r.id)],
      )
    : [];

  const dejaVus = new Set<string>();
  for (const a of allocations) {
    const cle = `${a.stock_item_id}|${a.quantite ?? "null"}`;
    if (dejaVus.has(cle)) continue;
    dejaVus.add(cle);
    const lot = await db.getFirstAsync<StockItem>("SELECT * FROM stock_items WHERE id = ? AND foyer_id = ?", [a.stock_item_id, foyerId]);
    if (!lot || lot.statut !== "actif" || lot.deleted_at) continue;
    if (a.quantite !== null && lot.quantite !== null && Number.isFinite(lot.quantite)) {
      const reste = lot.quantite - a.quantite;
      const epsilon = Math.max(lot.quantite, a.quantite) * Number.EPSILON * 16;
      if (reste <= epsilon) {
        await db.runAsync("UPDATE stock_items SET statut = 'consomme', revision = revision + 1, updated_at = ? WHERE id = ? AND foyer_id = ?", [maintenantIso, lot.id, foyerId]);
        await mouvement(db, { foyerId, stockItemId: lot.id, produitId: lot.produit_id, type: "consomme", zoneDepuis: lot.zone });
      } else {
        await db.runAsync("UPDATE stock_items SET quantite = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND foyer_id = ?", [reste, maintenantIso, lot.id, foyerId]);
        await mouvement(db, { foyerId, stockItemId: lot.id, produitId: lot.produit_id, type: "consomme", zoneDepuis: lot.zone });
      }
    } else if (lot.niveau === "ok") {
      await db.runAsync("UPDATE stock_items SET niveau = 'bas', revision = revision + 1, updated_at = ? WHERE id = ? AND foyer_id = ?", [maintenantIso, lot.id, foyerId]);
      await mouvement(db, { foyerId, stockItemId: lot.id, produitId: lot.produit_id, type: "niveau", zoneDepuis: lot.zone, niveauVers: "bas" });
    }
  }

  const r = await db.runAsync("UPDATE repas_planifies SET statut = 'cuisine', revision = revision + 1, updated_at = ? WHERE foyer_id = ? AND id = ? AND revision = ? AND statut = 'prevu'", [maintenantIso, foyerId, repasId, revision]);
  if (!r.changes) throw new Error("Ce repas a changé ou a déjà été cuisiné. Rechargez le planning.");
  await reconcilierReservations(db, foyerId);
  await reconcilierCoursesMenus(db, foyerId);
  return { portionsCongelables: repas.portions ?? 0 };
});

const retourSchema = z.object({
  repasId: z.string().min(1).max(200).nullable().default(null),
  recetteId: z.string().min(1).max(200).nullable().default(null),
  titre: z.string().trim().min(1).max(200),
  avis: avisSchema,
  portionsCongelees: z.number().int().min(0).max(100).default(0),
}).strict();

/**
 * Retour rapide après un repas (aimé / trop long / bof) et, si des portions
 * restent, création d'un plat de secours congelé (batch cooking).
 */
export const enregistrerRetour = commande(async (db: Db, foyerId: string, brut: z.input<typeof retourSchema>, maintenant: Date = new Date()): Promise<{ retourId: string; platSecoursId: string | null }> => {
  const e = retourSchema.parse(brut);
  const maintenantIso = iso(maintenant);
  const retourId = newId();
  await db.runAsync(
    "INSERT INTO retours_repas (id, foyer_id, repas_id, recette_id, titre, avis, portions_congelees, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [retourId, foyerId, e.repasId, e.recetteId, e.titre, e.avis, e.portionsCongelees, maintenantIso],
  );
  let platSecoursId: string | null = null;
  if (e.portionsCongelees > 0) {
    platSecoursId = newId();
    await db.runAsync(
      "INSERT INTO plats_secours (id, foyer_id, titre, portions, repas_id, recette_id, date_congelation, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [platSecoursId, foyerId, e.titre, e.portionsCongelees, e.repasId, e.recetteId, maintenantIso, maintenantIso, maintenantIso],
    );
  }
  return { retourId, platSecoursId };
});

export async function listerRetours(db: Db, foyerId: string): Promise<RetourRepas[]> {
  return db.getAllAsync<RetourRepas>("SELECT * FROM retours_repas WHERE foyer_id = ? ORDER BY created_at DESC, id DESC", [foyerId]);
}

export async function listerPlatsSecours(db: Db, foyerId: string): Promise<PlatSecours[]> {
  return db.getAllAsync<PlatSecours>("SELECT * FROM plats_secours WHERE foyer_id = ? AND deleted_at IS NULL AND portions > 0 ORDER BY date_congelation, id", [foyerId]);
}

/** Sert une portion d'un plat de secours ; la dernière portion retire le plat. */
export const servirPlatSecours = commande(async (db: Db, foyerId: string, id: string, maintenant: Date = new Date()): Promise<number> => {
  const plat = await db.getFirstAsync<PlatSecours>("SELECT * FROM plats_secours WHERE id = ? AND foyer_id = ? AND deleted_at IS NULL", [id, foyerId]);
  if (!plat || plat.portions <= 0) throw new Error("Ce plat de secours n’est plus disponible.");
  const reste = plat.portions - 1;
  const maintenantIso = iso(maintenant);
  await db.runAsync("UPDATE plats_secours SET portions = ?, updated_at = ?, deleted_at = ? WHERE id = ? AND foyer_id = ?", [reste, maintenantIso, reste === 0 ? maintenantIso : null, id, foyerId]);
  return reste;
});

/** Recettes actives avec leurs ingrédients, pour les suggestions de priorité. */
export async function listerCandidatesRecettes(db: Db, foyerId: string): Promise<RecetteCandidate[]> {
  const recettes = await db.getAllAsync<{ id: string; titre: string }>("SELECT id, titre FROM recettes WHERE foyer_id = ? AND deleted_at IS NULL ORDER BY titre_normalise, id", [foyerId]);
  const ingredients = await db.getAllAsync<{ recette_id: string; libelle: string; produit_id: string | null }>(
    "SELECT recette_id, libelle, produit_id FROM recette_ingredients WHERE foyer_id = ? AND deleted_at IS NULL ORDER BY recette_id, ordre",
    [foyerId],
  );
  return recettes.map((r) => ({
    id: r.id,
    titre: r.titre,
    ingredients: ingredients.filter((i) => i.recette_id === r.id).map((i) => ({ libelle: i.libelle, produitId: i.produit_id })),
  }));
}

export { listerStockActif, portionsCongelables };
export type { AvisRepas };
