import type { Db } from "../../db/driver";
import { marquerAcheteApresTicket } from "../../db/repositories/courses";
import { upsertProduit } from "../../db/repositories/produits";
import { entrerLot } from "../../db/repositories/stock";
import type { Zone } from "../../db/types";

/** Une ligne du ticket, après passage au moteur IA et éventuelles retouches dans l'écran de validation. */
export interface LigneTicket {
  id: string;
  nom: string;
  quantite?: number | null;
  unite?: string | null;
  note?: string | null;
  portions?: number | null;
  zoneSuggeree: Zone;
}

const DUREE_DEFAUT: Record<Zone, number> = { frigo: 7, congelateur: 180, placard: 365 };

/**
 * Validation d'un ticket (brief §9) : chaque ligne crée (ou réutilise) le
 * produit du catalogue, entre un lot dans la zone validée avec la source
 * « ticket » et un mouvement, puis solde l'article correspondant s'il était
 * encore sur la liste de courses.
 */
export async function validerTicket(db: Db, foyerId: string, lignes: LigneTicket[]): Promise<number> {
  for (const l of lignes) {
    const produitId = await upsertProduit(db, foyerId, {
      nom: l.nom,
      zoneConseillee: l.zoneSuggeree,
      dureeFrigoJ: l.zoneSuggeree === "frigo" ? DUREE_DEFAUT.frigo : null,
      dureeCongelateurJ: l.zoneSuggeree === "congelateur" ? DUREE_DEFAUT.congelateur : null,
      dureePlacardJ: l.zoneSuggeree === "placard" ? DUREE_DEFAUT.placard : null,
      uniteDefaut: l.unite ?? null,
    });
    await entrerLot(db, {
      foyerId,
      produitId,
      zone: l.zoneSuggeree,
      quantite: l.quantite ?? null,
      unite: l.unite ?? null,
      portions: l.portions ?? null,
      source: "ticket",
    });
    await marquerAcheteApresTicket(db, foyerId, produitId);
  }
  return lignes.length;
}
