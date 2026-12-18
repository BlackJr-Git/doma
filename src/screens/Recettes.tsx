import { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { HugeiconsIcon } from "@hugeicons/react-native";
import Add01Icon from "@hugeicons/core-free-icons/Add01Icon";
import ChevronRightIcon from "@hugeicons/core-free-icons/ChevronRightIcon";
import Clock01Icon from "@hugeicons/core-free-icons/Clock01Icon";
import Restaurant01Icon from "@hugeicons/core-free-icons/Restaurant01Icon";
import Search01Icon from "@hugeicons/core-free-icons/Search01Icon";
import Settings02Icon from "@hugeicons/core-free-icons/Settings02Icon";
import SparklesIcon from "@hugeicons/core-free-icons/SparklesIcon";
import UserGroupIcon from "@hugeicons/core-free-icons/UserGroupIcon";

import { normaliserNom } from "../db/repositories/produits";
import type { listerRecettes } from "../db/repositories/recettes";
import { ChipAction } from "../ui/composants";
import { Bouton } from "../ui/formulaires";
import { C, F, O, R, S, T } from "../ui/theme";

type Resume = Awaited<ReturnType<typeof listerRecettes>>[number];

const PALETTES = [
  { fond: "#F9E9D2", bord: "#E8D2AE", encre: "#7A4A0E" },
  { fond: "#FBE4DC", bord: "#F0C8BB", encre: "#96331F" },
  { fond: "#E7EEDB", bord: "#CBDDB6", encre: "#40602A" },
  { fond: "#EDE2F0", bord: "#D8C2DE", encre: "#63346F" },
  { fond: "#FBF1CC", bord: "#EBD98E", encre: "#6E5200" },
  { fond: "#DFEDF8", bord: "#BBD7EC", encre: "#1B5588" },
] as const;

/** Teinte stable dérivée du titre : chaque plat garde sa couleur d’un affichage à l’autre. */
function palettePour(titre: string) {
  let h = 0;
  for (let i = 0; i < titre.length; i++) h = (h * 31 + titre.charCodeAt(i)) % 9973;
  return PALETTES[h % PALETTES.length];
}

function dureeTotale(recette: Resume): number | null {
  if (recette.preparationMin === null || recette.cuissonMin === null) return null;
  return recette.preparationMin + recette.cuissonMin;
}

export function RecettesScreen({ recettes, iaDisponible = false }: { recettes: Resume[]; iaDisponible?: boolean }) {
  const [recherche, setRecherche] = useState("");
  const mots = normaliserNom(recherche).split(" ").filter(Boolean);
  const visibles = recettes.filter((r) => mots.every((m) => normaliserNom(r.titre).includes(m)));
  const enRecherche = recherche.trim().length > 0;

  const entete = (
    <View style={{ gap: S.md, paddingBottom: S.sm }}>
      <View style={{ gap: S.xs }}>
        <View style={st.ligneTitre}>
          <Text style={[T.display, { flex: 1 }]}>Vos recettes</Text>
          <View style={st.pastilleNb}>
            <Text style={[T.labelMd, { color: C.onSurfaceVariant, fontFamily: F.semibold }]}>{recettes.length}</Text>
          </View>
        </View>
        <Text style={T.bodyVariant}>Vos plats habituels, disponibles même hors connexion.</Text>
      </View>

      <View style={st.barreRecherche}>
        <HugeiconsIcon icon={Search01Icon} size={19} color={C.onSurfaceVariant} strokeWidth={1.9} />
        <TextInput
          value={recherche}
          onChangeText={setRecherche}
          placeholder="Rechercher une recette…"
          placeholderTextColor={C.onSurfaceVariant}
          accessibilityLabel="Rechercher une recette"
          maxLength={200}
          returnKeyType="search"
          style={st.champ}
        />
        {enRecherche ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Effacer la recherche"
            hitSlop={8}
            onPress={() => setRecherche("")}
            style={({ pressed }) => [st.effacer, pressed && { opacity: 0.7 }]}
          >
            <Text style={[T.labelMd, { color: C.primary, fontFamily: F.semibold }]}>Effacer</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={st.chips}>
        <ChipAction label="Ajouter une recette" icone={Add01Icon} prioritaire onPress={() => router.push("/edition-recette")} />
        <ChipAction label="Préférences cuisine" icone={Settings02Icon} onPress={() => router.push("/preferences-cuisine")} />
        {iaDisponible ? (
          <ChipAction label="Idées de plats avec l’IA" icone={SparklesIcon} onPress={() => router.push("/idees-recettes")} />
        ) : null}
      </View>

      {visibles.length > 0 ? (
        <Text accessibilityLiveRegion="polite" style={T.labelMd}>
          {enRecherche ? `${visibles.length} recette${visibles.length > 1 ? "s" : ""} trouvée${visibles.length > 1 ? "s" : ""}` : `${visibles.length} plat${visibles.length > 1 ? "s" : ""} dans votre répertoire`}
        </Text>
      ) : null}
    </View>
  );

  const vide = enRecherche ? (
    <View style={st.vide}>
      <View style={[st.medaillonVide, { backgroundColor: C.primaryTint }]}>
        <HugeiconsIcon icon={Search01Icon} size={24} color={C.primary} strokeWidth={1.8} />
      </View>
      <Text style={T.titleMd}>Aucune recette ne correspond</Text>
      <Text style={[T.bodyVariant, { textAlign: "center" }]}>
        Aucun plat ne contient « {recherche.trim()} ». Essayez un autre nom ou effacez la recherche.
      </Text>
      <View style={{ alignSelf: "stretch" }}>
        <Bouton texte="Effacer la recherche" secondaire onPress={() => setRecherche("")} />
      </View>
    </View>
  ) : (
    <View style={st.vide}>
      <View style={[st.medaillonVide, { backgroundColor: C.secondaryTint }]}>
        <HugeiconsIcon icon={Restaurant01Icon} size={24} color={C.secondary} strokeWidth={1.8} />
      </View>
      <Text style={T.titleMd}>Aucune recette pour l’instant</Text>
      <Text style={[T.bodyVariant, { textAlign: "center" }]}>
        Commencez par un plat que vous aimez déjà. La photo et la dictée sont des raccourcis facultatifs ; la saisie manuelle fonctionne hors ligne.
      </Text>
      <View style={{ alignSelf: "stretch" }}>
        <Bouton texte="Ajouter votre première recette" onPress={() => router.push("/edition-recette")} />
      </View>
    </View>
  );

  return (
    <FlatList
      data={visibles}
      keyExtractor={(r) => r.id}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={st.contenu}
      ListHeaderComponent={entete}
      ListEmptyComponent={vide}
      renderItem={({ item }) => {
        const duree = dureeTotale(item);
        const palette = palettePour(item.titre);
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Ouvrir la recette ${item.titre}`}
            onPress={() => router.push({ pathname: "/recette", params: { id: item.id } })}
            style={({ pressed }) => [st.carte, { borderColor: palette.bord }, pressed && { opacity: 0.92, transform: [{ scale: 0.995 }] }]}
          >
            <View style={[st.medaillon, { backgroundColor: palette.fond }]}>
              <View pointerEvents="none" style={[st.cercleHaut, { backgroundColor: palette.bord }]} />
              <View pointerEvents="none" style={[st.cercleBas, { backgroundColor: "rgba(255,255,255,0.55)" }]} />
              <Text style={[st.lettre, { color: palette.encre }]}>{item.titre.slice(0, 1).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, gap: S.sm }}>
              <View style={st.ligneTitreCarte}>
                <Text style={[st.titre, { flex: 1 }]} numberOfLines={2}>
                  {item.titre}
                </Text>
                <View style={st.chevronRond}>
                  <HugeiconsIcon icon={ChevronRightIcon} size={16} color={C.primary} strokeWidth={2} />
                </View>
              </View>
              <View style={st.metaLigne}>
                <View style={[st.tag, { backgroundColor: palette.fond, borderColor: palette.bord }]}>
                  <HugeiconsIcon icon={UserGroupIcon} size={13} color={palette.encre} strokeWidth={1.9} />
                  <Text style={[T.labelMd, { color: palette.encre, fontFamily: F.semibold }]}>
                    {item.portions} portion{item.portions > 1 ? "s" : ""}
                  </Text>
                </View>
                <View style={[st.tag, duree === null ? st.tagNeutre : st.tagAmbre]}>
                  <HugeiconsIcon icon={Clock01Icon} size={13} color={duree === null ? C.onSurfaceVariant : C.secondary} strokeWidth={1.9} />
                  <Text style={[T.labelMd, { color: duree === null ? C.onSurfaceVariant : C.secondary, fontFamily: F.semibold }]}>
                    {duree === null ? "À préciser" : `${duree} min`}
                  </Text>
                </View>
              </View>
            </View>
          </Pressable>
        );
      }}
    />
  );
}

const st = StyleSheet.create({
  contenu: { padding: S.page, paddingBottom: 110, gap: S.sm },
  ligneTitre: { flexDirection: "row", alignItems: "center", gap: S.sm },
  pastilleNb: {
    minWidth: 28,
    alignItems: "center",
    paddingHorizontal: S.sm,
    paddingVertical: 3,
    borderRadius: R.full,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    ...O.carte,
  },
  barreRecherche: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.sm,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.lg,
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
    minHeight: 48,
    ...O.carte,
  },
  champ: { flex: 1, fontFamily: F.regular, fontSize: 14, color: C.onSurface, padding: 0 },
  effacer: { paddingHorizontal: S.xs, paddingVertical: S.xs },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  carte: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.md,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1.5,
    borderColor: C.hairline,
    borderRadius: 22,
    padding: S.md,
    ...O.carte,
  },
  medaillon: {
    width: 70,
    height: 70,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  cercleHaut: { position: "absolute", width: 46, height: 46, borderRadius: 23, top: -18, right: -14, opacity: 0.65 },
  cercleBas: { position: "absolute", width: 38, height: 38, borderRadius: 19, bottom: -16, left: -10 },
  lettre: { fontFamily: F.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.5 },
  titre: { fontFamily: F.display, fontSize: 19, lineHeight: 24, letterSpacing: -0.1, color: C.onSurface },
  ligneTitreCarte: { flexDirection: "row", alignItems: "flex-start", gap: S.xs },
  metaLigne: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: R.full,
    borderWidth: 1,
  },
  tagAmbre: { backgroundColor: C.secondaryTint, borderColor: C.zonePlacardBord },
  tagNeutre: { backgroundColor: C.surfaceLow, borderColor: C.hairline },
  chevronRond: {
    width: 26,
    height: 26,
    marginTop: -2,
    borderRadius: R.full,
    backgroundColor: C.surfaceLow,
    alignItems: "center",
    justifyContent: "center",
  },
  vide: {
    alignItems: "center",
    gap: S.sm,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.carte,
    padding: S.xl,
    marginTop: S.sm,
    ...O.carte,
  },
  medaillonVide: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: S.xs,
  },
});
