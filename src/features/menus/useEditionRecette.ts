import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { generationFoyer, getDatabasePourFoyer } from "../../db/client";
import type { Db } from "../../db/driver";
import { abandonnerBrouillonRecette, lireBrouillonRecette, lireRecette, sauverBrouillonRecette, sauverRecette } from "../../db/repositories/recettes";
import { creerEdition, editionRecetteSchema, validerEdition, type EditionRecette } from "./edition";

export function useEditionRecette(foyerId: string, id: string | undefined, signaler: (texte: string) => void) {
  const [edition, setEdition] = useState<EditionRecette>(() => creerEdition());
  const [reprise, setReprise] = useState<EditionRecette | null>(null);
  const [brouillonTrouve, setBrouillonTrouve] = useState(false);
  const [pret, setPret] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(0);
  const contexte = useRef<{ db: Db; foyerId: string; cle: string } | null>(null);
  const courant = useRef(edition);
  const autorise = useRef(false);
  const aChange = useRef(false);
  const modifier = useCallback((valeur: EditionRecette | ((precedente: EditionRecette) => EditionRecette)) => { const suivante = typeof valeur === "function" ? valeur(courant.current) : valeur; courant.current = suivante; aChange.current = true; setEdition(suivante); }, []);
  const flush = useCallback(async () => {
    const c = contexte.current; const valeur = courant.current;
    if (autorise.current && aChange.current && c && valeur) await sauverBrouillonRecette(c.db, c.foyerId, c.cle, valeur);
  }, []);
  useEffect(() => {
    let actif = true;
    autorise.current = false; contexte.current = null;
    const generation = generationFoyer;
    void getDatabasePourFoyer(foyerId).then(async ({ db }) => {
      const recette = id ? await lireRecette(db, foyerId, id) : undefined;
      if (id && !recette) throw new Error("Cette recette est introuvable ou archivée.");
      const brouillon = await lireBrouillonRecette<unknown>(db, foyerId, id ?? "nouvelle");
      if (!actif || generation !== generationFoyer) return;
      contexte.current = { db, foyerId, cle: id ?? "nouvelle" };
      modifier(creerEdition(recette ?? undefined, recette?.revision ?? null));
      aChange.current = false;
      setBrouillonTrouve(Boolean(brouillon));
      if (brouillon) setReprise(editionRecetteSchema.parse(brouillon));
      else autorise.current = true;
    }).catch((e) => { if (actif) setErreur(e instanceof Error ? e.message : "Lecture de la recette impossible."); }).finally(() => { if (actif) setPret(true); });
    return () => { actif = false; void flush().catch(() => signaler("Le dernier brouillon de recette n’a pas pu être enregistré. Rouvrez la recette pour vérifier.")); };
  }, [foyerId, id, chargement, modifier, flush, signaler]);
  useEffect(() => {
    if (!pret || reprise) return;
    let actif = true;
    const timer = setTimeout(() => { void flush().catch(() => { if (actif) setErreur("Brouillon non enregistré. Gardez cet écran ouvert et réessayez."); }); }, 300);
    return () => { actif = false; clearTimeout(timer); };
  }, [edition, pret, reprise, flush]);
  useEffect(() => {
    const abonnement = AppState.addEventListener("change", (etat) => { if (etat !== "active") void flush().catch(() => signaler("Le brouillon de recette n’a pas pu être enregistré.")); });
    return () => abonnement.remove();
  }, [flush, signaler]);
  const reprendre = () => { if (reprise) { modifier(reprise); setReprise(null); autorise.current = true; } };
  const abandonner = async () => {
    const { db } = await getDatabasePourFoyer(foyerId);
    autorise.current = false;
    await abandonnerBrouillonRecette(db, foyerId, id ?? "nouvelle");
    setPret(false); setReprise(null); setErreur(null); setChargement((v) => v + 1);
  };
  const enregistrer = async () => {
    if (!autorise.current || reprise) throw new Error("Reprenez ou abandonnez le brouillon avant d’enregistrer.");
    const valeur = validerEdition(courant.current ?? edition);
    await flush();
    const { db } = await getDatabasePourFoyer(foyerId);
    if (id && edition.revision === null) throw new Error("Rechargez la recette avant de l’enregistrer.");
    const sauvegarde = await sauverRecette(db, foyerId, valeur, id ? { id, revision: edition.revision! } : undefined);
    autorise.current = false;
    return sauvegarde;
  };
  return { edition, modifier, pret, reprise, brouillonTrouve, reprendre, abandonner, enregistrer, flush, erreur };
}
