import { useCallback, useEffect, useRef, useState } from "react";
import { ZodError } from "zod";
import { generationFoyer } from "../../db/client";

export function useOperation(messageValidation = "Vérifiez les champs : nom et portions obligatoires, au moins un ingrédient et une étape, quantités positives et durées en minutes entières.") {
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const verrou = useRef(false); const actif = useRef(true);
  useEffect(() => { actif.current = true; return () => { actif.current = false; }; }, []);
  const executer = useCallback(async (action: (verifier: () => void) => Promise<void>) => {
    if (verrou.current) return;
    const generation = generationFoyer;
    const verifier = () => { if (!actif.current || generation !== generationFoyer) throw new Error("Le contexte a changé. Réouvrez cet écran depuis le foyer actif."); };
    verrou.current = true; setOccupe(true); setErreur(null);
    try { await action(verifier); }
    catch (e) { if (actif.current && generation === generationFoyer) setErreur(e instanceof ZodError ? messageValidation : e instanceof Error ? e.message : "Opération impossible. Votre saisie est conservée."); }
    finally { verrou.current = false; if (actif.current) setOccupe(false); }
  }, [messageValidation]);
  return { occupe, erreur, executer };
}
