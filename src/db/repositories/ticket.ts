import type { Db } from "../driver";
import type { Zone } from "../types";
import { commande } from "../transaction";
import { marquerAcheteApresTicket } from "./courses";
import { modifierProduit, normaliserNom, upsertProduit } from "./produits";
import { entrerLot, rapprocherAchat } from "./stock";
import type { FusionTicket, LigneTicket } from "../../features/ticket/ticket";

export async function trouverFusionTicket(db: Db, foyerId: string, nom: string, heures = 6, maintenant = new Date()): Promise<FusionTicket | null> {
  const depuis = new Date(maintenant.getTime() - heures * 3600000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const candidats = await db.getAllAsync<{ lot_id: string; date_coche: string; nom: string }>(
    `SELECT s.id AS lot_id, l.date_coche, pr.nom FROM liste_courses l
     JOIN stock_items s ON s.liste_course_id = l.id AND s.deleted_at IS NULL AND s.statut = 'actif' AND s.revision = 0
     JOIN produits pr ON pr.id = l.produit_id
     WHERE l.foyer_id = ? AND pr.nom_normalise = ? AND l.coche = 1 AND l.ajoute_au_stock = 1
       AND l.deleted_at IS NULL AND pr.deleted_at IS NULL AND l.date_coche >= ?`,
    [foyerId, normaliserNom(nom), depuis],
  );
  if (candidats.length !== 1) return null;
  const row = candidats[0];
  return { lotId: row.lot_id, libelle: row.nom, heures: Math.max(0, (maintenant.getTime() - new Date(row.date_coche).getTime()) / 3600000) };
}

export const validerTicket = commande(async (db: Db, foyerId: string, lignes: LigneTicket[]): Promise<number> => {
  let nombre = 0;
  for (const l of lignes) {
    if (!l.id || !l.nom.trim()) throw new Error("Article incomplet.");
    if (await db.getFirstAsync("SELECT ligne_id FROM imports_ticket WHERE foyer_id = ? AND ligne_id = ?", [foyerId, l.id])) continue;
    if (l.quantite != null && (!Number.isFinite(l.quantite) || l.quantite <= 0)) throw new Error("La quantité doit être positive.");
    if (l.portions != null && (!Number.isInteger(l.portions) || l.portions <= 0 || l.portions > 100)) throw new Error("Nombre de portions invalide.");
    const frigo = l.portionsFrigo ?? 0;
    if (!Number.isInteger(frigo) || frigo < 0 || (frigo > 0 && (!l.portions || frigo >= l.portions))) throw new Error("La part au frigo doit être inférieure au total des portions.");
    const produitId = await upsertProduit(db, foyerId, {
      ...l.produit, nom: l.nom, zoneConseillee: l.zoneSuggeree,
      uniteDefaut: l.unite ?? null, conseilConservation: l.produit?.conseilConservation ?? l.note ?? null,
    });
    if (l.correctionsProduit) await modifierProduit(db, foyerId, produitId, l.correctionsProduit);
    if (l.fusion?.lotId) {
      if (frigo) throw new Error("Choisissez un lot séparé pour fractionner cet achat.");
      const cible = await db.getFirstAsync<{ produit_id: string }>("SELECT produit_id FROM stock_items WHERE id = ? AND foyer_id = ?", [l.fusion.lotId, foyerId]);
      if (cible?.produit_id !== produitId) throw new Error("Le produit a changé : désactivez le rapprochement.");
      await rapprocherAchat(db, foyerId, l.fusion.lotId, l.quantite ?? null, l.unite ?? null);
    } else {
      const total = l.portions ?? 1;
      const repartition: { zone: Zone; portions: number }[] = frigo > 0
        ? [{ zone: "frigo", portions: frigo }, { zone: "congelateur", portions: total - frigo }]
        : [{ zone: l.zoneSuggeree, portions: total }];
      for (const part of repartition) await entrerLot(db, { foyerId, produitId, zone: part.zone, quantite: l.quantite == null ? null : l.quantite * part.portions / total, unite: l.unite ?? null, portions: l.portions ? part.portions : null, source: "ticket" });
    }
    if (!l.fusion?.lotId) await marquerAcheteApresTicket(db, foyerId, produitId, new Date(), { quantite: l.quantite ?? null, unite: l.unite ?? null });
    await db.runAsync("INSERT INTO imports_ticket (foyer_id, ligne_id, date) VALUES (?, ?, ?)", [foyerId, l.id, new Date().toISOString()]);
    nombre++;
  }
  return nombre;
});
