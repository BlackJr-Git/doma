import { ScrollView, StyleSheet, Text, View } from "react-native";

import { HugeiconsIcon } from "@hugeicons/react-native";
import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";

import type { Jete } from "../db/repositories/stock";
import { EnteteRetour } from "../ui/composants";
import { C, O, R, S, T } from "../ui/theme";
import { dateHeure, libelleZone } from "../ui/format";

interface Props {
  jetes: Jete[];
  onRetour: () => void;
}

/** Écran gaspillage (brief §9) : produits jetés sur les 30 derniers jours. */
export function GaspillageScreen({ jetes, onRetour }: Props) {
  const produitsDistincts = new Set(jetes.map((j) => j.produit_id)).size;

  return (
    <View style={{ flex: 1 }}>
      <EnteteRetour titre="Gaspillage" droite="30 derniers jours" onRetour={onRetour} />
      <ScrollView contentContainerStyle={st.contenu} showsVerticalScrollIndicator={false}>
        <View style={{ gap: S.xs }}>
          <Text style={T.display}>Produits jetés</Text>
          <Text style={T.bodyVariant}>
            Chaque retrait « jeté » est enregistré ici pour mesurer le gaspillage sur les 30 derniers jours.
          </Text>
        </View>

        <View style={st.resume}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: S.sm }}>
            <HugeiconsIcon icon={Delete02Icon} size={20} color={C.secondary} strokeWidth={1.8} />
            <Text style={T.titleSm}>
              {jetes.length === 0
                ? "Aucun produit jeté"
                : `${jetes.length} retrait${jetes.length > 1 ? "s" : ""} · ${produitsDistincts} produit${produitsDistincts > 1 ? "s" : ""}`}
            </Text>
          </View>
          <Text style={T.labelMd}>
            {jetes.length === 0
              ? "Rien à signaler sur les 30 derniers jours."
              : "Chaque ligne correspond à un lot retiré du stock avec la raison « jeté »."}
          </Text>
        </View>

        {jetes.length > 0 ? (
          <View style={st.liste}>
            {jetes.map((j, index) => (
              <View
                key={`${j.produit_id}-${j.date}-${index}`}
                style={[st.ligne, index > 0 && { borderTopWidth: 1, borderTopColor: C.outlineVariant }]}
              >
                <View style={{ flex: 1, gap: S.xs }}>
                  <Text style={T.titleSm}>{j.nom}</Text>
                  <Text style={T.labelMd}>
                    {dateHeure(j.date)}
                    {j.zone ? ` · ${libelleZone(j.zone as "frigo" | "congelateur" | "placard")}` : ""}
                  </Text>
                </View>
                <Text style={[T.labelMd, { color: C.secondary }]}>Jeté</Text>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  contenu: { paddingHorizontal: S.page, paddingTop: S.lg, paddingBottom: S.xl, gap: S.lg },
  resume: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.carte,
    padding: S.lg,
    gap: S.sm,
    ...O.carte,
  },
  liste: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.carte,
    overflow: "hidden",
    ...O.carte,
  },
  ligne: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: S.md,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
  },
});
