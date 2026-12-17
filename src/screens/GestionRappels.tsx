import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { calculerRappels, prochainHoraireAutorise } from "../db/rules/rappels";
import type { ExceptionRappel } from "../db/repositories/rappels";
import type { Preferences } from "../db/repositories/parametres";
import type { ListeCourse, StockActif } from "../db/types";
import { inspecterNotifications } from "../features/notifications";
import { Bouton, MessageErreur } from "../ui/formulaires";
import { S, T } from "../ui/theme";

export function GestionRappels({ stock, liste, preferences, exceptions, onException }: { stock: StockActif[]; liste: ListeCourse[]; preferences: Preferences; exceptions: ExceptionRappel[]; onException: (e: ExceptionRappel) => Promise<void> }) {
  const [statut, setStatut] = useState<Awaited<ReturnType<typeof inspecterNotifications>> | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [revision, setRevision] = useState(0);
  const [maintenant, setMaintenant] = useState(() => new Date());
  const verrouRef = useRef(false);
  useEffect(() => { let actif = true; void inspecterNotifications().then((s) => { if (actif) { setStatut(s); setMaintenant(new Date()); } }).catch(() => { if (actif) setErreur("Impossible de vérifier la programmation sur l’appareil."); }); return () => { actif = false; }; }, [preferences, exceptions, revision]);
  const prochain = calculerRappels(stock, liste, preferences, maintenant, null, exceptions)[0];
  const type = prochain?.cle.startsWith("peremption:") ? "peremption" : "controle";
  const appliquer = async (e: ExceptionRappel) => {
    if (verrouRef.current) return;
    verrouRef.current = true; setOccupe(true); setErreur(null);
    try { await onException(e); setRevision((v) => v + 1); }
    catch (e) { setErreur(e instanceof Error ? e.message : "Le rappel n’a pas été modifié."); }
    finally { verrouRef.current = false; setOccupe(false); }
  };
  return <View style={{ gap: S.md }}><Text style={T.headline}>Vos prochains rappels</Text>
    <Text style={T.bodyVariant}>{!preferences.notifications ? "Rappels désactivés dans Doma." : statut?.autorisation ?? "Vérification de l’autorisation…"}</Text>
    {prochain ? <View style={{ gap: S.sm }}><Text style={T.titleSm}>{prochain.titre}</Text><Text style={T.bodyVariant}>{prochain.date.toLocaleString("fr-FR")} · {statut?.ids.includes(`doma:${prochain.cle}`) ? "Présent dans la programmation du téléphone" : "Prévu selon vos réglages ; programmation non confirmée"}</Text><Text style={T.bodyVariant}>{prochain.raison}</Text>{prochain.lots.map((id) => <View key={id} style={{ gap: S.xs }}><Text style={T.labelLg}>{stock.find((s) => s.id === id)?.nom ?? "Lot concerné"}</Text><Bouton texte="Me rappeler demain" secondaire disabled={occupe} onPress={() => {
      const date = new Date(); date.setDate(date.getDate() + 1);
      const [h, m] = (type === "peremption" ? preferences.rappelMatin : "18:30").split(":").map(Number); date.setHours(h, m, 0, 0);
      void appliquer({ lotId: id, type, ignore: false, reporteAu: prochainHoraireAutorise(date, preferences).toISOString() });
    }} /><Bouton texte="Ignorer ce rappel pour ce lot" secondaire disabled={occupe} onPress={() => void appliquer({ lotId: id, type, ignore: true, reporteAu: null })} /></View>)}</View> : <Text style={T.bodyVariant}>Aucun rappel prévu avec le stock et les réglages actuels.</Text>}
    {exceptions.filter((e) => e.ignore || (e.reporteAu && Date.parse(e.reporteAu) > maintenant.getTime())).map((e) => <View key={`${e.type}:${e.lotId}`} style={{ gap: S.xs }}><Text style={T.labelMd}>{stock.find((s) => s.id === e.lotId)?.nom ?? "Ancien lot"} · {e.type === "controle" ? "Vérification" : "Péremption"} · {e.ignore ? "ignoré" : `reporté au ${new Date(e.reporteAu!).toLocaleString("fr-FR")}`}</Text><Bouton texte="Réactiver ce rappel" secondaire disabled={occupe} onPress={() => void appliquer({ ...e, ignore: false, reporteAu: null })} /></View>)}
    <Bouton texte="Vérifier la programmation du téléphone" secondaire onPress={() => setRevision((v) => v + 1)} /><MessageErreur texte={erreur} />
  </View>;
}
