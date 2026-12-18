import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { OrigineCourses } from "../db/repositories/originesCourses";
import { convertirQuantite } from "../db/rules/unites";
import { C, S, T } from "../ui/theme";
import { quantiteMenu } from "./ImpactCoursesMenus";

export function OriginesCourses({ sources, quantite, unite, achat = false }: { sources: OrigineCourses[]; quantite: number | null; unite: string | null; achat?: boolean }) {
  const [ouvert, setOuvert] = useState(false);
  let besoinMenus: number | null = 0;
  for (const s of sources.filter((s) => s.origine === "menu")) {
    const q = s.quantite === null ? null : convertirQuantite(s.quantite, s.unite, unite);
    besoinMenus = besoinMenus === null || q === null ? null : besoinMenus + q;
  }
  const deficit = !achat && sources.some((s) => s.prioritaire) && besoinMenus !== null && quantite !== null ? Math.max(0, besoinMenus - quantite) : null;
  if (!sources.length) return null;
  return <View style={{ paddingHorizontal: S.md, paddingBottom: S.sm, gap: S.xs }}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: ouvert }} onPress={() => setOuvert((v) => !v)} style={{ minHeight: 48, justifyContent: "center" }}><Text style={[T.labelMd, { color: C.primary }]}>{ouvert ? "Masquer les origines" : `Voir les origines (${sources.length})`}</Text></Pressable>
    {ouvert ? sources.map((s, i) => <Text key={i} style={T.bodyVariant}>{s.prioritaire ? "Total corrigé par vous" : s.titre} · {quantiteMenu(s.quantite, s.unite)}</Text>) : null}
    {deficit !== null && deficit > 0 ? <Text style={T.bodyVariant}>Total manuel conservé : il manque encore {quantiteMenu(deficit, unite)} pour les menus.</Text> : null}
  </View>;
}
