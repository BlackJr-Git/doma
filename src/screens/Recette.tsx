import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { HugeiconsIcon } from "@hugeicons/react-native";
import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import FireIcon from "@hugeicons/core-free-icons/FireIcon";
import PencilEdit02Icon from "@hugeicons/core-free-icons/PencilEdit02Icon";
import Timer02Icon from "@hugeicons/core-free-icons/Timer02Icon";
import UserGroupIcon from "@hugeicons/core-free-icons/UserGroupIcon";

import { getDatabasePourFoyer } from "../db/client";
import { archiverRecette, type Recette } from "../db/repositories/recettes";
import { useOperation } from "../features/menus/useOperation";
import { FormulaireDefilant } from "../ui/clavier";
import { EnteteRetour } from "../ui/composants";
import { Bouton, MessageErreur } from "../ui/formulaires";
import { libelleQuantite } from "../ui/format";
import { palettePour } from "../ui/palettes";
import { VignettePlat } from "../ui/VignettePlat";
import { C, F, O, R, S, T } from "../ui/theme";

export function RecetteScreen({ recette, foyerId, onChangement }: { recette: Recette; foyerId: string; onChangement: () => Promise<void> }) {
  const [confirmation, setConfirmation] = useState(false);
  const { executer, erreur, occupe } = useOperation();
  const palette = palettePour(recette.titre);
  const aDurees = recette.preparationMin != null || recette.cuissonMin != null;

  return (
    <View style={{ flex: 1 }}>
      <EnteteRetour titre="Recette" onRetour={() => router.navigate("/recettes")} />
      <FormulaireDefilant contentContainerStyle={st.page}>
        {/* En-tête teinté du plat */}
        <View style={[st.hero, { backgroundColor: palette.fond, borderColor: palette.bord }]}>
          <View pointerEvents="none" style={[st.heroCercle, { backgroundColor: palette.bord }]} />
          <View style={st.heroHaut}>
            <VignettePlat titre={recette.titre} taille={76} style={st.heroVignette} />
            <Text style={st.heroTitre}>{recette.titre}</Text>
          </View>

          <View style={st.pastilles}>
            <View style={[st.pastille, { backgroundColor: palette.fond, borderColor: palette.bord }]}>
              <HugeiconsIcon icon={UserGroupIcon} size={14} color={palette.encre} strokeWidth={1.9} />
              <Text style={[st.pastilleTexte, { color: palette.encre }]}>
                {recette.portions} portion{recette.portions > 1 ? "s" : ""}
              </Text>
            </View>
            {recette.preparationMin != null ? (
              <View style={[st.pastille, { backgroundColor: palette.fond, borderColor: palette.bord }]}>
                <HugeiconsIcon icon={Timer02Icon} size={14} color={palette.encre} strokeWidth={1.9} />
                <Text style={[st.pastilleTexte, { color: palette.encre }]}>Prépa {recette.preparationMin} min</Text>
              </View>
            ) : null}
            {recette.cuissonMin != null ? (
              <View style={[st.pastille, { backgroundColor: palette.fond, borderColor: palette.bord }]}>
                <HugeiconsIcon icon={FireIcon} size={14} color={palette.encre} strokeWidth={1.9} />
                <Text style={[st.pastilleTexte, { color: palette.encre }]}>Cuisson {recette.cuissonMin} min</Text>
              </View>
            ) : null}
            {!aDurees ? (
              <View style={[st.pastille, st.pastilleNeutre]}>
                <HugeiconsIcon icon={Timer02Icon} size={14} color={C.onSurfaceVariant} strokeWidth={1.9} />
                <Text style={[st.pastilleTexte, { color: C.onSurfaceVariant }]}>Durées à préciser</Text>
              </View>
            ) : null}
          </View>

          {recette.equipements.length ? (
            <View style={st.equipements}>
              <Text style={[st.equipementLabel, { color: palette.encre }]}>Équipement</Text>
              <View style={st.pastilles}>
                {recette.equipements.map((e) => (
                  <View key={e} style={st.equipement}>
                    <Text style={[st.equipementTexte, { color: palette.encre }]}>{e}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Modifier la recette"
            accessibilityState={{ disabled: occupe }}
            disabled={occupe}
            onPress={() => router.push({ pathname: "/edition-recette", params: { id: recette.id } })}
            hitSlop={6}
            style={({ pressed }) => [st.piluleAction, { backgroundColor: palette.encre, borderColor: palette.encre }, (pressed || occupe) && { opacity: 0.75 }]}
          >
            <HugeiconsIcon icon={PencilEdit02Icon} size={15} color={C.onPrimary} strokeWidth={1.9} />
            <Text style={st.piluleActionTexte}>Modifier la recette</Text>
          </Pressable>
        </View>

        {/* Ingrédients */}
        <View style={st.section}>
          <View style={st.sectionEntete}>
            <Text style={T.headline}>Ingrédients</Text>
            <View style={st.compteur}>
              <Text style={st.compteurTexte}>{recette.ingredients.length}</Text>
            </View>
          </View>
          <View style={st.liste}>
            {recette.ingredients.map((i, index) => {
              const quantite = libelleQuantite(i.quantite, i.unite);
              return (
                <View key={index} style={[st.ligne, index === recette.ingredients.length - 1 && st.ligneDerniere]}>
                  <View style={[st.puce, { backgroundColor: palette.bord }]} />
                  <Text style={[T.body, { flex: 1, fontFamily: F.medium }]}>{i.libelle}</Text>
                  <Text style={quantite ? [st.quantite, { color: palette.encre }] : st.quantiteVide}>
                    {quantite ?? "À préciser"}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* Préparation */}
        <View style={st.section}>
          <Text style={T.headline}>Préparation</Text>
          <View style={st.liste}>
            {recette.etapes.map((texte, index) => (
              <View key={index} style={[st.etape, index === recette.etapes.length - 1 && st.ligneDerniere]}>
                <View style={[st.numEtape, { backgroundColor: palette.fond, borderColor: palette.bord }]}>
                  <Text style={[st.numEtapeTexte, { color: palette.encre }]}>{index + 1}</Text>
                </View>
                <Text style={[T.body, { flex: 1, lineHeight: 21 }]}>{texte}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Archivage */}
        <View style={st.archivage}>
          {confirmation ? (
            <View style={st.confirmation}>
              <Text style={T.titleSm}>Archiver cette recette ?</Text>
              <Text style={T.bodyVariant}>Son historique sera conservé. Elle disparaîtra du répertoire.</Text>
              <Bouton
                texte="Confirmer l’archivage"
                disabled={occupe}
                onPress={() =>
                  void executer(async (verifier) => {
                    const { db } = await getDatabasePourFoyer(foyerId);
                    await archiverRecette(db, foyerId, recette.id, recette.revision);
                    verifier();
                    router.navigate("/recettes");
                    await onChangement();
                  })
                }
              />
              <Bouton texte="Garder la recette" secondaire disabled={occupe} onPress={() => setConfirmation(false)} />
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Archiver la recette"
              onPress={() => setConfirmation(true)}
              hitSlop={6}
              style={({ pressed }) => [st.piluleArchive, pressed && { opacity: 0.7 }]}
            >
              <HugeiconsIcon icon={Delete02Icon} size={14} color={C.onSurfaceVariant} strokeWidth={1.9} />
              <Text style={st.piluleArchiveTexte}>Archiver la recette</Text>
            </Pressable>
          )}
        </View>

        <MessageErreur texte={erreur} />
      </FormulaireDefilant>
    </View>
  );
}

const st = StyleSheet.create({
  page: { padding: S.page, gap: S.lg, paddingBottom: 56 },
  hero: {
    borderRadius: 26,
    borderWidth: 1.5,
    padding: S.xl,
    gap: S.md,
    overflow: "hidden",
    ...O.carte,
  },
  heroCercle: { position: "absolute", width: 210, height: 210, borderRadius: 105, right: -70, top: -90, opacity: 0.5 },
  heroHaut: { flexDirection: "row", alignItems: "center", gap: S.md },
  heroVignette: { borderWidth: 1.5, borderColor: "rgba(255,255,255,0.65)" },
  heroTitre: { flex: 1, fontFamily: F.display, fontSize: 29, lineHeight: 34, letterSpacing: -0.4, color: C.onSurface },
  pastilles: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pastille: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: R.full,
    borderWidth: 1,
  },
  pastilleNeutre: { backgroundColor: C.surfaceLowest, borderColor: C.hairline },
  pastilleTexte: { fontFamily: F.semibold, fontSize: 12.5, lineHeight: 17 },
  equipements: { gap: 6 },
  equipementLabel: { fontFamily: F.semibold, fontSize: 12, lineHeight: 16, opacity: 0.85 },
  equipement: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: R.full, backgroundColor: "rgba(255,255,255,0.55)" },
  equipementTexte: { fontFamily: F.medium, fontSize: 12, lineHeight: 16 },
  piluleAction: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: R.full,
    borderWidth: 1,
    marginTop: S.xs,
  },
  piluleActionTexte: { fontFamily: F.semibold, fontSize: 13, lineHeight: 18, color: C.onPrimary },
  section: { gap: S.sm },
  sectionEntete: { flexDirection: "row", alignItems: "center", gap: S.sm },
  compteur: {
    minWidth: 26,
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: R.full,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
  },
  compteurTexte: { fontFamily: F.semibold, fontSize: 12, lineHeight: 16, color: C.onSurfaceVariant },
  liste: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: 22,
    paddingHorizontal: S.lg,
    ...O.carte,
  },
  ligne: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.sm,
    paddingVertical: S.md,
    borderBottomWidth: 1,
    borderBottomColor: C.hairline,
  },
  ligneDerniere: { borderBottomWidth: 0 },
  puce: { width: 7, height: 7, borderRadius: 4 },
  quantite: { fontFamily: F.semibold, fontSize: 13, lineHeight: 18 },
  quantiteVide: { fontFamily: F.regular, fontSize: 12.5, lineHeight: 17, color: C.onSurfaceVariant },
  etape: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: S.md,
    paddingVertical: S.md,
    borderBottomWidth: 1,
    borderBottomColor: C.hairline,
  },
  numEtape: { width: 30, height: 30, borderRadius: 11, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  numEtapeTexte: { fontFamily: F.display, fontSize: 16, lineHeight: 19 },
  archivage: { marginTop: S.sm, alignItems: "flex-start" },
  confirmation: {
    alignSelf: "stretch",
    gap: S.sm,
    backgroundColor: C.errorTint,
    borderWidth: 1,
    borderColor: "#EFC3BC",
    borderRadius: 20,
    padding: S.lg,
  },
  piluleArchive: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: R.full,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
  },
  piluleArchiveTexte: { fontFamily: F.semibold, fontSize: 12.5, lineHeight: 17, color: C.onSurfaceVariant },
});
