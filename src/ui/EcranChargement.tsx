import { useEffect } from "react";
import { ActivityIndicator, Image, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { C, F, S } from "./theme";

/**
 * Écran de préparation affiché après le splash natif (même fond bleu nuit et même
 * logo pour une transition sans coupure visuelle). Le logo « respire » doucement.
 */
export function EcranChargement({ message = "Préparation du foyer…" }: { message?: string }) {
  const reduireMouvement = useReducedMotion();
  const echelle = useSharedValue(1);
  const halo = useSharedValue(0.5);
  const apparition = useSharedValue(0);

  useEffect(() => {
    apparition.value = withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) });
    if (reduireMouvement) return;
    echelle.value = withRepeat(withTiming(1.05, { duration: 1400, easing: Easing.inOut(Easing.ease) }), -1, true);
    halo.value = withRepeat(withTiming(0.16, { duration: 1700, easing: Easing.inOut(Easing.ease) }), -1, true);
  }, [apparition, echelle, halo, reduireMouvement]);

  const styleLogo = useAnimatedStyle(() => ({ transform: [{ scale: echelle.value }] }));
  const styleHalo = useAnimatedStyle(() => ({ opacity: halo.value, transform: [{ scale: 1 + halo.value * 0.6 }] }));
  const styleTexte = useAnimatedStyle(() => ({ opacity: apparition.value, transform: [{ translateY: (1 - apparition.value) * 10 }] }));

  return (
    <View style={st.fond}>
      <View style={st.centre}>
        <View style={st.blocLogo}>
          <Animated.View pointerEvents="none" style={[st.halo, styleHalo]} />
          <Animated.View style={styleLogo}>
            <Image source={require("../../assets/splash-icon.png")} style={st.logo} resizeMode="contain" accessibilityIgnoresInvertColors />
          </Animated.View>
        </View>
        <Animated.View style={[st.textes, styleTexte]}>
          <Text style={st.titre}>Doma</Text>
          <Text style={st.sousTitre}>Votre maison, bien tenue.</Text>
          <View style={st.ligneChargement}>
            <ActivityIndicator color="#F2D9B8" size="small" />
            <Text style={st.message}>{message}</Text>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  fond: { flex: 1, backgroundColor: C.primary, alignItems: "center", justifyContent: "center" },
  centre: { alignItems: "center", gap: S.xl, paddingHorizontal: S.xl },
  blocLogo: { alignItems: "center", justifyContent: "center", width: 168, height: 168 },
  halo: { position: "absolute", width: 156, height: 156, borderRadius: 78, backgroundColor: C.accent },
  logo: { width: 132, height: 132 },
  textes: { alignItems: "center", gap: S.xs },
  titre: { fontFamily: F.display, fontSize: 44, lineHeight: 50, color: C.onPrimary, letterSpacing: -0.5 },
  sousTitre: { fontFamily: F.medium, fontSize: 16, color: "#F2D9B8", marginBottom: S.md },
  ligneChargement: { flexDirection: "row", alignItems: "center", gap: S.sm },
  message: { fontFamily: F.regular, fontSize: 14, color: "rgba(251,249,245,0.78)" },
});
