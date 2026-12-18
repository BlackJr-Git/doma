import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react-native";
import ArrowLeft01Icon from "@hugeicons/core-free-icons/ArrowLeft01Icon";
import BubbleChatIcon from "@hugeicons/core-free-icons/BubbleChatIcon";
import CleaningBucketIcon from "@hugeicons/core-free-icons/CleaningBucketIcon";
import CloudOffIcon from "@hugeicons/core-free-icons/CloudOffIcon";
import CottageIcon from "@hugeicons/core-free-icons/CottageIcon";
import FridgeIcon from "@hugeicons/core-free-icons/FridgeIcon";
import Home01Icon from "@hugeicons/core-free-icons/Home01Icon";
import LogOutIcon from "@hugeicons/core-free-icons/LogOutIcon";
import ShoppingCart01Icon from "@hugeicons/core-free-icons/ShoppingCart01Icon";
import Restaurant01Icon from "@hugeicons/core-free-icons/Restaurant01Icon";
import Settings02Icon from "@hugeicons/core-free-icons/Settings02Icon";

import { C, F, R, S, T } from "./theme";

export type Onglet = "accueil" | "stock" | "courses" | "menus" | "menage" | "assistant";

/** En-tête des écrans racine : marque Doma + pastille de statut (+ déconnexion). */
export function Entete({ statut, onDeconnexion, onParametres }: { statut: string; onDeconnexion?: () => void; onParametres?: () => void }) {
  return (
    <View style={st.entete}>
      <View style={st.marque}>
        <View style={st.logo}>
          <HugeiconsIcon icon={CottageIcon} size={18} color={C.onPrimary} strokeWidth={1.8} />
        </View>
        <Text style={st.marqueTexte}>Doma</Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={st.piluleStatut}>
          <HugeiconsIcon icon={CloudOffIcon} size={14} color={C.success} strokeWidth={1.8} />
          <Text style={[T.labelMd, { color: C.onSurfaceVariant }]}>{statut}</Text>
        </View>
        {onParametres ? (
          <Pressable
            onPress={onParametres}
            accessibilityRole="button"
            accessibilityLabel="Paramètres"
            hitSlop={8}
            style={({ pressed }) => [st.boutonDeconnexion, pressed && { backgroundColor: C.surfaceContainer }]}
          >
            <HugeiconsIcon icon={Settings02Icon} size={16} color={C.onSurfaceVariant} strokeWidth={1.8} />
          </Pressable>
        ) : null}
        {onDeconnexion ? (
          <Pressable
            onPress={onDeconnexion}
            accessibilityRole="button"
            accessibilityLabel="Se déconnecter"
            hitSlop={8}
            style={({ pressed }) => [st.boutonDeconnexion, pressed && { backgroundColor: C.surfaceContainer }]}
          >
            <HugeiconsIcon icon={LogOutIcon} size={16} color={C.onSurfaceVariant} strokeWidth={1.8} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** En-tête d'un flux contextuel : bouton retour + titre. */
export function EnteteRetour({
  titre,
  droite,
  onRetour,
}: {
  titre: string;
  droite?: string;
  onRetour: () => void;
}) {
  return (
    <View style={st.entete}>
      <View style={st.marque}>
        <Pressable
          onPress={onRetour}
          accessibilityRole="button"
          accessibilityLabel="Retour"
          style={({ pressed }) => [st.retour, pressed && { backgroundColor: C.surfaceContainer }]}
        >
          <HugeiconsIcon icon={ArrowLeft01Icon} size={20} color={C.onSurface} strokeWidth={1.8} />
        </Pressable>
        <Text style={st.marqueTexte}>{titre}</Text>
      </View>
      {droite ? <Text style={[T.monoSm, { color: C.onSurfaceVariant }]}>{droite}</Text> : null}
    </View>
  );
}

/** Pilule de filtre (magasin ou zone). */
export function Chip({
  label,
  actif,
  onPress,
}: {
  label: string;
  actif?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!actif }}
      style={({ pressed }) => [
        st.chip,
        actif
          ? { backgroundColor: C.primary, borderColor: C.primary }
          : { backgroundColor: C.surfaceLowest, borderColor: C.outlineVariant },
        pressed && { opacity: 0.85 },
      ]}
    >
      <Text style={[T.labelMd, { color: actif ? C.onPrimary : C.onSurface }]}>{label}</Text>
    </Pressable>
  );
}

/** Pilule d'action avec icône (Photo ticket, Dicter, Ajouter…). */
export function ChipAction({
  label,
  icone,
  onPress,
  prioritaire,
}: {
  label: string;
  icone: IconSvgElement;
  onPress: () => void;
  prioritaire?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        st.chipAction,
        prioritaire
          ? { backgroundColor: C.primary, borderColor: C.primary }
          : { backgroundColor: C.surfaceLowest, borderColor: C.outlineVariant },
        pressed && { opacity: 0.85 },
      ]}
    >
      <HugeiconsIcon
        icon={icone}
        size={16}
        color={prioritaire ? C.onPrimary : C.primary}
        strokeWidth={1.8}
      />
      <Text style={[T.labelMd, { color: prioritaire ? C.onPrimary : C.primary }]}>{label}</Text>
    </Pressable>
  );
}

