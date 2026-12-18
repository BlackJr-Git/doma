import { useState, type ReactNode } from "react";
import { Linking, Platform, Pressable, Switch, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import type { Preferences, Rayon } from "../db/repositories/parametres";
import { preferencesSchema } from "../db/repositories/parametres";
import { autoriserNotifications } from "../features/notifications";
import { supabase } from "../features/auth/supabase";
import { FormulaireDefilant } from "../ui/clavier";
import { Chip, EnteteRetour } from "../ui/composants";
import { Bouton } from "../ui/formulaires";
import { C, R, S, T } from "../ui/theme";

interface Props { rappels: ReactNode; preferences: Preferences; rayons: Rayon[]; connecte: boolean; onSauver: (p: Preferences, r: Rayon[]) => Promise<void> }
export function ParametresScreen({ rappels, preferences, rayons, connecte, onSauver }: Props) {
  const [valeurs, setValeurs] = useState(preferences);
  const [ordre, setOrdre] = useState(rayons);
  const [seuil, setSeuil] = useState(String(preferences.seuilCourses));
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const sauver = async () => {
    if (enCours) return;
    setErreur(null); setMessage(null); setEnCours(true);
    try {
      const p = preferencesSchema.parse({ ...valeurs, seuilCourses: Number(seuil), devise: valeurs.devise.toUpperCase() });
      if (p.notifications && !await autoriserNotifications()) throw new Error("Notifications non autorisées. Activez-les dans les réglages du téléphone ou désactivez ce choix.");
      await onSauver(p, ordre);
      setMessage("Paramètres enregistrés.");
    } catch (e) { setErreur(e instanceof Error ? e.message : "Enregistrement impossible."); }
    finally { setEnCours(false); }
  };
  const champStyle = { padding: 12, borderWidth: 1, borderColor: C.outline, borderRadius: R.md, fontSize: 16, color: C.onSurface, backgroundColor: C.surfaceLowest };
  const carteLien = { paddingVertical: 14, paddingHorizontal: S.md, backgroundColor: C.surfaceLowest, borderWidth: 1, borderColor: C.hairline, borderRadius: R.md };
  const carteLigne = { flexDirection: "row" as const, alignItems: "center" as const, gap: S.md, padding: S.md, backgroundColor: C.surfaceLowest, borderWidth: 1, borderColor: C.hairline, borderRadius: R.md };
  const champ = (cle: "absenceDebut" | "absenceFin" | "rappelMatin" | "rappelCourses" | "localisation" | "devise", label: string) => <View style={{ gap: 6 }} key={cle}>
    <Text style={T.labelLg}>{label}</Text>
    <TextInput accessibilityLabel={label} value={valeurs[cle]} onChangeText={(v) => setValeurs((p) => ({ ...p, [cle]: v }))} autoCapitalize={cle === "devise" ? "characters" : "none"} style={champStyle} returnKeyType="done" />
  </View>;
  return <View style={{ flex: 1 }}>
    <EnteteRetour titre="Paramètres" onRetour={() => router.navigate("/")} />
    <FormulaireDefilant contentContainerStyle={{ padding: S.page, gap: S.lg, paddingBottom: 80 }}>
      <Pressable accessibilityRole="button" onPress={() => router.push("/sauvegardes")} style={carteLien}><Text style={[T.labelLg, { color: C.primary }]}>Sauvegardes et foyers conservés</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.push("/demarrage")} style={carteLien}><Text style={[T.labelLg, { color: C.primary }]}>Revoir le démarrage accompagné</Text></Pressable>
      <Text style={T.headline}>Votre rythme</Text>
      <Text style={T.bodyVariant}>Heures locales au format HH:MM. Les créneaux traversant minuit sont acceptés.</Text>
      {champ("absenceDebut", "Début d’absence")}{champ("absenceFin", "Fin d’absence")}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"].map((jour, i) => <Chip key={jour} label={jour} actif={valeurs.joursAbsence.includes(i)} onPress={() => setValeurs((p) => ({ ...p, joursAbsence: p.joursAbsence.includes(i) ? p.joursAbsence.filter((j) => j !== i) : [...p.joursAbsence, i] }))} />)}</View>
      {champ("rappelMatin", "Rappel péremption")}{champ("rappelCourses", "Rappel courses")}
      <View style={carteLigne}><Text style={[T.bodyVariant, { flex: 1 }]}>Autoriser le rappel courses pendant l’absence</Text><Switch accessibilityLabel="Exception pour les courses" value={valeurs.exceptionCourses} onValueChange={(v) => setValeurs((p) => ({ ...p, exceptionCourses: v }))} /></View>
      <Text style={T.labelLg}>Seuil d’articles pour le rappel courses</Text>
      <TextInput accessibilityLabel="Seuil d’articles" keyboardType="number-pad" value={seuil} onChangeText={setSeuil} style={champStyle} />
      <View style={carteLigne}><Text style={[T.bodyVariant, { flex: 1 }]}>Activer les notifications locales</Text><Switch accessibilityLabel="Notifications locales" disabled={Platform.OS === "web"} value={valeurs.notifications} onValueChange={(v) => setValeurs((p) => ({ ...p, notifications: v }))} /></View>
      <Pressable accessibilityRole="button" onPress={() => void Linking.openSettings().catch(() => setErreur("Ouvrez les réglages de votre appareil."))} style={carteLien}><Text style={[T.labelLg, { color: C.primary }]}>Réglages des autorisations</Text></Pressable>
      {rappels}
      <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/preferences-cuisine", params: { retour: "parametres" } })} style={carteLien}><Text style={[T.labelLg, { color: C.primary }]}>Préférences cuisine : allergies, équipement et portions</Text></Pressable>
      <Text style={T.headline}>Localisation</Text>{champ("localisation", "Pays ou ville")}{champ("devise", "Devise (ex. CDF)")}
      <Text style={T.headline}>Ordre des rayons</Text>
      {ordre.map((rayon, i) => <View key={rayon.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <TextInput accessibilityLabel={`Nom du rayon ${i + 1}`} value={rayon.nom} onChangeText={(nom) => setOrdre((avant) => avant.map((r) => r.id === rayon.id ? { ...r, nom } : r))} style={[champStyle, { flex: 1 }]} />
        <Pressable disabled={i === 0} accessibilityLabel={`Monter ${rayon.nom}`} onPress={() => setOrdre((avant) => { const copie = [...avant]; [copie[i - 1], copie[i]] = [copie[i], copie[i - 1]]; return copie; })} style={{ padding: 12, opacity: i === 0 ? 0.4 : 1 }}><Text style={T.labelLg}>Monter</Text></Pressable>
      </View>)}
      {erreur ? <Text accessibilityRole="alert" style={[T.bodyVariant, { color: C.error }]}>{erreur}</Text> : null}
      {message ? <Text accessibilityRole="alert" style={[T.bodyVariant, { color: C.success }]}>{message}</Text> : null}
      <Bouton texte={enCours ? "Enregistrement…" : "Enregistrer"} disabled={enCours} onPress={() => void sauver()} />
      <Text style={T.bodyVariant}>Le foyer est enregistré sur ce téléphone. La connexion protège uniquement les fonctions IA ; elle ne synchronise pas le stock.</Text>
      <Pressable onPress={() => { if (connecte) void supabase?.auth.signOut().then(() => router.navigate("/")); else router.push("/connexion"); }} style={carteLien}><Text style={[T.labelLg, { color: C.primary }]}>{connecte ? "Se déconnecter" : "Se connecter pour l’IA"}</Text></Pressable>
    </FormulaireDefilant>
  </View>;
}
