import type { Db } from "../driver";
import { commande } from "../transaction";
import type { Produit, TypeProduit, Zone } from "../types";
import { newId } from "../../lib/uuid";

export const modifierProduit = commande(async (db: Db, foyerId: string, id: string, input: Partial<ProduitInput>) => {
  const produit = await getProduit(db, id);
  if (!produit || produit.foyer_id !== foyerId) throw new Error("Produit introuvable.");
  const champs = {
    nom: "nom", categorie: "categorie", type: "type", rayonId: "rayon_id", magasinPrefere: "magasin_prefere",
    zoneConseillee: "zone_conseillee", dureeFrigoJ: "duree_vie_frigo_j", dureeCongelateurJ: "duree_vie_congelateur_j",
    dureePlacardJ: "duree_vie_placard_j", dureeOuvertJ: "duree_vie_ouvert_j", uniteDefaut: "unite_defaut", conseilConservation: "conseil_conservation",
  } as const;
  for (const cle of Object.keys(champs) as (keyof typeof champs)[]) {
    const valeur = input[cle];
    if (valeur === undefined) continue;
    if (cle.startsWith("duree") && valeur != null && (typeof valeur !== "number" || !Number.isInteger(valeur) || valeur <= 0)) throw new Error("Les durées doivent être des jours entiers positifs.");
    if (cle === "nom") {
      if (!normaliserNom(String(valeur))) throw new Error("Nom obligatoire.");
      await db.runAsync("UPDATE produits SET nom_normalise = ? WHERE id = ?", [normaliserNom(String(valeur)), id]);
    }
    await db.runAsync(`UPDATE produits SET ${champs[cle]} = ?, updated_at = ? WHERE id = ?`, [valeur ?? null, new Date().toISOString(), id]);
  }
});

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
export const upsertProduit = commande(upsertProduitInterne);
async function upsertProduitInterne(db: Db, foyerId: string, input: ProduitInput): Promise<string> {
  const nomNormalise = normaliserNom(input.nom);
  if (!nomNormalise || nomNormalise.length > 200) throw new Error("Indiquez un nom de produit de 1 à 200 caractères.");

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
