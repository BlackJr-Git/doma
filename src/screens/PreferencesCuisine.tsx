import { useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { getDatabasePourFoyer } from "../db/client";
import { sauverPreferencesCuisine, type PreferencesCuisine } from "../db/repositories/preferencesCuisine";
import { useOperation } from "../features/menus/useOperation";
import { FormulaireDefilant } from "../ui/clavier";
import { EnteteRetour, Chip } from "../ui/composants";
import { Bouton, Champ, MessageErreur } from "../ui/formulaires";
import { S, T } from "../ui/theme";

export function PreferencesCuisineScreen({ preferences, foyerId, onChangement, retour = "/menus" }: { preferences: PreferencesCuisine; foyerId: string; onChangement: () => Promise<void>; retour?: "/menus" | "/parametres" }) {
  const [allergies, setAllergies] = useState(preferences.allergies.join(", "));
  const [exclusions, setExclusions] = useState(preferences.exclusions.join(", "));
  const [equipements, setEquipements] = useState(preferences.equipements.join(", "));
  const [regime, setRegime] = useState(preferences.regime ?? "");
  const [portions, setPortions] = useState(String(preferences.portions));
  const [temps, setTemps] = useState(String(preferences.tempsSemaineMin));
  const [repas, setRepas] = useState<3 | 4>(preferences.repasSemaine);
  const { executer, erreur, occupe } = useOperation("Vérifiez les préférences : 1 à 100 portions, 1 à 240 minutes et au plus 50 allergies ou exclusions de 120 caractères chacune.");
  const liste = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean);
  return <View style={{ flex: 1 }}><EnteteRetour titre="Préférences cuisine" onRetour={() => router.navigate(retour)} /><FormulaireDefilant contentContainerStyle={{ padding: S.page, gap: S.lg, paddingBottom: 48 }}>
    <Text style={T.display}>Des repas à votre rythme</Text>
    <Text style={T.bodyVariant}>Ces réglages restent sur cet appareil. Ils seront transmis avec votre accord lors d’une demande de propositions IA. Vérifiez toujours les étiquettes et les ingrédients composés : Doma ne peut pas garantir l’absence d’allergènes.</Text>
    <Champ label="Allergies, séparées par des virgules" value={allergies} onChangeText={setAllergies} editable={!occupe} maxLength={6000} />
    <Champ label="Produits à éviter, séparés par des virgules" value={exclusions} onChangeText={setExclusions} editable={!occupe} maxLength={6000} />
    <Champ label="Régime ou habitudes alimentaires (facultatif)" value={regime} onChangeText={setRegime} editable={!occupe} maxLength={120} />
    <Champ label="Équipements disponibles, séparés par des virgules" value={equipements} onChangeText={setEquipements} editable={!occupe} maxLength={1600} />
    <Champ label="Portions habituelles" value={portions} onChangeText={setPortions} editable={!occupe} keyboardType="number-pad" />
    <Champ label="Temps maximum en semaine, en minutes" value={temps} onChangeText={setTemps} editable={!occupe} keyboardType="number-pad" />
    <Text style={T.titleSm}>Repas cuisinés proposés par semaine</Text><View style={{ flexDirection: "row", gap: S.md }}><Chip label="3 soirs" actif={repas === 3} onPress={() => { if (!occupe) setRepas(3); }} /><Chip label="4 soirs" actif={repas === 4} onPress={() => { if (!occupe) setRepas(4); }} /></View>
    <MessageErreur texte={erreur} />
    <Bouton texte={occupe ? "Enregistrement…" : "Enregistrer mes préférences"} disabled={occupe} onPress={() => void executer(async (verifier) => {
      if (!/^\d+$/.test(portions.trim()) || !/^\d+$/.test(temps.trim())) throw new Error("Indiquez un nombre entier de portions et de minutes.");
      const { db } = await getDatabasePourFoyer(foyerId);
      await sauverPreferencesCuisine(db, foyerId, { configurees: true, allergies: liste(allergies), exclusions: liste(exclusions), regime: regime.trim() || null, equipements: liste(equipements), portions: Number(portions), tempsSemaineMin: Number(temps), repasSemaine: repas });
      verifier(); await onChangement(); verifier(); router.navigate(retour);
    })} />
  </FormulaireDefilant></View>;
}
