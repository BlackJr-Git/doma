import { useRef, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeInLeft, FadeInRight, useReducedMotion } from "react-native-reanimated";

import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react-native";
import Add01Icon from "@hugeicons/core-free-icons/Add01Icon";
import ArrowLeft02Icon from "@hugeicons/core-free-icons/ArrowLeft02Icon";
import ArrowRight02Icon from "@hugeicons/core-free-icons/ArrowRight02Icon";
import FridgeIcon from "@hugeicons/core-free-icons/FridgeIcon";
import Mic01Icon from "@hugeicons/core-free-icons/Mic01Icon";
import ReceiptTextIcon from "@hugeicons/core-free-icons/ReceiptTextIcon";
import Restaurant01Icon from "@hugeicons/core-free-icons/Restaurant01Icon";
import Shield02Icon from "@hugeicons/core-free-icons/Shield02Icon";
import ShoppingCart01Icon from "@hugeicons/core-free-icons/ShoppingCart01Icon";

import { indispensables, type Demarrage } from "../db/repositories/demarrage";
import { FormulaireDefilant } from "../ui/clavier";
import { Chip } from "../ui/composants";
import { Bouton, MessageErreur } from "../ui/formulaires";
import { C, F, O, R, S, T } from "../ui/theme";

export type PremiereAction = "manuel" | "dictee" | "ticket" | "restaurer" | "plus-tard";

const ETAPES = 3;

const ATOUTS: { cle: string; titre: string; texte: string; icone: IconSvgElement }[] = [
  { cle: "stock", titre: "Le stock, sans y penser", texte: "Frigo, congélateur, placard : ce qu’il reste et ce qui périme bientôt.", icone: FridgeIcon },
  { cle: "courses", titre: "Des courses bien préparées", texte: "La liste se remplit depuis vos menus, et se met à jour en rayon.", icone: ShoppingCart01Icon },
  { cle: "repas", titre: "Des repas qui tournent", texte: "Vos plats habituels, la semaine organisée, moins de gaspillage.", icone: Restaurant01Icon },
];

const CHOIX: { action: PremiereAction; titre: string; texte: string; icone: IconSvgElement }[] = [
  { action: "manuel", titre: "Ajouter un produit à la main", texte: "Nom, zone, date : quelques secondes suffisent.", icone: Add01Icon },
  { action: "dictee", titre: "Ouvrir la saisie par dictée", texte: "Dites par exemple « j’ai acheté six œufs ».", icone: Mic01Icon },
  { action: "ticket", titre: "Importer un ticket", texte: "Photo ou texte du ticket, à corriger avant validation.", icone: ReceiptTextIcon },
];

