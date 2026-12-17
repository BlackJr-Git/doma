import type { ProduitInput } from "../../db/repositories/produits";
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
  confiance?: number;
  nom: string;
  quantite?: number | null;
  unite?: string | null;
  note?: string | null;
  portions?: number | null;
  portionsFrigo?: number;
  produit?: Omit<ProduitInput, "nom" | "zoneConseillee">;
  correctionsProduit?: Partial<Omit<ProduitInput, "nom">>;
  zoneSuggeree: Zone;
  /** Si renseigné, la validation additionne l'achat au lot existant au lieu d'en créer un second. */
  fusion?: FusionTicket | null;
}

/**
 * Cherche un article coché au magasin dans les dernières heures pour ce nom de
 * produit. Retourne le lot créé par ce cochage, pour proposer la fusion.
 */
export { trouverFusionTicket } from "../../db/repositories/ticket";

/**
 * Validation d'un ticket (brief §9) : chaque ligne crée (ou réutilise) le
 * produit du catalogue, entre un lot dans la zone validée avec la source
 * « ticket » et un mouvement, puis solde l'article correspondant s'il était
 * encore sur la liste de courses. Si une fusion est demandée, l'achat est
 * ajouté au lot déjà créé par un cochage récent.
 */
export { validerTicket } from "../../db/repositories/ticket";
