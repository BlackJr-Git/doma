import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { HugeiconsIcon } from "@hugeicons/react-native";
import ArrowUp02Icon from "@hugeicons/core-free-icons/ArrowUp02Icon";
import CheckmarkCircle02Icon from "@hugeicons/core-free-icons/CheckmarkCircle02Icon";
import FridgeIcon from "@hugeicons/core-free-icons/FridgeIcon";
import Mic01Icon from "@hugeicons/core-free-icons/Mic01Icon";
import SparklesIcon from "@hugeicons/core-free-icons/SparklesIcon";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import Undo02Icon from "@hugeicons/core-free-icons/Undo02Icon";

import { Chip } from "../ui/composants";
import { C, F, R, S, T } from "../ui/theme";

interface Message {
  id: string;
  role: "user" | "doma";
  texte: string;
  meta?: string;
}

const MESSAGES_INITIAUX: Message[] = [
  { id: "u1", role: "user", texte: "Qu'est-ce que j'ai au congélateur pour ce soir ?" },
  {
    id: "d1",
    role: "doma",
    meta: "Doma · Congélateur (9 articles)",
    texte:
      "Vous avez 2 pots de sauce tomate maison, du pain de campagne tranché (4 tranches) et des petits pois extra-fins.",
  },
  { id: "u2", role: "user", texte: "J'ai fini la crème fraîche aussi." },
];

const SUGGESTIONS = ["J'ai fini le lait", "Au congélateur ?", "Ajoute du café"];

