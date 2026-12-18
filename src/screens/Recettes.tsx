import { useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { normaliserNom } from "../db/repositories/produits";
import type { listerRecettes } from "../db/repositories/recettes";
import { Bouton, Champ } from "../ui/formulaires";
import { C, S, T } from "../ui/theme";

type Resume = Awaited<ReturnType<typeof listerRecettes>>[number];
export function RecettesScreen({ recettes, iaDisponible = false }: { recettes: Resume[]; iaDisponible?: boolean }) {
  const [recherche, setRecherche] = useState("");
  const mots = normaliserNom(recherche).split(" ").filter(Boolean);
  const visibles = recettes.filter((r) => mots.every((m) => normaliserNom(r.titre).includes(m)));
  return <View style={{ flex: 1 }}><View style={{ padding: S.page, gap: S.md }}>
    <Text style={T.display}>Vos recettes</Text><Text style={T.bodyVariant}>Vos plats habituels, disponibles même hors connexion.</Text>
    <Bouton texte="Ajouter une recette" onPress={() => router.push("/edition-recette")} />
    <Champ label="Rechercher une recette" value={recherche} onChangeText={setRecherche} maxLength={200} returnKeyType="search" />
    <Bouton texte="Préférences cuisine" secondaire onPress={() => router.push("/preferences-cuisine")} />
    {iaDisponible ? <Bouton texte="Idées de plats avec l’IA" secondaire onPress={() => router.push("/idees-recettes")} /> : null}
  </View><FlatList data={visibles} keyExtractor={(r) => r.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingHorizontal: S.page, paddingBottom: 40 }}
    ListEmptyComponent={<Text style={[T.bodyVariant, { paddingVertical: S.section }]}>{recherche.trim() ? "Aucune recette ne correspond. Essayez un autre nom." : "Commencez par un plat que vous aimez déjà. La photo et la dictée sont des raccourcis facultatifs ; la saisie manuelle fonctionne hors ligne."}</Text>}
    renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={`Ouvrir la recette ${item.titre}`} onPress={() => router.push({ pathname: "/recette", params: { id: item.id } })} style={({ pressed }) => ({ minHeight: 86, gap: S.xs, paddingVertical: S.lg, borderBottomColor: C.outlineVariant, borderBottomWidth: 1, opacity: pressed ? 0.7 : 1 })}><Text style={T.headline}>{item.titre}</Text><Text style={T.bodyVariant}>{item.portions} portion{item.portions > 1 ? "s" : ""} · {item.preparationMin === null || item.cuissonMin === null ? "Temps à préciser" : `${item.preparationMin + item.cuissonMin} min`}</Text></Pressable>} />
  </View>;
}
