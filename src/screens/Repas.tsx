import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, usePathname } from "expo-router";
import type { Planning } from "../db/repositories/menus";
import type { Produit, StockActif } from "../db/types";
import { MenageScreen } from "./Menage";
import { MenusScreen } from "./Menus";
import { C, R, S, T } from "../ui/theme";

/**
 * Onglet « Repas » : regroupe Semaine (menus), Plats (recettes) et Ménage
 * derrière un sélecteur en haut, pour garder 5 onglets principaux.
 */
const SEGMENTS: { cle: "semaine" | "plats" | "menage"; label: string; route: "/menus" | "/recettes" | "/menage"; chemins: string[] }[] = [
  { cle: "semaine", label: "Semaine", route: "/menus", chemins: ["/menus", "/courses-menus"] },
  { cle: "plats", label: "Plats", route: "/recettes", chemins: ["/recettes", "/recette", "/edition-recette", "/preferences-cuisine", "/idees-recettes"] },
  { cle: "menage", label: "Ménage", route: "/menage", chemins: ["/menage"] },
];
const RACINES = ["/menus", "/recettes", "/menage"];

interface Props {
  foyerId: string;
  planning: Planning;
  stock: StockActif[];
  catalogue: Produit[];
  iaDisponible: boolean;
  signaler: (texte: string) => void;
  onChangement: () => Promise<void>;
}

export function RepasScreen({ foyerId, planning, stock, catalogue, iaDisponible, signaler, onChangement }: Props) {
  const chemin = usePathname();
  const segment = SEGMENTS.find((s) => s.chemins.includes(chemin));
  const afficherSegments = RACINES.includes(chemin);
  return (
    <View style={{ flex: 1 }}>
      {segment && afficherSegments ? (
        <View style={st.zoneBarre}>
          <View style={st.barre} accessibilityRole="tablist">
            {SEGMENTS.map((s) => {
              const actif = segment.cle === s.cle;
              return (
                <Pressable
                  key={s.cle}
                  onPress={() => {
                    if (!actif) router.navigate(s.route);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: actif }}
                  accessibilityLabel={`Section ${s.label}`}
                  style={[st.segment, actif && st.segmentActif]}
                >
                  <Text style={[T.labelLg, { color: actif ? C.onPrimary : C.onSurface }]}>{s.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        {segment?.cle === "menage" ? (
          <MenageScreen key={`menage:${foyerId}`} foyerId={foyerId} stock={stock} catalogue={catalogue} onChangement={onChangement} />
        ) : (
          <MenusScreen key={`repas:${foyerId}`} planning={planning} stock={stock} foyerId={foyerId} catalogue={catalogue} iaDisponible={iaDisponible} signaler={signaler} onChangement={onChangement} />
        )}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  zoneBarre: { paddingHorizontal: S.page, paddingTop: S.sm, paddingBottom: S.sm, backgroundColor: C.surfaceLowest, borderBottomWidth: 1, borderBottomColor: C.hairline },
  barre: { flexDirection: "row", gap: S.xs, backgroundColor: C.surfaceContainer, borderRadius: R.md, padding: S.xs },
  segment: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: R.sm },
  segmentActif: { backgroundColor: C.primary },
});
