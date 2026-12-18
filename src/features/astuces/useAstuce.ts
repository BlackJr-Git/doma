import { useCallback, useEffect, useRef, useState } from "react";
import { getDatabasePourFoyer } from "../../db/client";
import { atomique } from "../../db/transaction";
import {
  enregistrerAstuce,
  lireDerniereAstuce,
  listerAstucesRecentes,
  type Astuce,
} from "../../db/repositories/astuces";
import { astuceEstPerimee } from "../../db/rules/astuces";
import { demanderAstuce } from "../ai/client";

/**
 * Astuce du foyer générée par IA et renouvelée périodiquement (une fois par jour).
 * La dernière astuce est lue depuis SQLite et reste affichée hors ligne ; une nouvelle
 * est demandée en arrière-plan quand la période est écoulée (ou à la demande).
 */
export function useAstuce(
  foyerId: string,
  iaDisponible: boolean,
  construireContexte: () => Record<string, unknown>,
) {
  const [astuce, setAstuce] = useState<Astuce | null>(null);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const enCours = useRef(false);
  const contexteRef = useRef(construireContexte);
  useEffect(() => {
    contexteRef.current = construireContexte;
  }, [construireContexte]);

  const generer = useCallback(async () => {
    if (enCours.current) return;
    enCours.current = true;
    setChargement(true);
    setErreur(null);
    try {
      const { db } = await getDatabasePourFoyer(foyerId);
      const recentes = await listerAstucesRecentes(db, foyerId, 5);
      const reponse = await demanderAstuce({ ...contexteRef.current(), astuces_recentes: recentes });
      const enregistree = await atomique(db, (tx) => enregistrerAstuce(tx, foyerId, reponse));
      setAstuce(enregistree);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Astuce indisponible pour le moment.");
    } finally {
      enCours.current = false;
      setChargement(false);
    }
  }, [foyerId]);

  const charger = useCallback(async () => {
    let derniere: Astuce | null = null;
    try {
      const { db } = await getDatabasePourFoyer(foyerId);
      derniere = await lireDerniereAstuce(db, foyerId);
      setAstuce(derniere);
    } catch {
      // Base momentanément indisponible : on réessaiera au prochain affichage.
    }
    if (iaDisponible && astuceEstPerimee(derniere?.creeLe)) void generer();
  }, [foyerId, iaDisponible, generer]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void charger();
  }, [charger]);

  return { astuce, chargement, erreur, rafraichir: generer };
}
