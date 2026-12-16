import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import type { ListeCourse, StockActif, Zone } from "../db/types";
import type { ListerListeFond } from "../db/repositories/courses";
import { Chip } from "../ui/composants";
import { C, F, R, S, T } from "../ui/theme";
import { libelleZone } from "../ui/format";

type Filtre = "supermarche" | "marche" | "fond";

interface Props {
  liste: ListeCourse[];
  fond: ListerListeFond[];
  stock: StockActif[];
  onCocher: (item: ListeCourse) => Promise<void>;
}

export function CoursesScreen({ liste, fond, stock, onCocher }: Props) {
  const [filtre, setFiltre] = useState<Filtre>("supermarche");

  const supermarche = liste.filter((l) => l.magasin !== "marche");
  const marche = liste.filter((l) => l.magasin === "marche");

  const restants = liste.length;

  return (
    <ScrollView contentContainerStyle={st.contenu} showsVerticalScrollIndicator={false}>
      {/* En-tête */}
      <View style={{ gap: S.xs }}>
        <View style={st.ligneTitre}>
          <Text style={[T.display, { flex: 1 }]}>Liste de courses</Text>
          <Text style={T.monoSm}>{restants} restant{restants > 1 ? "s" : ""}</Text>
        </View>
        <Text style={T.bodyVariant}>
          Cochez en rayon : l'article entre automatiquement dans votre stock.
        </Text>
      </View>

      {/* Filtres par magasin */}
      <View style={st.chips}>
        <Chip
          label={`Supermarché (${supermarche.length})`}
          actif={filtre === "supermarche"}
          onPress={() => setFiltre("supermarche")}
        />
        <Chip label={`Marché (${marche.length})`} actif={filtre === "marche"} onPress={() => setFiltre("marche")} />
        <Chip label="Liste de fond" actif={filtre === "fond"} onPress={() => setFiltre("fond")} />
      </View>

      {filtre !== "fond" ? (
        <Panier
          items={filtre === "supermarche" ? supermarche : marche}
          onCocher={onCocher}
          libelleVide={filtre === "supermarche" ? "Rien à acheter au supermarché." : "Rien à acheter au marché."}
        />
      ) : (
        <ListeFond fond={fond} stock={stock} />
      )}
    </ScrollView>
  );
}

function Panier({
  items,
  onCocher,
  libelleVide,
}: {
  items: ListeCourse[];
  onCocher: (item: ListeCourse) => Promise<void>;
  libelleVide: string;
}) {
  if (items.length === 0) {
    return (
      <View style={st.liste}>
        <Text style={[T.bodyVariant, { padding: S.lg }]}>{libelleVide}</Text>
      </View>
    );
  }

  const rayons = new Map<string, ListeCourse[]>();
  for (const item of items) {
    const cle = item.rayon ?? "Autres";
    if (!rayons.has(cle)) rayons.set(cle, []);
    rayons.get(cle)!.push(item);
  }

  return (
    <>
      {[...rayons.entries()].map(([rayon, articles]) => {
        const destination: Zone | null | undefined = articles.find((a) => a.zone_conseillee)?.zone_conseillee;
        return (
          <View key={rayon} style={{ gap: S.sm }}>
            <View style={st.ligneTitre}>
              <Text style={st.titreRayon}>{rayon}</Text>
              {destination ? <Text style={T.labelMd}>→ {libelleZone(destination)}</Text> : null}
            </View>
            <View style={st.liste}>
              {articles.map((item, index) => (
                <View
                  key={item.id}
                  style={[index > 0 && { borderTopWidth: 1, borderTopColor: C.outlineVariant }]}
                >
                  <Pressable
                    onPress={() => onCocher(item)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: false }}
                    style={({ pressed }) => [st.ligne, pressed && { backgroundColor: C.surfaceLow }]}
                  >
                    <View style={st.case} />
                    <View style={{ flex: 1, gap: S.xs }}>
                      <Text style={T.titleSm}>
                        {item.libelle}
                        {item.quantite && item.quantite > 1 ? ` (x${item.quantite})` : ""}
                      </Text>
                      <Text style={T.labelMd}>{sousTitreArticle(item)}</Text>
                    </View>
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        );
      })}
    </>
  );
}

function ListeFond({ fond, stock }: { fond: ListerListeFond[]; stock: StockActif[] }) {
  const niveauProduit = (produitId: string): "ok" | "bas" | "epuise" => {
    const lots = stock.filter((s) => s.produit_id === produitId);
    if (lots.some((l) => l.niveau === "ok")) return "ok";
    if (lots.some((l) => l.niveau === "bas")) return "bas";
    return "epuise";
  };

  return (
    <View style={{ gap: S.sm }}>
      <View style={st.ligneTitre}>
        <Text style={st.titreRayon}>Indispensables à toujours avoir</Text>
        <Text style={T.labelMd}>Auto-ajout</Text>
      </View>
      <View style={st.liste}>
        {fond.length === 0 ? (
          <Text style={[T.bodyVariant, { padding: S.lg }]}>Aucun produit dans la liste de fond.</Text>
        ) : (
          fond.map((f, index) => {
            const niveau = niveauProduit(f.produit_id);
            const statut = f.sur_liste ? "Sur la liste" : niveau === "ok" ? "En stock" : "À racheter";
            return (
              <View
                key={f.id}
                style={[
                  st.ligneFond,
                  index > 0 && { borderTopWidth: 1, borderTopColor: C.outlineVariant },
                ]}
              >
                <Text style={T.body}>{f.nom}</Text>
                <Text style={[T.labelMd, { color: statut === "En stock" ? C.success : C.secondary }]}>{statut}</Text>
              </View>
            );
          })
        )}
      </View>
    </View>
  );
}

function sousTitreArticle(item: ListeCourse): string {
  switch (item.raison) {
    case "epuise":
      return "Liste de fond · Plus rien";
    case "fond":
      return "Liste de fond";
    case "assistant":
      return "Ajouté par Doma";
    case "menu":
      return "Pour le menu";
    default:
      return "Ajouté à la main";
  }
}

const st = StyleSheet.create({
  contenu: { padding: S.page, paddingTop: S.lg, paddingBottom: 96, gap: S.xl },
  ligneTitre: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: S.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  titreRayon: { fontFamily: F.semibold, fontSize: 14, lineHeight: 20, color: C.onSurfaceVariant },
  liste: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    borderRadius: R.lg,
    overflow: "hidden",
  },
  ligne: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.md,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
  },
  ligneFond: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: S.md,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
  },
  case: {
    width: 24,
    height: 24,
    borderRadius: R.full,
    borderWidth: 1.5,
    borderColor: C.outline,
  },
});
