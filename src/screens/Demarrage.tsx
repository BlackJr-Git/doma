import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { indispensables, type Demarrage } from "../db/repositories/demarrage";
import { FormulaireDefilant } from "../ui/clavier";
import { Chip } from "../ui/composants";
import { Bouton, MessageErreur } from "../ui/formulaires";
import { S, T } from "../ui/theme";

export type PremiereAction = "manuel" | "dictee" | "ticket" | "restaurer" | "plus-tard";
export function DemarrageScreen({ progression, onProgression, onTerminer }: { progression: Demarrage; onProgression: (etat: Demarrage) => Promise<void>; onTerminer: (selection: string[], action: PremiereAction) => Promise<void> }) {
  const [etat, setEtat] = useState<Demarrage>(progression.termine ? { termine: false, etape: 0, selection: [] } : progression);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const verrouRef = useRef(false);
  const executer = async (action: () => Promise<void>) => {
    if (verrouRef.current) return;
    verrouRef.current = true; setOccupe(true); setErreur(null);
    try { await action(); } catch (e) { setErreur(e instanceof Error ? e.message : "Impossible d’enregistrer votre choix. Réessayez."); }
    finally { verrouRef.current = false; setOccupe(false); }
  };
  const progresser = (suivant: Demarrage) => executer(async () => { await onProgression(suivant); setEtat(suivant); });
  return <FormulaireDefilant contentContainerStyle={{ padding: S.page, paddingTop: S.xl, paddingBottom: 80, gap: S.xl }}>
    <Text style={T.display}>{etat.etape === 0 ? "Un peu moins à penser." : etat.etape === 1 ? "Vos indispensables" : "Par quoi commencer ?"}</Text>
    {etat.etape === 0 ? <><Text style={T.body}>Doma vous aide à retrouver ce qu’il reste, faire les courses et éviter les oublis.</Text><Text style={T.bodyVariant}>Le stock et les courses restent sur ce téléphone et fonctionnent hors ligne. Une connexion ne les sauvegarde pas : pensez à exporter une copie depuis les paramètres.</Text><Text style={T.bodyVariant}>L’IA est facultative. Seul le texte que vous lui confiez est envoyé pour interprétation ; les photos de tickets sont lues sur l’appareil.</Text><Bouton texte="Choisir mes indispensables" disabled={occupe} onPress={() => void progresser({ ...etat, etape: 1 })} /><Bouton texte="J’ai déjà une sauvegarde" secondaire disabled={occupe} onPress={() => void executer(() => onTerminer([], "restaurer"))} /></> : etat.etape === 1 ? <><Text style={T.bodyVariant}>Sélectionnez-en si vous le souhaitez. Ils seront ajoutés à la liste de fond et pourront apparaître dans les courses, jamais directement dans le stock.</Text><View style={{ flexDirection: "row", flexWrap: "wrap", gap: S.sm }}>{indispensables.map((nom) => <Chip key={nom} label={nom} actif={etat.selection.includes(nom)} onPress={() => { if (!occupe) void progresser({ ...etat, selection: etat.selection.includes(nom) ? etat.selection.filter((n) => n !== nom) : [...etat.selection, nom] }); }} />)}</View><Bouton texte={etat.selection.length ? "Continuer avec ma sélection" : "Continuer sans indispensable"} disabled={occupe} onPress={() => void progresser({ ...etat, etape: 2 })} /><Bouton texte="Revenir" secondaire disabled={occupe} onPress={() => void progresser({ ...etat, etape: 0 })} /></> : <><Text style={T.bodyVariant}>Un seul produit suffit pour commencer. Vous pourrez utiliser les autres méthodes ensuite.</Text>{([ ["manuel", "Ajouter un produit à la main"], ["dictee", "Ouvrir la saisie par dictée"], ["ticket", "Importer un ticket"] ] as const).map(([action, texte]) => <Bouton key={action} texte={texte} disabled={occupe} onPress={() => void executer(() => onTerminer(etat.selection, action))} />)}<Bouton texte="Revenir à ma sélection" secondaire disabled={occupe} onPress={() => void progresser({ ...etat, etape: 1 })} /></>}
    <Bouton texte="Passer et explorer mon foyer" secondaire disabled={occupe} onPress={() => void executer(() => onTerminer([], "plus-tard"))} /><MessageErreur texte={erreur} />
  </FormulaireDefilant>;
}
