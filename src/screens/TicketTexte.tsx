import { useEffect, useState } from "react";
import { FormulaireDefilant } from "../ui/clavier";
import { lirePhotoTicket } from "../features/ticket/ocr";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import type { BrouillonTicket } from "../db/repositories/brouillons";
import { Bouton } from "../ui/formulaires";
import { EnteteRetour } from "../ui/composants";
import { C, F, R, S, T } from "../ui/theme";

interface Props {
  brouillon: BrouillonTicket | null;
  onReprendre: () => void;
  onAbandonner: () => Promise<void>;
  onTexte: (texte: string, magasin: "supermarche" | "marche") => void;
  onFlush: () => Promise<void>;
  iaDisponible: boolean;
  onRetour: () => void;
  /** Analyse le texte du ticket ; retourne un message d'erreur ou null si l'écran de validation est ouvert. */
  onAnalyser: (texte: string, magasin: "supermarche" | "marche") => Promise<string | null>;
}

/**
 * Entrée du ticket. La photo (OCR) n'étant pas encore branchée, l'utilisateur
 * colle le texte de son ticket de caisse : c'est ce texte réel qui part au
 * moteur IA, puis à l'écran de validation.
 */
export function TicketTexteScreen({ brouillon, onReprendre, onAbandonner, onTexte, onFlush, iaDisponible, onRetour, onAnalyser }: Props) {
  const [texte, setTexte] = useState(brouillon?.texte ?? "");
  const [magasin, setMagasin] = useState<"supermarche" | "marche">(brouillon?.magasin ?? "supermarche");
  useEffect(() => { onTexte(texte, magasin); }, [texte, magasin, onTexte]);
  useEffect(() => () => { void onFlush().catch(() => undefined); }, [onFlush]);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const photo = async (source: "camera" | "photos") => {
    if (enCours) return;
    setErreur(null); setEnCours(true);
    try { const reconnu = await lirePhotoTicket(source); if (reconnu) setTexte(reconnu); }
    catch (e) { setErreur(e instanceof Error ? e.message : "Lecture impossible."); }
    finally { setEnCours(false); }
  };

  const analyser = async () => {
    const contenu = texte.trim();
    if (!contenu || enCours) return;
    setErreur(null);
    setEnCours(true);
    try {
      const message = await onAnalyser(contenu, magasin);
      if (message) setErreur(message);
    } finally {
      setEnCours(false);
    }
  };

  if (brouillon?.etape === "validation") return <View style={{ flex: 1 }}><EnteteRetour titre="Ticket en cours" onRetour={onRetour} /><FormulaireDefilant contentContainerStyle={{ padding: S.page, gap: S.lg }}><Text style={T.headline}>Votre ticket vous attend</Text><Text style={T.bodyVariant}>{brouillon.lignes.length} articles et leurs corrections sont conservés sur cet appareil. Aucun nouvel import ne sera lancé automatiquement.</Text><Bouton texte="Reprendre la validation" onPress={onReprendre} /><Bouton texte="Abandonner ce brouillon" secondaire onPress={() => void onAbandonner().then(() => setTexte("")).catch((e) => setErreur(e instanceof Error ? e.message : "Abandon impossible."))} />{erreur ? <Text accessibilityRole="alert" style={T.bodyVariant}>{erreur}</Text> : null}</FormulaireDefilant></View>;
  return (
    <View style={{ flex: 1 }}>
      <EnteteRetour titre="Photo du ticket" droite="Texte" onRetour={onRetour} />
      <FormulaireDefilant contentContainerStyle={st.contenu} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={{ gap: S.xs }}>
          <Text style={T.display}>Votre ticket de courses</Text>
          <Text style={T.bodyVariant}>La photo est lue sur votre téléphone. Seul le texte reconnu est envoyé à l’assistant. Vérifiez-le si besoin, puis validez les articles avant de les ranger.</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: S.sm }}>
            <Pressable disabled={enCours} onPress={() => void photo("camera")} style={st.bouton}><Text style={[T.labelLg, { color: C.onPrimary }]}>Photographier</Text></Pressable>
            <Pressable disabled={enCours} onPress={() => void photo("photos")} style={st.bouton}><Text style={[T.labelLg, { color: C.onPrimary }]}>Importer une photo</Text></Pressable>
          </View>
          <Text style={T.labelMd}>Vous pouvez aussi coller ou saisir le texte ci-dessous.</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>{(["supermarche", "marche"] as const).map((m) => <Pressable key={m} accessibilityRole="radio" accessibilityState={{ checked: magasin === m }} onPress={() => setMagasin(m)} style={{ padding: 12, borderWidth: 1, borderRadius: 12, borderColor: magasin === m ? C.primary : C.outlineVariant }}><Text style={T.labelLg}>{m === "marche" ? "Marché" : "Supermarché"}{magasin === m ? " · sélectionné" : ""}</Text></Pressable>)}</View>
        </View>

        {!iaDisponible ? (
          <Text style={[T.labelMd, { color: C.warning }]}>
            Connectez-vous dans les paramètres pour analyser le texte avec l’IA.
          </Text>
        ) : null}

        <TextInput
          value={texte}
          onChangeText={setTexte}
          placeholder={"SUPERMARCHE\nLAIT DEMI-ECREM 1L   1,25\nOEUFS x6   1,80\nTOTAL   3,05"}
          placeholderTextColor={C.onSurfaceVariant}
          style={st.zone}
          multiline
          textAlignVertical="top"
          autoCapitalize="characters"
          editable={!enCours}
        />

        {erreur ? <Text style={[T.bodyVariant, { color: C.error }]}>{erreur}</Text> : null}

        <Pressable
          onPress={() => void analyser()}
          disabled={!texte.trim() || enCours}
          style={[st.bouton, (!texte.trim() || enCours) && { opacity: 0.55 }]}
        >
          {enCours ? (
            <ActivityIndicator color={C.onPrimary} />
          ) : (
            <Text style={[T.labelLg, { color: C.onPrimary }]}>Analyser le ticket</Text>
          )}
        </Pressable>

        <Text style={T.labelMd}>
          Le texte et les corrections sont conservés en brouillon sur cet appareil. Aucun article n’entre en stock avant votre validation.
        </Text>
      </FormulaireDefilant>
    </View>
  );
}

const st = StyleSheet.create({
  contenu: { paddingHorizontal: S.page, paddingTop: S.lg, paddingBottom: S.xl, gap: S.lg },
  zone: {
    minHeight: 190,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    borderRadius: R.md,
    padding: S.md,
    fontFamily: F.mono,
    fontSize: 13,
    lineHeight: 20,
    color: C.onSurface,
    backgroundColor: C.surfaceLowest,
  },
  bouton: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 46,
    borderRadius: R.md,
    backgroundColor: C.primary,
  },
});
