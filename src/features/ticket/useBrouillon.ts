import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { getDatabase } from "../../db/client";
import { lireBrouillon, sauverBrouillon, type BrouillonTicket } from "../../db/repositories/brouillons";

export function useBrouillon(foyerId: string) {
  const [etat, setEtat] = useState<{ foyerId: string; valeur: BrouillonTicket | null }>({ foyerId: "", valeur: null });
  const [erreur, setErreur] = useState<string | null>(null);
  const prochainRef = useRef<{ foyerId: string; valeur: BrouillonTicket | null } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flush = useCallback(async () => {
    clearTimeout(timerRef.current);
    const prochain = prochainRef.current;
    if (!prochain) return;
    prochainRef.current = null;
    try { const { db } = await getDatabase(); await sauverBrouillon(db, prochain.foyerId, prochain.valeur); setErreur(null); }
    catch (e) { if (!prochainRef.current) prochainRef.current = prochain; setErreur("Le brouillon n’a pas pu être enregistré. Gardez cet écran ouvert et réessayez."); throw e; }
  }, []);
  useEffect(() => {
    if (!foyerId) return;
    let actif = true;
    void getDatabase().then(({ db }) => lireBrouillon(db, foyerId)).then((valeur) => { if (actif) setEtat({ foyerId, valeur }); }).catch((e) => { if (actif) { setErreur(e instanceof Error ? e.message : "Brouillon inaccessible."); setEtat({ foyerId, valeur: null }); } });
    return () => { actif = false; void flush().catch(() => undefined); };
  }, [foyerId, flush]);
  useEffect(() => { const abonnement = AppState.addEventListener("change", (etat) => { if (etat !== "active") void flush().catch(() => undefined); }); return () => abonnement.remove(); }, [flush]);
  const modifier = useCallback((valeur: BrouillonTicket | null) => {
    const prochain = { foyerId, valeur };
    setEtat(prochain); prochainRef.current = prochain;
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => void flush().catch(() => undefined), 250);
  }, [foyerId, flush]);
  const terminer = useCallback(() => { clearTimeout(timerRef.current); prochainRef.current = null; setEtat({ foyerId, valeur: null }); }, [foyerId]);
  return { brouillon: etat.foyerId === foyerId ? etat.valeur : null, pret: etat.foyerId === foyerId, erreurBrouillon: erreur, modifierBrouillon: modifier, flushBrouillon: flush, terminerBrouillon: terminer };
}
