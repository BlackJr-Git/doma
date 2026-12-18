import { useRef, useState } from "react";
import { FormulaireDefilant } from "../ui/clavier";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { HugeiconsIcon } from "@hugeicons/react-native";
import CottageIcon from "@hugeicons/core-free-icons/CottageIcon";

import { supabase, supabaseConfigure } from "../features/auth/supabase";
import { C, F, O, R, S, T } from "../ui/theme";

type Mode = "connexion" | "inscription";

function messageErreur(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "E-mail ou mot de passe incorrect.";
  if (m.includes("user already registered")) return "Un compte existe déjà avec cet e-mail.";
  if (m.includes("password should be at least")) return "Le mot de passe doit contenir au moins 6 caractères.";
  if (m.includes("unable to validate email")) return "Adresse e-mail invalide.";
  if (m.includes("email not confirmed")) return "Confirmez votre e-mail avant de vous connecter.";
  if (m.includes("rate limit") || m.includes("too many")) return "Trop de tentatives. Réessayez dans quelques minutes.";
  return message;
}

/** Écran d'authentification (brief §5 : Auth e-mail obligatoire pour protéger les fonctions IA). */
export function ConnexionScreen() {
  const motDePasseRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [mode, setMode] = useState<Mode>("connexion");
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const soumettre = async () => {
    const adresse = email.trim();
    if (!adresse || motDePasse.length < 6 || enCours) {
      if (!adresse) setErreur("Indiquez votre adresse e-mail.");
      else if (motDePasse.length < 6) setErreur("Le mot de passe doit contenir au moins 6 caractères.");
      return;
    }
    if (!supabase) {
      setErreur("Supabase n'est pas configuré (EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_KEY).");
      return;
    }
    setErreur(null);
    setInfo(null);
    setEnCours(true);
    try {
      if (mode === "connexion") {
        const { error } = await supabase.auth.signInWithPassword({ email: adresse, password: motDePasse });
        if (error) setErreur(messageErreur(error.message));
      } else {
        const { data, error } = await supabase.auth.signUp({ email: adresse, password: motDePasse });
        if (error) setErreur(messageErreur(error.message));
        else if (!data.session) {
          setInfo("Compte créé. Vérifiez votre boîte e-mail pour confirmer l'adresse, puis connectez-vous.");
          setMode("connexion");
        }
      }
    } catch (e) {
      setErreur(e instanceof Error ? messageErreur(e.message) : "Connexion impossible.");
    } finally {
      setEnCours(false);
    }
  };

  return (
      <FormulaireDefilant contentContainerStyle={st.contenu}>
        <View style={{ alignItems: "center", gap: S.md }}>
          <View style={st.logo}>
            <HugeiconsIcon icon={CottageIcon} size={34} color={C.onPrimary} strokeWidth={1.6} />
          </View>
          <View style={{ alignItems: "center", gap: S.xs }}>
            <Text style={T.display}>Doma</Text>
            <Text style={[T.bodyVariant, { textAlign: "center" }]}>
              Votre maison, sans oublis. Connectez-vous pour utiliser l’assistant Doma.
            </Text>
          </View>
        </View>

        {!supabaseConfigure ? (
          <Text style={[T.labelMd, { color: C.error, textAlign: "center" }]}>
            Supabase n’est pas configuré sur ce build.
          </Text>
        ) : null}

        <View style={st.carte}>
          <View style={st.chips}>
            <Pressable
              onPress={() => {
                setMode("connexion");
                setErreur(null);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === "connexion" }}
              style={[st.chip, mode === "connexion" && st.chipActif]}
            >
              <Text style={[T.labelMd, { color: mode === "connexion" ? C.onPrimary : C.onSurface }]}>Se connecter</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setMode("inscription");
                setErreur(null);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === "inscription" }}
              style={[st.chip, mode === "inscription" && st.chipActif]}
            >
              <Text style={[T.labelMd, { color: mode === "inscription" ? C.onPrimary : C.onSurface }]}>
                Créer un compte
              </Text>
            </Pressable>
          </View>

          <View style={{ gap: S.sm }}>
            <Text style={T.labelMd}>Adresse e-mail</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="vous@exemple.com"
              placeholderTextColor={C.onSurfaceVariant}
              style={st.champ}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              returnKeyType="next"
              onSubmitEditing={() => motDePasseRef.current?.focus()}
              autoComplete="email"
              accessibilityLabel="Adresse e-mail"
              editable={!enCours}
            />
          </View>

          <View style={{ gap: S.sm }}>
            <Text style={T.labelMd}>Mot de passe</Text>
            <TextInput
              ref={motDePasseRef}
              returnKeyType="done"
              value={motDePasse}
              onChangeText={setMotDePasse}
              placeholder="6 caractères minimum"
              placeholderTextColor={C.onSurfaceVariant}
              style={st.champ}
              secureTextEntry
              autoCapitalize="none"
              autoComplete={mode === "connexion" ? "current-password" : "new-password"}
              accessibilityLabel="Mot de passe"
              editable={!enCours}
              onSubmitEditing={() => void soumettre()}
            />
          </View>

          {erreur ? <Text style={[T.bodyVariant, { color: C.error }]}>{erreur}</Text> : null}
          {info ? <Text style={[T.bodyVariant, { color: C.success }]}>{info}</Text> : null}

          <Pressable
            onPress={() => void soumettre()}
            disabled={enCours}
            accessibilityLabel={mode === "connexion" ? "Se connecter" : "Créer mon compte"}
            style={[st.bouton, enCours && { opacity: 0.6 }]}
          >
            {enCours ? (
              <ActivityIndicator color={C.onPrimary} />
            ) : (
              <Text style={[T.labelLg, { color: C.onPrimary }]}>
                {mode === "connexion" ? "Se connecter" : "Créer mon compte"}
              </Text>
            )}
          </Pressable>
        </View>

        <Text style={[T.labelMd, { textAlign: "center" }]}>
          Vos données de stock et de listes restent enregistrées sur ce téléphone.
        </Text>
      </FormulaireDefilant>
  );
}

const st = StyleSheet.create({
  contenu: { flexGrow: 1, justifyContent: "center", padding: S.page, gap: S.xl },
  logo: {
    width: 72,
    height: 72,
    borderRadius: R.full,
    backgroundColor: C.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  carte: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.carte,
    padding: S.lg,
    gap: S.md,
    ...O.carte,
  },
  chips: { flexDirection: "row", gap: S.sm },
  chip: {
    paddingHorizontal: S.md,
    paddingVertical: S.xs,
    borderRadius: R.full,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    backgroundColor: C.surfaceLowest,
  },
  chipActif: { backgroundColor: C.primary, borderColor: C.primary },
  champ: {
    borderWidth: 1,
    borderColor: C.outlineVariant,
    borderRadius: R.md,
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
    fontFamily: F.regular,
    fontSize: 14,
    color: C.onSurface,
    backgroundColor: C.surface,
  },
  bouton: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 46,
    borderRadius: R.md,
    backgroundColor: C.primary,
  },
});
