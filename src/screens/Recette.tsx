import { useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { getDatabasePourFoyer } from "../db/client";
import { archiverRecette, type Recette } from "../db/repositories/recettes";
import { useOperation } from "../features/menus/useOperation";
import { FormulaireDefilant } from "../ui/clavier";
import { EnteteRetour } from "../ui/composants";
import { Bouton, MessageErreur } from "../ui/formulaires";
import { libelleQuantite } from "../ui/format";
import { S, T } from "../ui/theme";

export function RecetteScreen({ recette, foyerId, onChangement }: { recette: Recette; foyerId: string; onChangement: () => Promise<void> }) {
  const [confirmation, setConfirmation] = useState(false);
  const { executer, erreur, occupe } = useOperation();
  return <View style={{ flex: 1 }}><EnteteRetour titre="Recette" onRetour={() => router.navigate("/recettes")} /><FormulaireDefilant contentContainerStyle={{ padding: S.page, gap: S.md, paddingBottom: 48 }}>
    <Text style={T.display}>{recette.titre}</Text><Text style={T.bodyVariant}>{recette.portions} portion{recette.portions > 1 ? "s" : ""} · Préparation : {recette.preparationMin == null ? "non renseignée" : `${recette.preparationMin} min`} · Cuisson : {recette.cuissonMin == null ? "non renseignée" : `${recette.cuissonMin} min`}</Text>
    {recette.equipements.length ? <Text style={T.bodyVariant}>Équipement : {recette.equipements.join(", ")}</Text> : null}
    <Bouton texte="Modifier la recette" disabled={occupe} onPress={() => router.push({ pathname: "/edition-recette", params: { id: recette.id } })} />
    <Text style={[T.headline, { marginTop: S.section }]}>Ingrédients</Text>
    {recette.ingredients.map((i, index) => <Text key={index} style={T.body}>{i.libelle} · {libelleQuantite(i.quantite, i.unite) ?? "Quantité à préciser"}</Text>)}
    <Text style={[T.headline, { marginTop: S.section }]}>Préparation</Text>
    {recette.etapes.map((texte, index) => <View key={index} style={{ gap: S.xs, paddingVertical: S.sm }}><Text style={T.labelLg}>Étape {index + 1}</Text><Text style={T.body}>{texte}</Text></View>)}
    {confirmation ? <View style={{ gap: S.md, marginTop: S.section }}><Text style={T.bodyVariant}>Archiver cette recette ? Son historique sera conservé. Elle disparaîtra du répertoire.</Text><Bouton texte="Confirmer l’archivage" disabled={occupe} onPress={() => void executer(async (verifier) => { const { db } = await getDatabasePourFoyer(foyerId); await archiverRecette(db, foyerId, recette.id, recette.revision); verifier(); router.navigate("/recettes"); await onChangement(); })} /><Bouton texte="Garder la recette" secondaire disabled={occupe} onPress={() => setConfirmation(false)} /></View> : <Bouton texte="Archiver la recette" secondaire onPress={() => setConfirmation(true)} />}
    <MessageErreur texte={erreur} />
  </FormulaireDefilant></View>;
}
