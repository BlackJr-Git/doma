export type Zone = "frigo" | "congelateur" | "placard";
export type Niveau = "ok" | "bas" | "epuise";
export type TypeProduit = "alimentaire" | "menager";
export type SourceStock = "ticket" | "dictee" | "assistant" | "liste" | "manuel";
export type StatutStock = "actif" | "consomme" | "jete";
export type TypeMouvement = "entree" | "consomme" | "jete" | "transfert" | "niveau";
export type RaisonListe = "fond" | "epuise" | "manuel" | "assistant" | "menu";

export interface Produit {
  id: string;
  foyer_id: string;
  nom: string;
  nom_normalise: string;
  categorie: string | null;
  type: TypeProduit;
  rayon_id: string | null;
  magasin_prefere: "supermarche" | "marche" | null;
  zone_conseillee: Zone;
  duree_vie_frigo_j: number | null;
  duree_vie_congelateur_j: number | null;
  duree_vie_placard_j: number | null;
  duree_vie_ouvert_j: number | null;
  unite_defaut: string | null;
  conseil_conservation: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface StockItem {
  id: string;
  liste_course_id?: string | null;
  revision?: number;
  date_peremption_connue?: string | null;
  foyer_id: string;
  produit_id: string;
  zone: Zone;
  niveau: Niveau;
  quantite: number | null;
  unite: string | null;
  portions: number | null;
  date_entree: string;
  date_ouverture: string | null;
  date_congelation: string | null;
  date_peremption_estimee: string | null;
  source: SourceStock;
  statut: StatutStock;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface StockActif extends StockItem {
  nom: string;
  duree_vie_congelateur_j?: number | null;
  categorie: string | null;
  type: TypeProduit;
}

export interface ListeCourse {
  id: string;
  foyer_id: string;
  produit_id: string | null;
  libelle_libre: string | null;
  quantite: number | null;
  unite: string | null;
  magasin: "supermarche" | "marche" | null;
  raison: RaisonListe;
  coche: number;
  date_coche: string | null;
  ajoute_au_stock: number;
  libelle: string;
  rayon: string | null;
  ordre_rayon: number;
  zone_conseillee?: Zone | null;
}

export interface ListeFond {
  id: string;
  foyer_id: string;
  produit_id: string;
  declencheur: "bas" | "epuise";
  quantite_habituelle: number | null;
  unite: string | null;
  actif: number;
}
