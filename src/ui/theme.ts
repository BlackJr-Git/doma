import { StyleSheet } from "react-native";

/** Jetons de design Doma (extraits du thème Tailwind des maquettes HTML). */
export const C = {
  surface: "#FBF9F5",
  onSurface: "#1B1C1A",
  surfaceLowest: "#FFFFFF",
  surfaceLow: "#F5F3EF",
  surfaceContainer: "#EFEEEA",
  surfaceHigh: "#EAE8E4",
  surfaceHighest: "#E4E2DE",
  onSurfaceVariant: "#43474E",
  outline: "#74777F",
  outlineVariant: "#C4C6CF",
  primary: "#022448",
  onPrimary: "#FFFFFF",
  primaryContainer: "#1E3A5F",
  secondary: "#904D00",
  success: "#2E6F40",
  warning: "#B56100",
  error: "#BA1A1A",
  accent: "#D97706",
} as const;

export const F = {
  display: "Newsreader_600SemiBold",
  regular: "DMSans_400Regular",
  medium: "DMSans_500Medium",
  semibold: "DMSans_600SemiBold",
  bold: "DMSans_700Bold",
  mono: "IBMPlexMono_500Medium",
} as const;

export const R = { sm: 8, md: 12, lg: 16, xl: 24, full: 999 } as const;
export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, section: 24, page: 16 } as const;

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