/** Bandeau de confirmation éphémère. */
export function Banniere({ texte, onFermer }: { texte: string; onFermer: () => void }) {
  return (
    <Pressable onPress={onFermer} style={st.banniere}>
      <Text style={[T.labelLg, { color: C.success, flex: 1 }]}>{texte}</Text>
      <Text style={[T.labelMd, { color: C.success }]}>OK</Text>
    </Pressable>
  );
}

/** Toast bas, discret, au-dessus de la barre de navigation (disparaît seul). */
export function Toast({ texte }: { texte: string | null }) {
  if (!texte) return null;
  return (
    <View pointerEvents="none" style={st.toastZone}>
      <View style={st.toast}>
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[T.labelLg, { color: C.onPrimary }]}>{texte}</Text>
      </View>
    </View>
  );
}

/** Carte de section (fond blanc, bordure fine). */
export function Carte({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[st.carte, style]}>{children}</View>;
}

const ONGLETS: { cle: Onglet; label: string; icone: IconSvgElement }[] = [
  { cle: "accueil", label: "Accueil", icone: Home01Icon },
  { cle: "stock", label: "Stock", icone: FridgeIcon },
  { cle: "courses", label: "Courses", icone: ShoppingCart01Icon },
  { cle: "menus", label: "Menus", icone: Restaurant01Icon },
  { cle: "menage", label: "Ménage", icone: CleaningBucketIcon },
  { cle: "assistant", label: "Assistant", icone: BubbleChatIcon },
];

/** Barre de navigation principale. */
export function NavBas({ onglet, onChange }: { onglet: Onglet; onChange: (o: Onglet) => void }) {
  return (
    <View style={st.nav}>
      {ONGLETS.map((o) => {
        const actif = onglet === o.cle;
        return (
          <Pressable
            key={o.cle}
            onPress={() => onChange(o.cle)}
            accessibilityRole="tab"
            accessibilityState={{ selected: actif }}
            style={[st.onglet, actif && st.ongletActif]}
          >
            <HugeiconsIcon
              icon={o.icone}
              size={22}
              color={actif ? C.primary : C.onSurfaceVariant}
              strokeWidth={actif ? 2.2 : 1.8}
            />
            <Text style={[T.labelMd, { color: actif ? C.primary : C.onSurfaceVariant }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  entete: {
    backgroundColor: C.surface,
    borderBottomWidth: 1,
    borderBottomColor: C.outlineVariant,
    paddingHorizontal: S.page,
    paddingVertical: S.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: S.md,
  },
  marque: { flexDirection: "row", alignItems: "center", gap: S.sm, flex: 1 },
  logo: {
    width: 32,
    height: 32,
    borderRadius: R.sm,
    backgroundColor: C.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  marqueTexte: { fontFamily: F.display, fontSize: 20, lineHeight: 26, color: C.onSurface },
  piluleStatut: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.xs,
    paddingHorizontal: S.md,
    paddingVertical: S.xs,
    borderRadius: R.full,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
  },
  toastZone: { position: "absolute", left: S.lg, right: S.lg, bottom: 84, alignItems: "center" },
  toast: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: C.primary,
    borderRadius: R.md,
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  boutonDeconnexion: {
    width: 32,
    height: 32,
    borderRadius: R.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
  },
  retour: {
    width: 36,
    height: 36,
    borderRadius: R.full,
    backgroundColor: C.surfaceLow,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    alignItems: "center",
    justifyContent: "center",
  },
  chip: {
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
    borderRadius: R.full,
    borderWidth: 1,
  },
  chipAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.xs,
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
    borderRadius: R.full,
    borderWidth: 1,
  },
  banniere: {
    flexDirection: "row",
    alignItems: "center",
    gap: S.sm,
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    borderRadius: R.md,
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
  },
  carte: {
    backgroundColor: C.surfaceLowest,
    borderWidth: 1,
    borderColor: C.outlineVariant,
    borderRadius: R.lg,
  },
  nav: {
    backgroundColor: C.surfaceLowest,
    borderTopWidth: 1,
    borderTopColor: C.outlineVariant,
    paddingHorizontal: S.sm,
    paddingVertical: S.sm,
    flexDirection: "row",
    gap: S.xs,
  },
  onglet: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: S.xs,
    paddingVertical: S.xs,
    borderRadius: R.md,
  },
  ongletActif: { backgroundColor: C.surfaceLow },
});