export function DemarrageScreen({
  progression,
  onProgression,
  onTerminer,
}: {
  progression: Demarrage;
  onProgression: (etat: Demarrage) => Promise<void>;
  onTerminer: (selection: string[], action: PremiereAction) => Promise<void>;
}) {
  const [etat, setEtat] = useState<Demarrage>(progression.termine ? { termine: false, etape: 0, selection: [] } : progression);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [sens, setSens] = useState<"avant" | "retour">("avant");
  const verrouRef = useRef(false);
  const reduireMouvement = useReducedMotion();

  const executer = async (action: () => Promise<void>) => {
    if (verrouRef.current) return;
    verrouRef.current = true;
    setOccupe(true);
    setErreur(null);
    try {
      await action();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Impossible d’enregistrer votre choix. Réessayez.");
    } finally {
      verrouRef.current = false;
      setOccupe(false);
    }
  };

  const progresser = (suivant: Demarrage) => {
    setSens(suivant.etape < etat.etape ? "retour" : "avant");
    return executer(async () => {
      await onProgression(suivant);
      setEtat(suivant);
    });
  };

  const entreeEtape = reduireMouvement
    ? FadeIn.duration(0)
    : sens === "retour"
      ? FadeInLeft.duration(280)
      : FadeInRight.duration(280);

  const selection = etat.selection;

  return (
    <View style={st.fond}>
      <FormulaireDefilant key={`etape-${etat.etape}`} contentContainerStyle={st.page}>
        {/* Progression + passer */}
        <View style={st.entete}>
          <View style={{ flex: 1, gap: S.xs }}>
            <Text style={st.compteur}>ÉTAPE {etat.etape + 1} SUR {ETAPES}</Text>
            <View style={st.jauge} accessibilityLabel={`Étape ${etat.etape + 1} sur ${ETAPES}`} accessibilityRole="progressbar">
              {Array.from({ length: ETAPES }).map((_, i) => (
                <View key={i} style={[st.segment, i <= etat.etape ? st.segmentActif : null]} />
              ))}
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Passer et explorer mon foyer"
            disabled={occupe}
            onPress={() => void executer(() => onTerminer([], "plus-tard"))}
            hitSlop={10}
            style={({ pressed }) => [st.passer, (pressed || occupe) && { opacity: 0.6 }]}
          >
            <Text style={st.passerTexte}>Passer</Text>
          </Pressable>
        </View>

        <Animated.View key={`contenu-${etat.etape}-${sens}`} entering={entreeEtape} style={{ gap: S.lg }}>
          {etat.etape === 0 ? (
            <>
              <Animated.View entering={reduireMouvement ? FadeIn.duration(0) : FadeInDown.delay(40).duration(420)} style={st.hero}>
                <View pointerEvents="none" style={st.decoA} />
                <View pointerEvents="none" style={st.decoB} />
                <Image source={require("../../assets/splash-icon.png")} style={st.logo} resizeMode="contain" accessibilityIgnoresInvertColors />
                <View style={{ gap: S.xs }}>
                  <Text style={st.heroTitre}>Un peu moins à penser.</Text>
                  <Text style={st.heroSousTitre}>Votre maison, bien tenue, jour après jour.</Text>
                </View>
                <View style={st.pilules}>
                  <View style={st.pilule}>
                    <View style={st.pointPilule} />
                    <Text style={st.piluleTexte}>Hors ligne</Text>
                  </View>
                  <View style={st.pilule}>
                    <View style={st.pointPilule} />
                    <Text style={st.piluleTexte}>Sans pub</Text>
                  </View>
                  <View style={st.pilule}>
                    <View style={st.pointPilule} />
                    <Text style={st.piluleTexte}>Données sur ce téléphone</Text>
                  </View>
                </View>
              </Animated.View>

              <View style={{ gap: S.sm }}>
                {ATOUTS.map((a, i) => (
                  <Animated.View
                    key={a.cle}
                    entering={reduireMouvement ? FadeIn.duration(0) : FadeInDown.delay(140 + i * 80).duration(360)}
                    style={st.carteAtout}
                  >
                    <View style={st.medaillon}>
                      <HugeiconsIcon icon={a.icone} size={20} color={C.primary} strokeWidth={1.9} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={T.titleSm}>{a.titre}</Text>
                      <Text style={T.labelMd}>{a.texte}</Text>
                    </View>
                  </Animated.View>
                ))}
              </View>

              <Animated.View
                entering={reduireMouvement ? FadeIn.duration(0) : FadeInDown.delay(400).duration(360)}
                style={st.note}
              >
                <HugeiconsIcon icon={Shield02Icon} size={18} color={C.primary} strokeWidth={1.8} />
                <Text style={[T.labelMd, { flex: 1, color: C.onSurfaceVariant }]}>
                  Tout reste sur cet appareil et fonctionne hors connexion ; pensez à exporter une copie de sauvegarde depuis les paramètres. L’IA est facultative : seul le texte que vous lui confiez est envoyé, les photos de tickets sont lues sur l’appareil.
                </Text>
              </Animated.View>

              <Animated.View entering={reduireMouvement ? FadeIn.duration(0) : FadeInDown.delay(470).duration(360)} style={{ gap: S.sm }}>
                <Bouton
                  texte="Choisir mes indispensables"
                  icone={ArrowRight02Icon}
                  iconeDroite
                  disabled={occupe}
                  onPress={() => void progresser({ ...etat, etape: 1 })}
                />
                <Bouton
                  texte="J’ai déjà une sauvegarde"
                  secondaire
                  disabled={occupe}
                  onPress={() => void executer(() => onTerminer([], "restaurer"))}
                />
              </Animated.View>
            </>
          ) : etat.etape === 1 ? (
            <>
              <View style={{ gap: S.xs }}>
                <Text style={T.display}>Vos indispensables</Text>
                <Text style={T.bodyVariant}>
                  Sélectionnez-en si vous le souhaitez. Ils seront ajoutés à la liste de fond et pourront apparaître dans les courses, jamais directement dans le stock.
                </Text>
              </View>

              <View style={st.ligneSelection}>
                <Text style={T.labelLg}>
                  {selection.length > 0 ? `${selection.length} indispensable${selection.length > 1 ? "s" : ""} sélectionné${selection.length > 1 ? "s" : ""}` : "Aucun pour l’instant"}
                </Text>
                <View style={st.etiquetteOptionnel}>
                  <Text style={st.etiquetteOptionnelTexte}>Optionnel</Text>
                </View>
              </View>

              <View style={st.chips}>
                {indispensables.map((nom, i) => (
                  <Animated.View
                    key={nom}
                    entering={reduireMouvement ? FadeIn.duration(0) : FadeInDown.delay(Math.min(i * 28, 260)).duration(260)}
                  >
                    <Chip
                      label={nom}
                      actif={selection.includes(nom)}
                      onPress={() => {
                        if (!occupe) {
                          void progresser({
                            ...etat,
                            selection: selection.includes(nom) ? selection.filter((n) => n !== nom) : [...selection, nom],
                          });
                        }
                      }}
                    />
                  </Animated.View>
                ))}
              </View>

              <View style={{ gap: S.sm }}>
                <Bouton
                  texte={selection.length ? "Continuer avec ma sélection" : "Continuer sans indispensable"}
                  icone={ArrowRight02Icon}
                  iconeDroite
                  disabled={occupe}
                  onPress={() => void progresser({ ...etat, etape: 2 })}
                />
                <Bouton texte="Revenir" secondaire icone={ArrowLeft02Icon} disabled={occupe} onPress={() => void progresser({ ...etat, etape: 0 })} />
              </View>
            </>
          ) : (
            <>
              <View style={{ gap: S.xs }}>
                <Text style={T.display}>Par quoi commencer ?</Text>
                <Text style={T.bodyVariant}>Un seul produit suffit pour commencer. Vous pourrez utiliser les autres méthodes ensuite.</Text>
              </View>

              <View style={{ gap: S.sm }}>
                {CHOIX.map((c, i) => (
                  <Animated.View
                    key={c.action}
                    entering={reduireMouvement ? FadeIn.duration(0) : FadeInDown.delay(80 + i * 80).duration(320)}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={c.titre}
                      disabled={occupe}
                      onPress={() => void executer(() => onTerminer(selection, c.action))}
                      style={({ pressed }) => [st.carteChoix, (pressed || occupe) && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}
                    >
                      <View style={st.medaillonChoix}>
                        <HugeiconsIcon icon={c.icone} size={22} color={C.primary} strokeWidth={1.9} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={T.titleSm}>{c.titre}</Text>
                        <Text style={T.labelMd}>{c.texte}</Text>
                      </View>
                      <HugeiconsIcon icon={ArrowRight02Icon} size={18} color={C.onSurfaceVariant} strokeWidth={1.9} />
                    </Pressable>
                  </Animated.View>
                ))}
              </View>

              <Bouton
                texte="Revenir à ma sélection"
                secondaire
                icone={ArrowLeft02Icon}
                disabled={occupe}
                onPress={() => void progresser({ ...etat, etape: 1 })}
              />
            </>
          )}

          <MessageErreur texte={erreur} />
        </Animated.View>
      </FormulaireDefilant>
    </View>
  );
}

const st = StyleSheet.create({
  fond: { flex: 1, backgroundColor: C.surface },
  page: { padding: S.page, paddingTop: S.lg, paddingBottom: 48, gap: S.lg },
  entete: { flexDirection: "row", alignItems: "center", gap: S.md },
  compteur: { ...T.labelMd, letterSpacing: 0.8, fontSize: 11, color: C.onSurfaceVariant },
  jauge: { flexDirection: "row", gap: 6, marginTop: 2 },
  segment: { flex: 1, height: 4, borderRadius: R.full, backgroundColor: C.surfaceContainer },
  segmentActif: { backgroundColor: C.primary },
  passer: { minHeight: 44, justifyContent: "center", paddingHorizontal: S.xs },
  passerTexte: { fontFamily: F.medium, fontSize: 14, color: C.onSurfaceVariant },
  hero: {
    backgroundColor: C.primary,
    borderRadius: R.carte,
    padding: S.xl,
    gap: S.md,
    overflow: "hidden",
    ...O.carte,
  },
  decoA: { position: "absolute", width: 210, height: 210, borderRadius: 105, backgroundColor: "rgba(30, 58, 95, 0.85)", right: -66, top: -86 },
  decoB: { position: "absolute", width: 150, height: 150, borderRadius: 75, backgroundColor: "rgba(251, 249, 245, 0.07)", left: -50, bottom: -60 },
  logo: { width: 76, height: 76 },
  heroTitre: { fontFamily: F.display, fontSize: 34, lineHeight: 38, letterSpacing: -0.4, color: C.onPrimary },
  heroSousTitre: { fontFamily: F.medium, fontSize: 15, lineHeight: 21, color: "#F2D9B8" },
  pilules: { flexDirection: "row", flexWrap: "wrap", gap: S.xs, marginTop: S.xs },
  pilule: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: S.sm,
    paddingVertical: 6,
    borderRadius: R.full,
    backgroundColor: "rgba(251, 249, 245, 0.1)",
  },
  pointPilule: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.accent },
  piluleTexte: { fontFamily: F.medium, fontSize: 11, color: "rgba(251, 249, 245, 0.9)" },
  carteAtout: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.md,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.lg,
    padding: S.md,
  },
  medaillon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: C.primaryTint,
    alignItems: "center",
    justifyContent: "center",
  },
  note: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: S.sm,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.md,
    padding: S.md,
  },
  ligneSelection: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: S.md },
  etiquetteOptionnel: { paddingHorizontal: S.sm, paddingVertical: 3, borderRadius: R.full, backgroundColor: C.surfaceContainer },
  etiquetteOptionnelTexte: { fontFamily: F.medium, fontSize: 11, color: C.onSurfaceVariant },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  carteChoix: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.md,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.lg,
    padding: S.md,
    minHeight: 72,
    ...O.carte,
  },
  medaillonChoix: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: C.primaryTint,
    alignItems: "center",
    justifyContent: "center",
  },
});