/** Écran Assistant — maquette assistant_doma.html (fil de discussion + validation d'action). */
export function AssistantScreen() {
  const [messages, setMessages] = useState<Message[]>(MESSAGES_INITIAUX);
  const [saisie, setSaisie] = useState("");
  const [etatAction, setEtatAction] = useState<"en_attente" | "validee" | "annulee">("en_attente");

  const envoyer = () => {
    const valeur = saisie.trim();
    if (!valeur) return;
    const base = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    setMessages((prev) => [
      ...prev,
      { id: `u-${base}`, role: "user", texte: valeur },
      {
        id: `d-${base}`,
        role: "doma",
        texte: "C'est noté : je prépare la mise à jour locale correspondante pour votre validation.",
      },
    ]);
    setSaisie("");
  };

  return (
    <View style={st.ecran}>
      <ScrollView contentContainerStyle={st.contenu} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={{ gap: S.xs }}>
          <Text style={T.display}>Assistant Doma</Text>
          <Text style={T.bodyVariant}>Dictez un changement ou posez une question sur votre stock.</Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.sm, paddingBottom: S.xs }}>
          {SUGGESTIONS.map((s) => (
            <Chip key={s} label={`« ${s} »`} onPress={() => setSaisie(s)} />
          ))}
        </ScrollView>

        <View style={{ gap: S.md }}>
          {messages.map((m) =>
            m.role === "user" ? (
              <View key={m.id} style={st.bulleUtilisateur}>
                <Text style={st.texteUtilisateur}>{m.texte}</Text>
              </View>
            ) : (
              <View key={m.id} style={st.bulleDoma}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: S.xs }}>
                  <HugeiconsIcon icon={SparklesIcon} size={16} color={C.primary} strokeWidth={1.8} />
                  <Text style={st.metaDoma}>{m.meta ?? "Doma"}</Text>
                </View>
                <Text style={st.texteDoma}>{m.texte}</Text>
              </View>
            ),
          )}

          {/* Carte d'action à valider */}
          <View style={st.carteAction}>
            {etatAction === "en_attente" ? (
              <>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: S.sm }}>
                  <View style={{ flex: 1, gap: S.xs }}>
                    <Text style={st.labelAction}>Action proposée</Text>
                    <Text style={T.titleMd}>Crème fraîche épaisse</Text>
                  </View>
                  <HugeiconsIcon icon={FridgeIcon} size={20} color={C.primary} strokeWidth={1.8} />
                </View>
                <Text style={T.bodyVariant}>
                  Passer à « Plus rien » au frigo et l'ajouter au rayon Frais pour le Supermarché ?
                </Text>
                <View style={st.actions}>
                  <Pressable
                    onPress={() => setEtatAction("validee")}
                    style={({ pressed }) => [st.bouton, st.boutonPrimaire, pressed && { opacity: 0.85 }]}
                  >
                    <HugeiconsIcon icon={Tick02Icon} size={18} color={C.onPrimary} strokeWidth={1.8} />
                    <Text style={[T.labelLg, { color: C.onPrimary }]}>Valider</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setEtatAction("annulee")}
                    style={({ pressed }) => [st.bouton, st.boutonSecondaire, pressed && { opacity: 0.85 }]}
                  >
                    <Text style={[T.labelLg, { color: C.onSurface }]}>Annuler</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <View style={{ flexDirection: "row", alignItems: "center", gap: S.sm }}>
                <HugeiconsIcon
                  icon={etatAction === "validee" ? CheckmarkCircle02Icon : Undo02Icon}
                  size={20}
                  color={etatAction === "validee" ? C.success : C.onSurfaceVariant}
                  strokeWidth={1.8}
                />
                <Text style={[T.body, { flex: 1, color: etatAction === "validee" ? C.onSurface : C.onSurfaceVariant }]}>
                  {etatAction === "validee"
                    ? "Crème fraîche passée à « Plus rien » et ajoutée aux courses."
                    : "Aucune modification effectuée."}
                </Text>
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      {/* Composeur texte + dictée */}
      <View style={st.barreComposeur}>
        <View style={st.pilule}>
          <TextInput
            value={saisie}
            onChangeText={setSaisie}
            onSubmitEditing={envoyer}
            placeholder="Dire ou écrire une action…"
            placeholderTextColor={C.onSurfaceVariant}
            style={st.champ}
            returnKeyType="send"
          />
          <Pressable style={st.iconeClair} accessibilityLabel="Dictée vocale" onPress={() => setSaisie("")}>
            <HugeiconsIcon icon={Mic01Icon} size={18} color={C.primary} strokeWidth={1.8} />
          </Pressable>
          <Pressable style={st.iconePrimaire} accessibilityLabel="Envoyer le message" onPress={envoyer}>
            <HugeiconsIcon icon={ArrowUp02Icon} size={18} color={C.onPrimary} strokeWidth={1.8} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  ecran: { flex: 1 },
  contenu: { paddingHorizontal: S.page, paddingTop: S.lg, paddingBottom: S.xl, gap: S.lg },
  bulleUtilisateur: {
    alignSelf: "flex-end",
    maxWidth: "85%",
    backgroundColor: C.primary,
    borderRadius: R.lg,
    borderBottomRightRadius: R.sm,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
  },
  texteUtilisateur: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.onPrimary },
  bulleDoma: {
    alignSelf: "flex-start",
    maxWidth: "92%",
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    borderRadius: R.lg,
    borderBottomLeftRadius: R.sm,
    padding: S.lg,
    gap: S.sm,
  },
  metaDoma: { ...T.labelMd, color: C.primary },
  texteDoma: { ...T.body },
  carteAction: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    borderRadius: R.lg,
    padding: S.lg,
    gap: S.md,
  },
  labelAction: { ...T.labelMd, color: C.secondary },
  actions: { flexDirection: "row", alignItems: "center", gap: S.sm },
  bouton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: S.xs,
    borderRadius: R.md,
    paddingHorizontal: S.md,
    paddingVertical: S.sm + 2,
  },
  boutonPrimaire: { backgroundColor: C.primary, flex: 1 },
  boutonSecondaire: { backgroundColor: C.surfaceLow, borderWidth: 1, borderColor: C.outlineVariant },
  barreComposeur: {
    borderTopWidth: 1,
    borderTopColor: C.outlineVariant,
    backgroundColor: C.surface,
    paddingHorizontal: S.page,
    paddingVertical: S.sm,
  },
  pilule: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.sm,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    borderRadius: R.full,
    padding: S.xs,
    paddingLeft: S.md,
  },
  champ: { flex: 1, fontFamily: F.regular, fontSize: 14, color: C.onSurface, paddingVertical: 4 },
  iconeClair: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.surfaceLow,
  },
  iconePrimaire: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.primary,
  },
});
