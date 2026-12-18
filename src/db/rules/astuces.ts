import type { CategorieAstuce } from "../repositories/astuces";

/** Une astuce est renouvelée une fois par jour. */
export const PERIODE_ASTUCE_MS = 24 * 60 * 60 * 1000;

/** Vrai si aucune astuce n'existe ou si la dernière date de plus que la période. */
export function astuceEstPerimee(
  creeLe: string | null | undefined,
  maintenant: Date = new Date(),
  periodeMs: number = PERIODE_ASTUCE_MS,
): boolean {
  if (!creeLe) return true;
  const t = new Date(creeLe).getTime();
  if (!Number.isFinite(t)) return true;
  return maintenant.getTime() - t >= periodeMs;
}

export const LIBELLES_CATEGORIE_ASTUCE: Record<CategorieAstuce, string> = {
  rangement: "Rangement",
  conservation: "Conservation",
  "anti-gaspillage": "Anti-gaspillage",
  cuisine: "Cuisine",
  menage: "Ménage",
};
