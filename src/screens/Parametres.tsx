import { useEffect, useState, type ReactNode } from "react";
import { Linking, Platform, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { router } from "expo-router";

import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react-native";
import AirVentIcon from "@hugeicons/core-free-icons/AirVentIcon";
import Alert02Icon from "@hugeicons/core-free-icons/Alert02Icon";
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
import ArrowUp01Icon from "@hugeicons/core-free-icons/ArrowUp01Icon";
import BbqGrillIcon from "@hugeicons/core-free-icons/BbqGrillIcon";
import BellIcon from "@hugeicons/core-free-icons/BellIcon";
import BlenderIcon from "@hugeicons/core-free-icons/BlenderIcon";
import Bread01Icon from "@hugeicons/core-free-icons/Bread01Icon";
import Calendar01Icon from "@hugeicons/core-free-icons/Calendar01Icon";
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import ChefHatIcon from "@hugeicons/core-free-icons/ChefHatIcon";
import ChevronRightIcon from "@hugeicons/core-free-icons/ChevronRightIcon";
import CloudUploadIcon from "@hugeicons/core-free-icons/CloudUploadIcon";
import Coffee01Icon from "@hugeicons/core-free-icons/Coffee01Icon";
import CookingPotIcon from "@hugeicons/core-free-icons/CookingPotIcon";
import DishWasherIcon from "@hugeicons/core-free-icons/DishWasherIcon";
import FireIcon from "@hugeicons/core-free-icons/FireIcon";
import Fan01Icon from "@hugeicons/core-free-icons/Fan01Icon";
import Folder01Icon from "@hugeicons/core-free-icons/Folder01Icon";
import HangerIcon from "@hugeicons/core-free-icons/HangerIcon";
import HeaterIcon from "@hugeicons/core-free-icons/HeaterIcon";
import FryIcon from "@hugeicons/core-free-icons/FryIcon";
import KettleIcon from "@hugeicons/core-free-icons/KettleIcon";
import LogOutIcon from "@hugeicons/core-free-icons/LogOutIcon";
import Login01Icon from "@hugeicons/core-free-icons/Login01Icon";
import MapPinIcon from "@hugeicons/core-free-icons/MapPinIcon";
import MicrowaveIcon from "@hugeicons/core-free-icons/MicrowaveIcon";
import MinusSignIcon from "@hugeicons/core-free-icons/MinusSignIcon";
import MixerIcon from "@hugeicons/core-free-icons/MixerIcon";
import OvenIcon from "@hugeicons/core-free-icons/OvenIcon";
import PlayCircleIcon from "@hugeicons/core-free-icons/PlayCircleIcon";
import PlusSignIcon from "@hugeicons/core-free-icons/PlusSignIcon";
import Settings02Icon from "@hugeicons/core-free-icons/Settings02Icon";
import ShoppingCart01Icon from "@hugeicons/core-free-icons/ShoppingCart01Icon";
import SnowflakeIcon from "@hugeicons/core-free-icons/SnowflakeIcon";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import UserRemove01Icon from "@hugeicons/core-free-icons/UserRemove01Icon";
import VacuumCleanerIcon from "@hugeicons/core-free-icons/VacuumCleanerIcon";
import WashingMachineIcon from "@hugeicons/core-free-icons/WashingMachineIcon";

import { getDatabasePourFoyer } from "../db/client";
import type { Preferences, Rayon } from "../db/repositories/parametres";
import { preferencesSchema } from "../db/repositories/parametres";
import { lirePreferencesCuisine, sauverPreferencesCuisine, type PreferencesCuisine } from "../db/repositories/preferencesCuisine";
import { autoriserNotifications } from "../features/notifications";
import { supabase, supprimerCompte } from "../features/auth/supabase";
import { FormulaireDefilant } from "../ui/clavier";
import { Chip, EnteteRetour } from "../ui/composants";
import { Bouton, Champ } from "../ui/formulaires";
import { C, F, O, R, S, T } from "../ui/theme";

interface Props {
  foyerId: string;
  rappels: ReactNode;
  preferences: Preferences;
  rayons: Rayon[];
  connecte: boolean;
  onSauver: (p: Preferences, r: Rayon[]) => Promise<void>;
  onChangement: () => Promise<void>;
}

/** Équipements de cuisine : la clé correspond au libellé transmis à l'IA. */
const EQUIPEMENTS_CUISINE: { cle: string; label: string; icone: IconSvgElement }[] = [
  { cle: "four électrique", label: "Four", icone: OvenIcon },
  { cle: "micro-ondes", label: "Micro-ondes", icone: MicrowaveIcon },
  { cle: "air fryer", label: "Air fryer", icone: FryIcon },
  { cle: "friteuse", label: "Friteuse", icone: CookingPotIcon },
  { cle: "plaques de cuisson", label: "Plaques", icone: FireIcon },
  { cle: "blender", label: "Blender", icone: BlenderIcon },
  { cle: "robot pâtissier", label: "Robot pâtissier", icone: MixerIcon },
  { cle: "barbecue", label: "Barbecue", icone: BbqGrillIcon },
  { cle: "bouilloire", label: "Bouilloire", icone: KettleIcon },
  { cle: "cafetière", label: "Cafetière", icone: Coffee01Icon },
  { cle: "grille-pain", label: "Grille-pain", icone: Bread01Icon },
];

/** Machines et appareils de la maison (entretien, linge, ménage). */
const MACHINES_MAISON: { cle: string; label: string; icone: IconSvgElement }[] = [
  { cle: "lave-linge", label: "Lave-linge", icone: WashingMachineIcon },
  { cle: "sèche-linge", label: "Sèche-linge", icone: AirVentIcon },
  { cle: "lave-vaisselle", label: "Lave-vaisselle", icone: DishWasherIcon },
  { cle: "aspirateur", label: "Aspirateur", icone: VacuumCleanerIcon },
  { cle: "fer à repasser", label: "Fer à repasser", icone: HangerIcon },
  { cle: "ventilateur", label: "Ventilateur", icone: Fan01Icon },
  { cle: "climatiseur", label: "Climatiseur", icone: SnowflakeIcon },
  { cle: "chauffage", label: "Chauffage", icone: HeaterIcon },
];

const EQUIPEMENTS = [...EQUIPEMENTS_CUISINE, ...MACHINES_MAISON];

const JOURS = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];

