import type { Db } from "./driver";
import { iso } from "./rules/peremption";
import { autoCompleterListe, ajouterListeFond, ajouterArticle } from "./repositories/courses";
import { getRayons } from "./repositories/foyer";
import { upsertProduit } from "./repositories/produits";
import { changerNiveau, entrerLot, listerStockActif } from "./repositories/stock";

const JOUR = 24 * 3600 * 1000;

/**
 * Jeu de données de démonstration (premier lancement uniquement).
 * Il illustre la boucle : stock → alerte péremption → liste de fond → liste auto.
 */
export async function seedDemo(db: Db, foyerId: string): Promise<void> {
  const stock = await listerStockActif(db, foyerId);
  if (stock.length > 0) return;

  const rayons = await getRayons(db, foyerId);
  const rayonId = (nom: string) => rayons.find((r) => r.nom === nom)?.id ?? null;

  const maintenant = new Date();
  const ilYA = (jours: number) => new Date(maintenant.getTime() - jours * JOUR);

  // --- Catalogue -----------------------------------------------------------
  const lait = await upsertProduit(db, foyerId, {
    nom: "Lait",
    categorie: "laitage",
    rayonId: rayonId("Frais"),
    zoneConseillee: "frigo",
    dureeFrigoJ: 5,
    dureeOuvertJ: 3,
    uniteDefaut: "L",
    conseilConservation: "Garder au frigo ; à consommer dans les 3 jours une fois ouvert.",
  });
  const oeufs = await upsertProduit(db, foyerId, {
    nom: "Œufs",
    categorie: "œufs",
    rayonId: rayonId("Frais"),
    zoneConseillee: "frigo",
    dureeFrigoJ: 21,
    uniteDefaut: "pièce",
  });
  const tomates = await upsertProduit(db, foyerId, {
    nom: "Tomates",
    categorie: "légume",
    rayonId: rayonId("Fruits et légumes"),
    zoneConseillee: "frigo",
    dureeFrigoJ: 5,
    uniteDefaut: "pièce",
  });
  const poulet = await upsertProduit(db, foyerId, {
    nom: "Poulet fermier",
    categorie: "viande",
    rayonId: rayonId("Viandes et poissons"),
    zoneConseillee: "congelateur",
    dureeFrigoJ: 2,
    dureeCongelateurJ: 270,
    uniteDefaut: "kg",
    conseilConservation: "Garder une portion au frigo, congeler le reste en portions.",
  });
  const pates = await upsertProduit(db, foyerId, {
    nom: "Pâtes",
    categorie: "féculent",
    rayonId: rayonId("Épicerie"),
    zoneConseillee: "placard",
    dureePlacardJ: 365,
    uniteDefaut: "paquet",
  });
  const epinards = await upsertProduit(db, foyerId, {
    nom: "Épinards",
    categorie: "légume",
    rayonId: rayonId("Fruits et légumes"),
    zoneConseillee: "frigo",
    dureeFrigoJ: 3,
    dureeCongelateurJ: 240,
    uniteDefaut: "botte",
  });
  const fromage = await upsertProduit(db, foyerId, {
    nom: "Fromage",
    categorie: "laitage",
    rayonId: rayonId("Frais"),
    zoneConseillee: "frigo",
    dureeFrigoJ: 15,
    dureeOuvertJ: 5,
    uniteDefaut: "pièce",
  });

  // --- Stock ---------------------------------------------------------------
  await entrerLot(db, { foyerId, produitId: poulet, zone: "frigo", quantite: 1, unite: "kg", dateEntree: iso(ilYA(1)) });
  await entrerLot(db, { foyerId, produitId: tomates, zone: "frigo", quantite: 6, unite: "pièce", dateEntree: iso(ilYA(2)) });
  await entrerLot(db, { foyerId, produitId: epinards, zone: "frigo", quantite: 1, unite: "botte", dateEntree: iso(ilYA(1)) });
  const lotLait = await entrerLot(db, { foyerId, produitId: lait, zone: "frigo", quantite: 1, unite: "L", dateEntree: iso(ilYA(1)) });
  await entrerLot(db, { foyerId, produitId: pates, zone: "placard", quantite: 2, unite: "paquet", dateEntree: iso(ilYA(10)) });
  const lotFromage = await entrerLot(db, { foyerId, produitId: fromage, zone: "frigo", quantite: 1, unite: "pièce", dateEntree: iso(ilYA(2)) });
  await entrerLot(db, { foyerId, produitId: oeufs, zone: "frigo", quantite: 4, unite: "pièce", dateEntree: iso(ilYA(3)) });

  // Niveau « bas » sur le lait et le fromage, pour déclencher la liste automatique.
  await changerNiveau(db, lotLait, "bas");
  await changerNiveau(db, lotFromage, "bas");

  // --- Liste de fond + liste de courses ------------------------------------
  await ajouterListeFond(db, foyerId, lait, "bas");
  await ajouterListeFond(db, foyerId, oeufs, "epuise");
  await ajouterListeFond(db, foyerId, pates, "bas");

  await autoCompleterListe(db, foyerId);

  // Un article libre, pas encore rattaché à un produit connu.
  await ajouterArticle(db, { foyerId, libelleLibre: "Pain", quantite: 1, unite: "pièce", magasin: "marche" });
}
