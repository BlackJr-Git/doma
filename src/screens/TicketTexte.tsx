import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { EnteteRetour } from "../ui/composants";
import { C, F, R, S, T } from "../ui/theme";

interface Props {
  iaDisponible: boolean;
  onRetour: () => void;
  /** Analyse le texte du ticket ; retourne un message d'erreur ou null si l'écran de validation est ouvert. */
  onAnalyser: (texte: string) => Promise<string | null>;
}

/**
 * Entrée du ticket. La photo (OCR) n'étant pas encore branchée, l'utilisateur
 * colle le texte de son ticket de caisse : c'est ce texte réel qui part au
 * moteur IA, puis à l'écran de validation.
 */
export function TicketTexteScreen({ iaDisponible, onRetour, onAnalyser }: Props) {
  const [texte, setTexte] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const analyser = async () => {
    const contenu = texte.trim();
    if (!contenu || enCours) return;
    setErreur(null);
    setEnCours(true);
    try {
      const message = await onAnalyser(contenu);
      if (message) setErreur(message);
    } finally {
      setEnCours(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <EnteteRetour titre="Photo du ticket" droite="Texte" onRetour={onRetour} />
      <ScrollView contentContainerStyle={st.contenu} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={{ gap: S.xs }}>
          <Text style={T.display}>Texte du ticket</Text>
          <Text style={T.bodyVariant}>
            La lecture photo (OCR) n'est pas encore branchée. Collez ici le texte de votre ticket de caisse : Doma
            reconnaît les articles, vous validez leurs zones, puis ils entrent dans le stock.
          </Text>
        </View>

        {!iaDisponible ? (
          <Text style={[T.labelMd, { color: C.warning }]}>
            Moteur IA local hors ligne — lancez « npm run ai » dans le projet pour analyser le ticket.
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
          Rien n'est enregistré avant votre validation sur l'écran suivant.
        </Text>
      </ScrollView>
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
