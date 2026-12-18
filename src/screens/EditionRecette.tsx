import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { router } from "expo-router";
import type { Produit } from "../db/types";
import { newId } from "../lib/uuid";
import { normaliserNom } from "../db/repositories/produits";
import { analyserRecette } from "../features/ai/client";
import { creerEdition, ingredientVide } from "../features/menus/edition";
import { useEditionRecette } from "../features/menus/useEditionRecette";
import { useOperation } from "../features/menus/useOperation";
import { lirePhoto } from "../features/ocr/lecture";
import { useDictee } from "../features/voice/useDictee";
import { FormulaireDefilant } from "../ui/clavier";
import { EnteteRetour } from "../ui/composants";
import { Bouton, Champ, MessageErreur } from "../ui/formulaires";
import { C, S, T } from "../ui/theme";

export function EditionRecetteScreen({ foyerId, id, catalogue, iaDisponible, signaler, onChangement }: { foyerId: string; id?: string; catalogue: Produit[]; iaDisponible: boolean; signaler: (texte: string) => void; onChangement: () => Promise<void> }) {
  const formulaire = useEditionRecette(foyerId, id, signaler);
  const { edition: e, modifier } = formulaire;
  const { executer, occupe, erreur } = useOperation();
  const dictee = useDictee();
  const arreterDictee = dictee.arreter;
  const [importOuvert, setImportOuvert] = useState(false);
  const [infosOuvertes, setInfosOuvertes] = useState(false);
  useEffect(() => { if (dictee.texte) modifier((avant) => ({ ...avant, texteSource: dictee.texte, source: "dictee" })); }, [dictee.texte, modifier]);
  useEffect(() => () => arreterDictee(), [arreterDictee]);
  const occupeSaisie = occupe || dictee.enEcoute;
  const retour = () => void executer(async (verifier) => { await formulaire.flush(); verifier(); if (id) router.navigate({ pathname: "/recette", params: { id } }); else router.navigate("/recettes"); });
  const changerIngredient = (cle: string, valeurs: Partial<typeof e.ingredients[number]>) => modifier((avant) => ({ ...avant, ingredients: avant.ingredients.map((i) => i.cle === cle ? { ...i, ...valeurs } : i) }));
  if (!formulaire.pret) return <View style={{ padding: S.page }}><ActivityIndicator color={C.primary} /><Text style={T.bodyVariant}>Lecture de la recette et du brouillon…</Text></View>;
  return <View style={{ flex: 1 }}><EnteteRetour titre={id ? "Modifier la recette" : "Nouvelle recette"} onRetour={retour} /><FormulaireDefilant contentContainerStyle={{ padding: S.page, gap: S.lg, paddingBottom: 48 }}>
    <MessageErreur texte={formulaire.erreur} />
    {formulaire.erreur && formulaire.brouillonTrouve && !formulaire.reprise ? <Bouton texte="Abandonner le brouillon incompatible" secondaire disabled={occupe} onPress={() => void executer(() => formulaire.abandonner())} /> : null}
    {formulaire.reprise ? <><Text style={T.headline}>Reprendre votre recette ?</Text><Text style={T.bodyVariant}>Un brouillon conserve votre dernière saisie, y compris les quantités incomplètes.</Text><Bouton texte="Reprendre le brouillon" onPress={formulaire.reprendre} /><Bouton texte="Abandonner ce brouillon et repartir" secondaire disabled={occupe} onPress={() => void executer(() => formulaire.abandonner())} /></> : <>
      <Bouton texte={importOuvert || e.texteSource ? "Photo, dictée et texte" : "Partir d’une photo, d’une dictée ou d’un texte"} secondaire onPress={() => setImportOuvert((v) => !v)} disabled={occupeSaisie} />
      {importOuvert || e.texteSource ? <View style={{ gap: S.md }}>
        <Text style={T.bodyVariant}>La photo est lue sur l’appareil. Seul le texte ci-dessous est envoyé à l’IA lorsque vous demandez son interprétation. Vérifiez ensuite tous les champs ; l’écriture manuscrite peut être mal reconnue.</Text>
        <Bouton texte="Photographier la recette" secondaire disabled={occupeSaisie} onPress={() => void executer(async (verifier) => { const texte = await lirePhoto("camera"); verifier(); if (texte) modifier((avant) => ({ ...avant, texteSource: texte, source: "photo" })); })} />
        <Bouton texte="Choisir une photo" secondaire disabled={occupeSaisie} onPress={() => void executer(async (verifier) => { const texte = await lirePhoto("photos"); verifier(); if (texte) modifier((avant) => ({ ...avant, texteSource: texte, source: "photo" })); })} />
        <Bouton texte={dictee.enEcoute ? "Terminer la dictée" : "Dicter la recette"} secondaire disabled={occupe || dictee.disponible === false} onPress={() => { if (dictee.enEcoute) dictee.arreter(); else { dictee.definirTexte(e.texteSource); void dictee.demarrer(); } }} />
        <MessageErreur texte={dictee.erreur} />
        <Champ label="Texte de la recette à interpréter" value={e.texteSource} onChangeText={(texteSource) => modifier((avant) => ({ ...avant, texteSource }))} multiline numberOfLines={5} editable={!occupeSaisie} maxLength={20000} />
        {!iaDisponible ? <Text style={T.bodyVariant}>Connectez-vous dans les paramètres pour interpréter ce texte. La création manuelle reste disponible hors ligne.</Text> : null}
        <Bouton texte={occupe ? "Traitement en cours…" : "Interpréter le texte avec l’IA"} disabled={occupeSaisie || !iaDisponible || e.texteSource.trim().length < 10} onPress={() => void executer(async (verifier) => { await formulaire.flush(); const reponse = await analyserRecette(e.texteSource); verifier(); modifier((avant) => ({ ...creerEdition(reponse.recette, avant.revision), texteSource: avant.texteSource, source: avant.source === "manuel" ? "ia" : avant.source, incertitudes: reponse.incertitudes })); })} />
      </View> : null}
      {e.incertitudes.length ? <View style={{ gap: S.sm }}><Text style={T.titleSm}>À vérifier dans le document</Text>{e.incertitudes.map((texte, i) => <Text key={i} style={T.bodyVariant}>{texte}</Text>)}</View> : null}
      <Champ label="Nom de la recette" value={e.titre} editable={!occupeSaisie} maxLength={200} onChangeText={(titre) => modifier((avant) => ({ ...avant, titre }))} />
      <Champ label="Nombre de portions de référence" value={e.portions} editable={!occupeSaisie} keyboardType="number-pad" onChangeText={(portions) => modifier((avant) => ({ ...avant, portions }))} />
      <Text style={T.headline}>Ingrédients</Text><Text style={T.bodyVariant}>La quantité est facultative. Associez un produit du foyer pour retrouver son stock ; aucun produit n’est créé automatiquement.</Text>
      {e.ingredients.map((i, index) => {
        const produit = catalogue.find((p) => p.id === i.produitId);
        const suggestions = !i.produitId && i.libelle.trim() ? catalogue.filter((p) => p.type === "alimentaire" && !p.deleted_at && normaliserNom(p.nom).includes(normaliserNom(i.libelle))).slice(0, 3) : [];
        return <View key={i.cle} style={{ gap: S.md, paddingBottom: S.lg, borderBottomColor: C.outlineVariant, borderBottomWidth: 1 }}>
          <Champ label={`Ingrédient ${index + 1}`} value={i.libelle} maxLength={200} editable={!occupeSaisie} onChangeText={(libelle) => changerIngredient(i.cle, { libelle, produitId: null, confiance: null })} />
          <Champ label={`Quantité de l’ingrédient ${index + 1} (facultative)`} value={i.quantite} editable={!occupeSaisie} keyboardType="decimal-pad" onChangeText={(quantite) => changerIngredient(i.cle, { quantite })} />
          <Champ label={`Unité de l’ingrédient ${index + 1} (facultative)`} value={i.unite} editable={!occupeSaisie} maxLength={50} onChangeText={(unite) => changerIngredient(i.cle, { unite })} />
          {i.produitId ? <Bouton texte={produit ? `Lié à ${produit.nom} · Retirer le lien` : "Produit lié indisponible · Retirer le lien"} secondaire disabled={occupeSaisie} onPress={() => changerIngredient(i.cle, { produitId: null })} /> : suggestions.map((p) => <Bouton key={p.id} texte={`Associer au produit ${p.nom}`} secondaire disabled={occupeSaisie} onPress={() => changerIngredient(i.cle, { produitId: p.id, confiance: 1 })} />)}
          <Bouton texte={`Retirer l’ingrédient ${index + 1}`} secondaire disabled={occupeSaisie || e.ingredients.length <= 1} onPress={() => modifier((avant) => ({ ...avant, ingredients: avant.ingredients.filter((v) => v.cle !== i.cle) }))} />
        </View>;
      })}
      <Bouton texte="Ajouter un ingrédient" secondaire disabled={occupeSaisie || e.ingredients.length >= 100} onPress={() => modifier((avant) => ({ ...avant, ingredients: [...avant.ingredients, ingredientVide()] }))} />
      <Text style={T.headline}>Préparation</Text>
      {e.etapes.map((etape, index) => <View key={etape.cle} style={{ gap: S.sm }}><Champ label={`Étape ${index + 1}`} value={etape.texte} multiline numberOfLines={3} maxLength={4000} editable={!occupeSaisie} onChangeText={(texte) => modifier((avant) => ({ ...avant, etapes: avant.etapes.map((v) => v.cle === etape.cle ? { ...v, texte } : v) }))} /><Bouton texte={`Retirer l’étape ${index + 1}`} secondaire disabled={occupeSaisie || e.etapes.length <= 1} onPress={() => modifier((avant) => ({ ...avant, etapes: avant.etapes.filter((v) => v.cle !== etape.cle) }))} /></View>)}
      <Bouton texte="Ajouter une étape" secondaire disabled={occupeSaisie || e.etapes.length >= 100} onPress={() => modifier((avant) => ({ ...avant, etapes: [...avant.etapes, { cle: newId(), texte: "" }] }))} />
      <Bouton texte={infosOuvertes ? "Masquer les durées et l’équipement" : "Durées et équipement (facultatifs)"} secondaire disabled={occupeSaisie} onPress={() => setInfosOuvertes((v) => !v)} />
      {infosOuvertes ? <View style={{ gap: S.md }}><Champ label="Préparation en minutes" value={e.preparationMin} editable={!occupeSaisie} keyboardType="number-pad" onChangeText={(preparationMin) => modifier((avant) => ({ ...avant, preparationMin }))} />
      <Champ label="Cuisson en minutes" value={e.cuissonMin} editable={!occupeSaisie} keyboardType="number-pad" onChangeText={(cuissonMin) => modifier((avant) => ({ ...avant, cuissonMin }))} />
      <Champ label="Équipements, séparés par des virgules" value={e.equipements} editable={!occupeSaisie} maxLength={1600} onChangeText={(equipements) => modifier((avant) => ({ ...avant, equipements }))} /></View> : null}
      <MessageErreur texte={erreur} />
      <Bouton texte={occupe ? "Enregistrement…" : "Valider et enregistrer la recette"} disabled={occupeSaisie} onPress={() => void executer(async (verifier) => { const recetteId = await formulaire.enregistrer(); verifier(); await onChangement(); verifier(); router.replace({ pathname: "/recette", params: { id: recetteId } }); })} />
      <Bouton texte="Enregistrer le brouillon et revenir" secondaire disabled={occupeSaisie} onPress={retour} />
    </>}
  </FormulaireDefilant></View>;
}
