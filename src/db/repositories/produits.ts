import type { Db } from "../driver";
import type { Produit, TypeProduit, Zone } from "../types";
import { newId } from "../../lib/uuid";

export interface ProduitInput {
  nom: string;
  categorie?: string | null;
  type?: TypeProduit;
  rayonId?: string | null;
  magasinPrefere?: "supermarche" | "marche" | null;
  zoneConseillee?: Zone;
  dureeFrigoJ?: number | null;
  dureeCongelateurJ?: number | null;
  dureePlacardJ?: number | null;
  dureeOuvertJ?: number | null;
  uniteDefaut?: string | null;
  conseilConservation?: string | null;
}

/** minuscules sans accents, pour la recherche et l'unicité par foyer */
export function normaliserNom(nom: string): string {
  return nom
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

export async function getProduit(db: Db, id: string): Promise<Produit | null> {
  return db.getFirstAsync<Produit>("SELECT * FROM produits WHERE id = ? AND deleted_at IS NULL", [id]);
}

export async function listProduits(db: Db, foyerId: string): Promise<Produit[]> {
  return db.getAllAsync<Produit>(
    "SELECT * FROM produits WHERE foyer_id = ? AND deleted_at IS NULL ORDER BY nom_normalise",
    [foyerId],
  );
}

/**
 * Règle « Catalogue » (brief §9) : avant de créer un produit, chercher par
 * nom normalisé. L'IA reçoit la liste des noms connus pour les réutiliser.
 */
export async function upsertProduit(db: Db, foyerId: string, input: ProduitInput): Promise<string> {
  const nomNormalise = normaliserNom(input.nom);

  const existing = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM produits WHERE foyer_id = ? AND nom_normalise = ? AND deleted_at IS NULL",
    [foyerId, nomNormalise],
  );
  if (existing) return existing.id;

  const id = newId();
  await db.runAsync(
    `INSERT INTO produits (
      id, foyer_id, nom, nom_normalise, categorie, type, rayon_id, magasin_prefere,
      zone_conseillee, duree_vie_frigo_j, duree_vie_congelateur_j, duree_vie_placard_j,
      duree_vie_ouvert_j, unite_defaut, conseil_conservation
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      foyerId,
      input.nom,
      nomNormalise,
      input.categorie ?? null,
      input.type ?? "alimentaire",
      input.rayonId ?? null,
      input.magasinPrefere ?? null,
      input.zoneConseillee ?? "frigo",
      input.dureeFrigoJ ?? null,
      input.dureeCongelateurJ ?? null,
      input.dureePlacardJ ?? null,
      input.dureeOuvertJ ?? null,
      input.uniteDefaut ?? null,
      input.conseilConservation ?? null,
    ],
  );

  return id;
}