function Separateur() {
  return <View style={st.separateur} />;
}

function Section({ icone, titre, description, children }: { icone: IconSvgElement; titre: string; description?: string; children: ReactNode }) {
  return (
    <View style={st.section}>
      <View style={st.sectionEntete}>
        <View style={st.medaillonSection}>
          <HugeiconsIcon icon={icone} size={18} color={C.primary} strokeWidth={1.9} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={T.titleMd}>{titre}</Text>
          {description ? <Text style={T.labelMd}>{description}</Text> : null}
        </View>
      </View>
      <View>{children}</View>
    </View>
  );
}

function LigneLien({
  icone,
  titre,
  sousTitre,
  onPress,
  ton,
}: {
  icone: IconSvgElement;
  titre: string;
  sousTitre?: string;
  onPress: () => void;
  ton?: "danger";
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [st.ligne, pressed && { backgroundColor: C.surfaceLow }]}
    >
      <View style={[st.medaillonLigne, ton === "danger" && { backgroundColor: C.errorTint }]}>
        <HugeiconsIcon icon={icone} size={18} color={ton === "danger" ? C.error : C.primary} strokeWidth={1.9} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[T.titleSm, ton === "danger" && { color: C.error }]}>{titre}</Text>
        {sousTitre ? <Text style={T.labelMd}>{sousTitre}</Text> : null}
      </View>
      <HugeiconsIcon icon={ChevronRightIcon} size={18} color={C.onSurfaceVariant} strokeWidth={1.9} />
    </Pressable>
  );
}

function LigneSwitch({
  titre,
  sousTitre,
  value,
  onValueChange,
  disabled,
}: {
  titre: string;
  sousTitre: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={st.ligne}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={T.titleSm}>{titre}</Text>
        <Text style={T.labelMd}>{sousTitre}</Text>
      </View>
      <Switch accessibilityLabel={titre} value={value} onValueChange={onValueChange} disabled={disabled} />
    </View>
  );
}

