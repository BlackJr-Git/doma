import type { ListeCourse } from "../types";
export function coursesPourMagasin(liste: ListeCourse[], magasin: "supermarche" | "marche"): ListeCourse[] {
  return liste.filter((l) => (l.magasin ?? "supermarche") === magasin);
}
