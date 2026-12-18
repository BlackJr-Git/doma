import { useCallback, useEffect, useState } from "react";
import { generationFoyer, getDatabase } from "../../db/client";
import { atomique } from "../../db/transaction";
import { autoCompleterListe, listerCochesRecents, listerListeFond, listerListeOuverte, type ListerListeFond } from "../../db/repositories/courses";
import { listProduits } from "../../db/repositories/produits";
import { listerBientotPerimes, listerGaspillage, listerStockActif, type Jete } from "../../db/repositories/stock";
import { lirePreferences, listerRayons, preferencesDefaut, type Rayon } from "../../db/repositories/parametres";
import { lireDemarrage, demarrageSchema } from "../../db/repositories/demarrage";
import { lireExceptions, type ExceptionRappel } from "../../db/repositories/rappels";
import { lireOriginesCourses, type OrigineCourses } from "../../db/repositories/originesCourses";
import { chargerPlanning, type Planning } from "../../db/repositories/menus";
import { lireModeMenage, listerTaches } from "../../db/repositories/menage";
import type { ModeMenage } from "../../db/rules/menage";
import type { ListeCourse, Produit, StockActif, TacheMenage } from "../../db/types";

const vide = { originesCourses: {} as Record<string, OrigineCourses[]>, menus: { repas: [], reservations: [], fenetreCourses: null } as Planning, demarrage: demarrageSchema.parse({ termine: true }), exceptions: [] as ExceptionRappel[], foyerId: "", stock: [] as StockActif[], bientot: [] as StockActif[], liste: [] as ListeCourse[], coches: [] as ListeCourse[], fond: [] as ListerListeFond[], catalogue: [] as Produit[], gaspillage: [] as Jete[], preferences: preferencesDefaut, rayons: [] as Rayon[], tachesMenage: [] as TacheMenage[], modeMenage: "normal" as ModeMenage };
export function useDonneesFoyer() {
  const [donnees, setDonnees] = useState(vide);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const rafraichir = useCallback(async () => {
    const { db, foyerId } = await getDatabase();
    const generation = generationFoyer;
    const resultat = await atomique(db, async (tx) => {
      await autoCompleterListe(tx, foyerId);
      const menus = await chargerPlanning(tx, foyerId);
      const [stock, bientot, liste, coches, fond, catalogue, pertes, preferences, rayons, exceptions, demarrage, originesCourses, tachesMenage, modeMenage] = await Promise.all([
        listerStockActif(tx, foyerId), listerBientotPerimes(tx, foyerId), listerListeOuverte(tx, foyerId), listerCochesRecents(tx, foyerId),
        listerListeFond(tx, foyerId), listProduits(tx, foyerId), listerGaspillage(tx, foyerId), lirePreferences(tx, foyerId), listerRayons(tx, foyerId), lireExceptions(tx, foyerId), lireDemarrage(tx, foyerId), lireOriginesCourses(tx, foyerId),
        listerTaches(tx, foyerId), lireModeMenage(tx, foyerId),
      ]);
      return { originesCourses, menus, demarrage, exceptions, foyerId, stock, bientot, liste, coches, fond, catalogue, gaspillage: pertes, preferences, rayons, tachesMenage, modeMenage };
    });
    if (generation === generationFoyer) setDonnees(resultat);
  }, []);
  useEffect(() => {
    void Promise.resolve().then(rafraichir).catch((e) => setErreur(e instanceof Error ? e.message : "Ouverture du foyer impossible.")).finally(() => setChargement(false));
  }, [rafraichir]);
  return { ...donnees, nomsProduits: donnees.catalogue.map((p) => p.nom), chargement, erreur, rafraichir };
}