function GrilleEquipements({
  liste,
  equipements,
  onBasculer,
}: {
  liste: { cle: string; label: string; icone: IconSvgElement }[];
  equipements: string[];
  onBasculer: (cle: string) => void;
}) {
  return (
    <View style={st.grilleEquipements}>
      {liste.map((e) => {
        const actif = equipements.includes(e.cle);
        return (
          <Pressable
            key={e.cle}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: actif }}
            accessibilityLabel={`${e.label}${actif ? ", disponible" : ""}`}
            onPress={() => onBasculer(e.cle)}
            style={({ pressed }) => [st.tuileEquipement, actif && st.tuileEquipementActive, pressed && { opacity: 0.85 }]}
          >
            {actif ? (
              <View style={st.cocheEquipement}>
                <HugeiconsIcon icon={Tick02Icon} size={11} color={C.onPrimary} strokeWidth={2.8} />
              </View>
            ) : null}
            <View style={[st.iconeEquipement, actif && { backgroundColor: C.surfaceLowest }]}>
              <HugeiconsIcon icon={e.icone} size={22} color={actif ? C.primary : C.onSurfaceVariant} strokeWidth={1.8} />
            </View>
            <Text
              style={[T.labelMd, { textAlign: "center", color: actif ? C.primary : C.onSurfaceVariant, fontFamily: actif ? F.semibold : F.medium }]}
              numberOfLines={2}
            >
              {e.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ParametresScreen({ foyerId, rappels, preferences, rayons, connecte, onSauver, onChangement }: Props) {
  const [valeurs, setValeurs] = useState(preferences);
  const [ordre, setOrdre] = useState(rayons);
  const [seuil, setSeuil] = useState(String(preferences.seuilCourses));
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const [confirmationSuppression, setConfirmationSuppression] = useState(false);
  const [suppressionEnCours, setSuppressionEnCours] = useState(false);
  const [erreurSuppression, setErreurSuppression] = useState<string | null>(null);

  const [cuisine, setCuisine] = useState<PreferencesCuisine | null>(null);
  const [equipements, setEquipements] = useState<string[]>([]);
  const [autres, setAutres] = useState<string[]>([]);
  const [nouvelAppareil, setNouvelAppareil] = useState("");

  useEffect(() => {
    let actif = true;
    void (async () => {
      try {
        const { db } = await getDatabasePourFoyer(foyerId);
        const p = await lirePreferencesCuisine(db, foyerId);
        if (!actif) return;
        const connues = new Set(EQUIPEMENTS.map((e) => e.cle));
        const normalises = p.equipements.map((e) => (connues.has(e.toLowerCase()) ? e.toLowerCase() : e));
        setCuisine({ ...p, equipements: normalises });
        setEquipements(normalises.filter((e) => connues.has(e)));
        setAutres(Array.from(new Set(normalises.filter((e) => !connues.has(e)))));
      } catch {
        // Préférences cuisine illisibles : la section équipement reste vide, le reste fonctionne.
      }
    })();
    return () => {
      actif = false;
    };
  }, [foyerId]);

  const seuilNum = Math.min(100, Math.max(1, Number.parseInt(seuil, 10) || preferences.seuilCourses));
  const basculerEquipement = (cle: string) =>
    setEquipements((avant) => (avant.includes(cle) ? avant.filter((e) => e !== cle) : [...avant, cle]));
  const customLibres = autres.map((s) => s.trim()).filter((s) => s.length > 0 && !EQUIPEMENTS.some((e) => e.cle === s.toLowerCase()));
  const nombreEquipements = equipements.length + customLibres.length;
  const ajouterAppareil = () => {
    const valeur = nouvelAppareil.trim();
    if (!valeur) return;
    const connue = EQUIPEMENTS.find((e) => e.cle === valeur.toLowerCase() || e.label.toLowerCase() === valeur.toLowerCase());
    if (connue) {
      if (!equipements.includes(connue.cle)) {
        if (nombreEquipements >= 20) { setErreur("20 appareils maximum : retirez-en quelques-uns."); return; }
        setEquipements((avant) => [...avant, connue.cle]);
      }
    } else if (!customLibres.some((a) => a.toLowerCase() === valeur.toLowerCase())) {
      if (nombreEquipements >= 20) { setErreur("20 appareils maximum : retirez-en quelques-uns."); return; }
      setAutres((avant) => [...avant, valeur]);
    }
    setErreur(null);
    setNouvelAppareil("");
  };
  const retirerAppareil = (nom: string) => setAutres((avant) => avant.filter((a) => a !== nom));
  const deplacerRayon = (index: number, delta: number) => {
    const cible = index + delta;
    if (cible < 0 || cible >= ordre.length) return;
    const copie = [...ordre];
    [copie[index], copie[cible]] = [copie[cible], copie[index]];
    setOrdre(copie);
  };

  const sauver = async () => {
    if (enCours) return;
    setErreur(null);
    setMessage(null);
    setEnCours(true);
    try {
      const p = preferencesSchema.parse({ ...valeurs, seuilCourses: Number(seuil), devise: valeurs.devise.toUpperCase() });
      if (p.notifications && !(await autoriserNotifications())) throw new Error("Notifications non autorisées. Activez-les dans les réglages du téléphone ou désactivez ce choix.");
      await onSauver(p, ordre);
      if (cuisine) {
        const liste = [...equipements, ...customLibres];
        if (liste.length > 20) throw new Error("20 équipements maximum : retirez-en quelques-uns.");
        const { db } = await getDatabasePourFoyer(foyerId);
        await sauverPreferencesCuisine(db, foyerId, { ...cuisine, configurees: true, equipements: liste });
        await onChangement();
      }
      setMessage("Paramètres enregistrés.");
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Enregistrement impossible.");
    } finally {
      setEnCours(false);
    }
  };

  const supprimerMonCompte = async () => {
    setErreurSuppression(null);
    setSuppressionEnCours(true);
    try {
      await supprimerCompte();
      setConfirmationSuppression(false);
      router.navigate("/");
    } catch (e) {
      setErreurSuppression(e instanceof Error ? e.message : "Suppression du compte impossible.");
    } finally {
      setSuppressionEnCours(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <EnteteRetour titre="Paramètres" onRetour={() => router.navigate("/")} />
      <FormulaireDefilant contentContainerStyle={st.page} showsVerticalScrollIndicator={false}>
        <Text style={T.bodyVariant}>Réglez votre foyer, vos rappels et vos appareils. Tout reste sur ce téléphone.</Text>

        {/* Foyer, données & compte */}
        <Section icone={Folder01Icon} titre="Foyer & données" description="Sauvegardes, démarrage, préférences et compte IA.">
          <LigneLien
            icone={CloudUploadIcon}
            titre="Sauvegardes et foyers conservés"
            sousTitre="Copie de sécurité, restauration, changer de foyer"
            onPress={() => router.push("/sauvegardes")}
          />
          <Separateur />
          <LigneLien
            icone={PlayCircleIcon}
            titre="Revoir le démarrage accompagné"
            sousTitre="Rejouer la visite guidée initiale"
            onPress={() => router.push("/demarrage")}
          />
          <Separateur />
          <LigneLien
            icone={ChefHatIcon}
            titre="Préférences cuisine"
            sousTitre="Allergies, régime, portions, temps de cuisine"
            onPress={() => router.push({ pathname: "/preferences-cuisine", params: { retour: "parametres" } })}
          />
          <Separateur />
          <LigneLien
            icone={connecte ? LogOutIcon : Login01Icon}
            titre={connecte ? "Se déconnecter" : "Se connecter pour l’IA"}
            sousTitre={
              connecte
                ? "Le foyer local reste conservé après déconnexion"
                : "L’IA (ticket, dictée, assistant, astuces) demande un compte"
            }
            ton={connecte ? "danger" : undefined}
            onPress={() => {
              if (connecte) void supabase?.auth.signOut().then(() => router.navigate("/"));
              else router.push("/connexion");
            }}
          />
          {connecte ? (
            <>
              <Separateur />
              <LigneLien
                icone={UserRemove01Icon}
                titre="Supprimer mon compte"
                sousTitre="Efface le compte IA et son quota ; le foyer reste sur ce téléphone"
                ton="danger"
                onPress={() => {
                  setErreurSuppression(null);
                  setMessage(null);
                  setConfirmationSuppression(true);
                }}
              />
              {confirmationSuppression ? (
                <View style={st.confirmation}>
                  <View style={{ flexDirection: "row", gap: S.sm, alignItems: "flex-start" }}>
                    <HugeiconsIcon icon={Alert02Icon} size={18} color={C.error} strokeWidth={1.9} />
                    <View style={{ flex: 1, gap: S.xs }}>
                      <Text style={[T.titleSm, { color: C.error }]}>Supprimer définitivement votre compte ?</Text>
                      <Text style={T.labelMd}>
                        Adresse e-mail, identifiants et compteur d’appels IA seront effacés. Le stock, les courses, les recettes et les menus de ce téléphone ne sont pas supprimés.
                      </Text>
                    </View>
                  </View>
                  {erreurSuppression ? <Text accessibilityRole="alert" style={[T.labelMd, { color: C.error }]}>{erreurSuppression}</Text> : null}
                  <View style={{ flexDirection: "row", gap: S.sm }}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={suppressionEnCours}
                      onPress={() => {
                        setConfirmationSuppression(false);
                        setErreurSuppression(null);
                      }}
                      style={({ pressed }) => [st.boutonConfirmer, { backgroundColor: C.surfaceLowest, borderColor: C.outlineVariant, borderWidth: 1 }, pressed && { opacity: 0.8 }]}
                    >
                      <Text style={[T.labelLg, { color: C.primary }]}>Annuler</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Supprimer définitivement le compte"
                      disabled={suppressionEnCours}
                      onPress={() => void supprimerMonCompte()}
                      style={({ pressed }) => [st.boutonConfirmer, { backgroundColor: C.error }, (pressed || suppressionEnCours) && { opacity: 0.8 }]}
                    >
                      <Text style={[T.labelLg, { color: "#FFFFFF" }]}>{suppressionEnCours ? "Suppression…" : "Supprimer définitivement"}</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </>
          ) : null}
        </Section>

        {/* Électroménagers & machines */}
        <Section icone={ChefHatIcon} titre="Électroménagers & machines" description="Cochez ce que vous avez à la maison, ou ajoutez un appareil qui n’est pas dans la liste.">
          <View style={{ padding: S.lg, paddingTop: S.md, gap: S.md }}>
            <Text style={st.sousTitreGroupe}>Cuisine</Text>
            <GrilleEquipements liste={EQUIPEMENTS_CUISINE} equipements={equipements} onBasculer={basculerEquipement} />
            <Separateur />
            <Text style={st.sousTitreGroupe}>Maison</Text>
            <GrilleEquipements liste={MACHINES_MAISON} equipements={equipements} onBasculer={basculerEquipement} />
            <Separateur />
            <Text style={T.labelLg}>Ajouter un appareil</Text>
            <View style={{ flexDirection: "row", gap: S.sm, alignItems: "center" }}>
              <TextInput
                accessibilityLabel="Nom d’un appareil à ajouter"
                value={nouvelAppareil}
                onChangeText={setNouvelAppareil}
                onSubmitEditing={ajouterAppareil}
                editable={!enCours}
                maxLength={60}
                placeholder="Ex. machine à laver…"
                placeholderTextColor={C.onSurfaceVariant}
                returnKeyType="done"
                style={st.champAppareil}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Ajouter cet appareil"
                disabled={enCours || !nouvelAppareil.trim()}
                onPress={ajouterAppareil}
                style={({ pressed }) => [st.boutonAjouter, (enCours || !nouvelAppareil.trim()) && { opacity: 0.45 }, pressed && { opacity: 0.8 }]}
              >
                <Text style={[T.labelLg, { color: C.onPrimary }]}>Ajouter</Text>
              </Pressable>
            </View>
            {customLibres.length > 0 ? (
              <View style={st.puces}>
                {customLibres.map((nom) => (
                  <View key={nom} style={st.puce}>
                    <Text style={[T.labelMd, { color: C.primary, fontFamily: F.semibold }]}>{nom}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Retirer ${nom}`}
                      hitSlop={8}
                      onPress={() => retirerAppareil(nom)}
                    >
                      <HugeiconsIcon icon={Cancel01Icon} size={14} color={C.primary} strokeWidth={2} />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}
            <Text style={st.aide}>
              {nombreEquipements} appareil{nombreEquipements > 1 ? "s" : ""} sélectionné{nombreEquipements > 1 ? "s" : ""} · les appareils ajoutés apparaissent aussi dans « Préférences cuisine ». Enregistré avec le bouton « Enregistrer les réglages » en bas de page.
            </Text>
          </View>
        </Section>

        {/* Absence & rythme */}
        <Section icone={Calendar01Icon} titre="Absence & rythme" description="Les rappels s’adaptent à vos horaires hors de la maison.">
          <View style={st.bloc}>
            <Text style={T.labelLg}>Plage d’absence</Text>
            <View style={{ flexDirection: "row", gap: S.sm }}>
              <View style={{ flex: 1 }}>
                <Champ
                  label="Début (HH:MM)"
                  accessibilityLabel="Début d’absence"
                  value={valeurs.absenceDebut}
                  onChangeText={(v) => setValeurs((p) => ({ ...p, absenceDebut: v }))}
                  editable={!enCours}
                  maxLength={5}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Champ
                  label="Fin (HH:MM)"
                  accessibilityLabel="Fin d’absence"
                  value={valeurs.absenceFin}
                  onChangeText={(v) => setValeurs((p) => ({ ...p, absenceFin: v }))}
                  editable={!enCours}
                  maxLength={5}
                />
              </View>
            </View>
            <Text style={st.aide}>Heures locales au format HH:MM. Les créneaux traversant minuit sont acceptés.</Text>
          </View>
          <Separateur />
          <View style={st.bloc}>
            <Text style={T.labelLg}>Jours d’absence</Text>
            <View style={st.chips}>
              {JOURS.map((jour, i) => (
                <Chip
                  key={jour}
                  label={jour}
                  actif={valeurs.joursAbsence.includes(i)}
                  onPress={() =>
                    setValeurs((p) => ({
                      ...p,
                      joursAbsence: p.joursAbsence.includes(i) ? p.joursAbsence.filter((j) => j !== i) : [...p.joursAbsence, i],
                    }))
                  }
                />
              ))}
            </View>
          </View>
        </Section>

        {/* Rappels & notifications */}
        <Section icone={BellIcon} titre="Rappels & notifications" description="Quand et comment Doma vous rappelle le stock et les courses.">
          <LigneSwitch
            titre="Notifications locales"
            sousTitre="Rappels de péremption, de courses et de ménage"
            value={valeurs.notifications}
            onValueChange={(v) => setValeurs((p) => ({ ...p, notifications: v }))}
            disabled={Platform.OS === "web"}
          />
          <Separateur />
          <View style={st.ligne}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={T.titleSm}>Rappel péremption</Text>
              <Text style={T.labelMd}>Heure du rappel du matin (HH:MM)</Text>
            </View>
            <TextInput
              accessibilityLabel="Rappel péremption"
              value={valeurs.rappelMatin}
              onChangeText={(v) => setValeurs((p) => ({ ...p, rappelMatin: v }))}
              editable={!enCours}
              maxLength={5}
              style={st.champHeure}
            />
          </View>
          <Separateur />
          <View style={st.ligne}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={T.titleSm}>Rappel courses</Text>
              <Text style={T.labelMd}>Heure du rappel courses (HH:MM)</Text>
            </View>
            <TextInput
              accessibilityLabel="Rappel courses"
              value={valeurs.rappelCourses}
              onChangeText={(v) => setValeurs((p) => ({ ...p, rappelCourses: v }))}
              editable={!enCours}
              maxLength={5}
              style={st.champHeure}
            />
          </View>
          <Separateur />
          <View style={st.ligne}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={T.titleSm}>Seuil du rappel courses</Text>
              <Text style={T.labelMd}>Rappel quand la liste contient au moins ce nombre d’articles</Text>
            </View>
            <View style={st.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Diminuer le seuil d’articles"
                disabled={enCours || seuilNum <= 1}
                onPress={() => setSeuil(String(Math.max(1, seuilNum - 1)))}
                style={({ pressed }) => [st.stepperBouton, seuilNum <= 1 && { opacity: 0.35 }, pressed && { opacity: 0.7 }]}
              >
                <HugeiconsIcon icon={MinusSignIcon} size={16} color={C.primary} strokeWidth={2.2} />
              </Pressable>
              <Text style={st.stepperValeur}>{seuilNum}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Augmenter le seuil d’articles"
                disabled={enCours || seuilNum >= 100}
                onPress={() => setSeuil(String(Math.min(100, seuilNum + 1)))}
                style={({ pressed }) => [st.stepperBouton, seuilNum >= 100 && { opacity: 0.35 }, pressed && { opacity: 0.7 }]}
              >
                <HugeiconsIcon icon={PlusSignIcon} size={16} color={C.primary} strokeWidth={2.2} />
              </Pressable>
            </View>
          </View>
          <Separateur />
          <LigneSwitch
            titre="Rappel courses pendant l’absence"
            sousTitre="Autoriser le rappel courses même pendant la plage d’absence"
            value={valeurs.exceptionCourses}
            onValueChange={(v) => setValeurs((p) => ({ ...p, exceptionCourses: v }))}
          />
          <Separateur />
          <LigneLien
            icone={Settings02Icon}
            titre="Réglages des autorisations"
            sousTitre="Ouvrir les réglages de notifications de l’appareil"
            onPress={() => void Linking.openSettings().catch(() => setErreur("Ouvrez les réglages de votre appareil."))}
          />
        </Section>

        {/* Prochains rappels */}
        <Section icone={BellIcon} titre="Vos prochains rappels" description="Ce que Doma programme selon votre stock et vos réglages.">
          <View style={{ padding: S.lg, paddingTop: S.md }}>{rappels}</View>
        </Section>

        {/* Localisation & devise */}
        <Section icone={MapPinIcon} titre="Localisation & devise" description="Sert aux prix indicatifs et aux idées de plats de votre région.">
          <View style={st.ligne}>
            <Text style={[T.titleSm, { flex: 1 }]}>Pays ou ville</Text>
            <TextInput
              accessibilityLabel="Pays ou ville"
              value={valeurs.localisation}
              onChangeText={(v) => setValeurs((p) => ({ ...p, localisation: v }))}
              editable={!enCours}
              maxLength={100}
              style={[st.champHeure, { width: 130 }]}
            />
          </View>
          <Separateur />
          <View style={st.ligne}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={T.titleSm}>Devise</Text>
              <Text style={T.labelMd}>Code à trois lettres (ex. CDF, EUR)</Text>
            </View>
            <TextInput
              accessibilityLabel="Devise (ex. CDF)"
              value={valeurs.devise}
              onChangeText={(v) => setValeurs((p) => ({ ...p, devise: v }))}
              editable={!enCours}
              autoCapitalize="characters"
              maxLength={3}
              style={[st.champHeure, { width: 84, textTransform: "uppercase" }]}
            />
          </View>
        </Section>

        {/* Rayons */}
        <Section icone={ShoppingCart01Icon} titre="Ordre des rayons" description="Ordre de parcours du magasin, utilisé pour trier la liste de courses.">
          {ordre.map((rayon, i) => (
            <View key={rayon.id}>
              {i > 0 ? <Separateur /> : null}
              <View style={st.ligne}>
                <View style={st.numRayon}>
                  <Text style={st.numRayonTexte}>{i + 1}</Text>
                </View>
                <TextInput
                  accessibilityLabel={`Nom du rayon ${i + 1}`}
                  value={rayon.nom}
                  onChangeText={(nom) => setOrdre((avant) => avant.map((r) => (r.id === rayon.id ? { ...r, nom } : r)))}
                  style={st.champRayon}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Monter ${rayon.nom}`}
                  disabled={i === 0}
                  onPress={() => deplacerRayon(i, -1)}
                  style={({ pressed }) => [st.boutonFleche, i === 0 && { opacity: 0.35 }, pressed && { opacity: 0.7 }]}
                >
                  <HugeiconsIcon icon={ArrowUp01Icon} size={16} color={C.primary} strokeWidth={2.2} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Descendre ${rayon.nom}`}
                  disabled={i === ordre.length - 1}
                  onPress={() => deplacerRayon(i, 1)}
                  style={({ pressed }) => [st.boutonFleche, i === ordre.length - 1 && { opacity: 0.35 }, pressed && { opacity: 0.7 }]}
                >
                  <HugeiconsIcon icon={ArrowDown01Icon} size={16} color={C.primary} strokeWidth={2.2} />
                </Pressable>
              </View>
            </View>
          ))}
        </Section>

        {/* Enregistrement */}
        <View style={{ gap: S.sm }}>
          {erreur ? <Text accessibilityRole="alert" style={[T.bodyVariant, { color: C.error }]}>{erreur}</Text> : null}
          {message ? (
            <View style={st.feedback} accessibilityLiveRegion="polite">
              <HugeiconsIcon icon={Tick02Icon} size={18} color={C.success} strokeWidth={2} />
              <Text style={[T.labelLg, { color: C.success, flex: 1 }]}>{message}</Text>
            </View>
          ) : null}
          <Bouton texte={enCours ? "Enregistrement…" : "Enregistrer les réglages"} icone={Tick02Icon} disabled={enCours} onPress={() => void sauver()} />
          <Text style={[T.labelMd, { textAlign: "center" }]}>
            Le foyer est enregistré sur ce téléphone. La connexion protège uniquement les fonctions IA ; elle ne synchronise pas le stock.
          </Text>
        </View>
      </FormulaireDefilant>
    </View>
  );
}

const st = StyleSheet.create({
  page: { padding: S.page, gap: S.lg, paddingBottom: 80 },
  section: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.carte,
    overflow: "hidden",
    ...O.carte,
  },
  sectionEntete: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.md,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
    backgroundColor: C.surfaceLow,
    borderBottomWidth: 1,
    borderBottomColor: C.hairline,
  },
  medaillonSection: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: C.primaryTint,
    alignItems: "center",
    justifyContent: "center",
  },
  separateur: { height: 1, backgroundColor: C.hairline },
  ligne: { flexDirection: "row", alignItems: "center", gap: S.md, paddingHorizontal: S.lg, paddingVertical: S.md, minHeight: 60 },
  medaillonLigne: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: C.surfaceLow,
    alignItems: "center",
    justifyContent: "center",
  },
  champHeure: {
    width: 80,
    textAlign: "center",
    paddingHorizontal: S.sm,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: C.outline,
    borderRadius: R.md,
    backgroundColor: C.surfaceLowest,
    fontSize: 15,
    color: C.onSurface,
    fontFamily: F.medium,
  },
  aide: { ...T.labelMd, color: C.onSurfaceVariant },
  chipLabel: { fontFamily: F.medium },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  bloc: { paddingHorizontal: S.lg, paddingVertical: S.md, gap: S.sm },
  sousTitreGroupe: { ...T.labelLg, color: C.onSurfaceVariant, textTransform: "uppercase", letterSpacing: 0.6, fontSize: 12 },
  champAppareil: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: S.md,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: C.outline,
    borderRadius: R.md,
    backgroundColor: C.surfaceLowest,
    fontSize: 15,
    color: C.onSurface,
    fontFamily: F.regular,
  },
  boutonAjouter: {
    minHeight: 46,
    paddingHorizontal: S.lg,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: R.md,
    backgroundColor: C.primary,
  },
  puces: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  puce: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: S.md,
    paddingVertical: 7,
    borderRadius: R.full,
    backgroundColor: C.primaryTint,
    borderWidth: 1,
    borderColor: C.primary,
  },
  grilleEquipements: { flexDirection: "row", flexWrap: "wrap", gap: S.sm },
  tuileEquipement: {
    width: "31%",
    minHeight: 92,
    alignItems: "center",
    justifyContent: "center",
    gap: S.xs,
    paddingHorizontal: S.xs,
    paddingVertical: S.sm,
    borderRadius: R.md,
    borderWidth: 1,
    borderColor: C.hairline,
    backgroundColor: C.surfaceLow,
  },
  tuileEquipementActive: { backgroundColor: C.primaryTint, borderColor: C.primary },
  cocheEquipement: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 18,
    height: 18,
    borderRadius: R.full,
    backgroundColor: C.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  iconeEquipement: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.surfaceLowest,
  },
  stepper: { flexDirection: "row", alignItems: "center", gap: S.sm },
  stepperBouton: {
    width: 36,
    height: 36,
    borderRadius: R.sm,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    backgroundColor: C.surfaceLow,
    alignItems: "center",
    justifyContent: "center",
  },
  stepperValeur: { minWidth: 28, textAlign: "center", fontFamily: F.semibold, fontSize: 15, color: C.onSurface },
  numRayon: { width: 26, height: 26, borderRadius: 9, backgroundColor: C.primaryTint, alignItems: "center", justifyContent: "center" },
  numRayonTexte: { fontFamily: F.semibold, fontSize: 12, color: C.primary },
  champRayon: {
    flex: 1,
    paddingHorizontal: S.sm,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: R.md,
    backgroundColor: C.surfaceLow,
    fontSize: 14,
    color: C.onSurface,
    fontFamily: F.regular,
  },
  boutonFleche: {
    width: 36,
    height: 36,
    borderRadius: R.sm,
    borderWidth: 1,
    borderColor: C.hairline,
    backgroundColor: C.surfaceLow,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmation: {
    margin: S.md,
    marginTop: 0,
    padding: S.md,
    gap: S.md,
    borderRadius: R.md,
    borderWidth: 1,
    borderColor: "#F0C9C5",
    backgroundColor: C.errorTint,
  },
  boutonConfirmer: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
    borderRadius: R.md,
  },
  feedback: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.sm,
    backgroundColor: C.successTint,
    borderWidth: 1,
    borderColor: "#C6E2CF",
    borderRadius: R.md,
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
  },
});
