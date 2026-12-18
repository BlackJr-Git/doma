/**
 * Teintes de plats : chaque recette garde la même couleur d’un écran à l’autre
 * (liste des recettes, semaine, suggestions). Les encres sont choisies pour un
 * contraste ≥ 4,5:1 sur leur fond respectif.
 */
export const PALETTES_PLAT = [
  { fond: "#F9E9D2", bord: "#E8D2AE", encre: "#7A4A0E" },
  { fond: "#FBE4DC", bord: "#F0C8BB", encre: "#96331F" },
  { fond: "#E7EEDB", bord: "#CBDDB6", encre: "#40602A" },
  { fond: "#EDE2F0", bord: "#D8C2DE", encre: "#63346F" },
  { fond: "#FBF1CC", bord: "#EBD98E", encre: "#6E5200" },
  { fond: "#DFEDF8", bord: "#BBD7EC", encre: "#1B5588" },
] as const;

export type PalettePlat = (typeof PALETTES_PLAT)[number];

export function palettePour(titre: string): PalettePlat {
  let h = 0;
  for (let i = 0; i < titre.length; i++) h = (h * 31 + titre.charCodeAt(i)) % 9973;
  return PALETTES_PLAT[h % PALETTES_PLAT.length];
}
