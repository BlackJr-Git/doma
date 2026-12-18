import { StyleSheet } from "react-native";

/**
 * Jetons de design Doma.
 * Monde : papier chaud (canvas crème) + encre bleu nuit + accent ambre.
 * La séparation visuelle repose sur trois niveaux : le canvas papier, les
 * surfaces blanches surélevées (carte + ombre douce) et les teintes
 * sémantiques (zones, états) qui portent un sens, pas une décoration.
 */
export const C = {
  // Surfaces — le canvas est volontairement plus profond que les cartes.
  surface: "#F1ECE2",
  onSurface: "#1B1C1A",
  surfaceLowest: "#FFFFFF",
  surfaceLow: "#F7F2E8",
  surfaceContainer: "#E7E0D2",
  surfaceHigh: "#DDD5C4",
  surfaceHighest: "#D2C8B3",
  onSurfaceVariant: "#4B463C",
  outline: "#6E6759",
  outlineVariant: "#CFC7B6",
  /** Filet décoratif : bordure de carte, séparateur de liste. */
  hairline: "#E3DCCD",

  // Action & identité
  primary: "#022448",
  onPrimary: "#FFFFFF",
  primaryContainer: "#1E3A5F",
  primaryTint: "#E0E9F3",
  secondary: "#904D00",
  secondaryTint: "#F9E9D2",
  accent: "#D97706",

  // Sémantique
  success: "#256A3C",
  successTint: "#DEEEE2",
  warning: "#9A5300",
  warningTint: "#FAECD3",
  error: "#B3261E",
  errorTint: "#FBE4E0",

  // Zones de conservation (teintes calmes, lisibles avec texte foncé)
  zoneFrigo: "#DFEDF8",
  zoneFrigoBord: "#BBD7EC",
  zoneFrigoEncre: "#1F5F96",
  zoneCongel: "#D9E9F2",
  zoneCongelBord: "#B4D5E4",
  zoneCongelEncre: "#236280",
  zonePlacard: "#F7EAD3",
  zonePlacardBord: "#E8D2AE",
  zonePlacardEncre: "#8A5712",
} as const;

export const F = {
  display: "Newsreader_600SemiBold",
  regular: "DMSans_400Regular",
  medium: "DMSans_500Medium",
  semibold: "DMSans_600SemiBold",
  bold: "DMSans_700Bold",
  mono: "IBMPlexMono_500Medium",
} as const;

export const R = { sm: 8, md: 12, lg: 16, carte: 20, xl: 24, full: 999 } as const;
export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, section: 24, page: 16 } as const;

/** Ombres portées : décalage + flou doux, jamais de halo. */
export const O = {
  carte: {
    shadowColor: "#3A2E1A",
    shadowOpacity: 0.1,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  carteFort: {
    shadowColor: "#2B2110",
    shadowOpacity: 0.16,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  flottant: {
    shadowColor: "#1A1408",
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
} as const;

/** Teinte par zone de conservation, partagée par Accueil et Stock. */
export const ZONE_STYLE = {
  frigo: { fond: C.zoneFrigo, bord: C.zoneFrigoBord, encre: C.zoneFrigoEncre },
  congelateur: { fond: C.zoneCongel, bord: C.zoneCongelBord, encre: C.zoneCongelEncre },
  placard: { fond: C.zonePlacard, bord: C.zonePlacardBord, encre: C.zonePlacardEncre },
} as const;

export const T = StyleSheet.create({
  display: { fontFamily: F.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.25, color: C.onSurface },
  headline: { fontFamily: F.semibold, fontSize: 20, lineHeight: 26, letterSpacing: -0.15, color: C.onSurface },
  titleMd: { fontFamily: F.semibold, fontSize: 16, lineHeight: 22, color: C.onSurface },
  titleSm: { fontFamily: F.semibold, fontSize: 14, lineHeight: 20, color: C.onSurface },
  body: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.onSurface },
  bodyVariant: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.onSurfaceVariant },
  labelLg: { fontFamily: F.medium, fontSize: 14, lineHeight: 18, letterSpacing: 0.1, color: C.onSurface },
  labelMd: { fontFamily: F.medium, fontSize: 12, lineHeight: 16, letterSpacing: 0.15, color: C.onSurfaceVariant },
  monoSm: { fontFamily: F.mono, fontSize: 12, lineHeight: 16, color: C.onSurfaceVariant },
});
