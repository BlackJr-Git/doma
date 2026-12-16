import type { Db } from "../../db/driver";
import { marquerAcheteApresTicket } from "../../db/repositories/courses";
import { normaliserNom, upsertProduit } from "../../db/repositories/produits";
import { entrerLot, fusionnerLot } from "../../db/repositories/stock";
import type { Zone } from "../../db/types";

/** Fusion possible avec un lot créé par un cochage récent (brief §9 : doublons avec le ticket). */
export interface FusionTicket {
  lotId: string;
  libelle: string;
  heures: number;
}

/** Une ligne du ticket, après passage au moteur IA et éventuelles retouches dans l'écran de validation. */
export interface LigneTicket {
  id: string;
  nom: string;
  quantite?: number | null;
  unite?: string | null;
  note?: string | null;
  portions?: number | null;
  zoneSuggeree: Zone;
  /** Si renseigné, la validation additionne l'achat au lot existant au lieu d'en créer un second. */
  fusion?: FusionTicket | null;
}

const DUREE_DEFAUT: Record<Zone, number> = { frigo: 7, congelateur: 180, placard: 365 };

interface LigneFusionRow {
  lot_id: string;
  date_coche: string;
  nom: string;
}

/**
 * Cherche un article coché au magasin dans les dernières heures pour ce nom de
 * produit. Retourne le lot créé par ce cochage, pour proposer la fusion.
 */
export async function trouverFusionTicket(
  db: Db,
  foyerId: string,
  nom: string,
  heures = 6,
  maintenant: Date = new Date(),
): Promise<FusionTicket | null> {
  const produit = await db.getFirstAsync<{ id: string; nom: string }>(
    "SELECT id, nom FROM produits WHERE foyer_id = ? AND nom_normalise = ? AND deleted_at IS NULL",
    [foyerId, normaliserNom(nom)],
  );
  if (!produit) return null;

  const depuis = new Date(maintenant.getTime() - heures * 3600 * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const row = await db.getFirstAsync<LigneFusionRow>(
    `SELECT p.valeur AS lot_id, l.date_coche AS date_coche, pr.nom AS nom
     FROM liste_courses l
     JOIN parametres p ON p.foyer_id = l.foyer_id AND p.cle = 'liste_lot:' || l.id
     JOIN stock_items s ON s.id = p.valeur AND s.deleted_at IS NULL AND s.statut = 'actif'
     JOIN produits pr ON pr.id = l.produit_id
     WHERE l.foyer_id = ? AND l.produit_id = ? AND l.coche = 1 AND l.ajoute_au_stock = 1
       AND l.deleted_at IS NULL AND l.date_coche IS NOT NULL AND l.date_coche >= ?
     ORDER BY l.date_coche DESC
     LIMIT 1`,
    [foyerId, produit.id, depuis],
  );
  if (!row) return null;

  const heuresEcoulees = Math.max(0, (maintenant.getTime() - new Date(row.date_coche).getTime()) / 3600000);
  return { lotId: row.lot_id, libelle: row.nom, heures: heuresEcoulees };
}

/**
 * Validation d'un ticket (brief §9) : chaque ligne crée (ou réutilise) le
 * produit du catalogue, entre un lot dans la zone validée avec la source
 * « ticket » et un mouvement, puis solde l'article correspondant s'il était
 * encore sur la liste de courses. Si une fusion est demandée, l'achat est
 * ajouté au lot déjà créé par un cochage récent.
 */
export async function validerTicket(db: Db, foyerId: string, lignes: LigneTicket[]): Promise<number> {
  for (const l of lignes) {
    if (l.fusion?.lotId) {
      const produit = await db.getFirstAsync<{ id: string }>(
        "SELECT id FROM produits WHERE foyer_id = ? AND nom_normalise = ? AND deleted_at IS NULL",
        [foyerId, normaliserNom(l.nom)],
      );
      await fusionnerLot(db, l.fusion.lotId, { quantite: l.quantite ?? null, unite: l.unite ?? null, source: "ticket" });
      if (produit) await marquerAcheteApresTicket(db, foyerId, produit.id);
      continue;
    }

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
