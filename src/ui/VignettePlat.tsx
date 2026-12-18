import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { F } from "./theme";
import { palettePour } from "./palettes";

/**
 * Vignette colorée d’un plat : lettre en Newsreader sur fond teinté, avec deux
 * formes douces. Même vocabulaire visuel que les cartes de « Vos recettes ».
 */
export function VignettePlat({
  titre,
  taille = 70,
  rayon,
  style,
}: {
  titre: string;
  taille?: number;
  rayon?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = palettePour(titre);
  const r = rayon ?? Math.round(taille * 0.31);
  return (
    <View style={[st.vignette, { width: taille, height: taille, borderRadius: r, backgroundColor: palette.fond }, style]}>
      <View
        pointerEvents="none"
        style={[
          st.cercleHaut,
          { width: taille * 0.66, height: taille * 0.66, borderRadius: taille * 0.33, top: -taille * 0.26, right: -taille * 0.2, backgroundColor: palette.bord },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          st.cercleBas,
          { width: taille * 0.54, height: taille * 0.54, borderRadius: taille * 0.27, bottom: -taille * 0.23, left: -taille * 0.14 },
        ]}
      />
      <Text style={[st.lettre, { fontSize: Math.round(taille * 0.46), lineHeight: Math.round(taille * 0.52), color: palette.encre }]}>
        {titre.slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  vignette: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  cercleHaut: { position: "absolute", opacity: 0.65 },
  cercleBas: { position: "absolute", backgroundColor: "rgba(255,255,255,0.55)" },
  lettre: { fontFamily: F.display, letterSpacing: -0.5 },
});
