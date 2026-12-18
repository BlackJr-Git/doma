import { Text, View } from "react-native";
import type { Planning } from "../db/repositories/menus";
import { S, T } from "../ui/theme";
import { quantiteMenu } from "./ImpactCoursesMenus";

type Reservation = Planning["reservations"][number];
type Lien = { r: Reservation; a: Reservation["allocations"][number] };
export function indexerReservationsParLot(planning: Planning) {
  const resultat = new Map<string, Lien[]>();
  for (const r of planning.reservations) for (const a of r.allocations) { const liens = resultat.get(a.lotId) ?? []; liens.push({ r, a }); resultat.set(a.lotId, liens); }
  return resultat;
}
export function ReservationsLot({ lotId, planning, detail = false, liens }: { lotId: string; planning: Planning; detail?: boolean; liens?: Lien[] }) {
  const lignes = liens ?? planning.reservations.flatMap((r) => r.allocations.filter((a) => a.lotId === lotId).map((a) => ({ r, a })));
  if (!lignes.length) return null;
  const repas = new Set(lignes.map(({ r }) => r.besoin.repasId));
  return <View style={{ gap: S.xs }}>
    <Text style={T.labelMd}>Prévu pour {repas.size} repas{lignes.some(({ a }) => a.quantite === null) ? " · à confirmer" : ""}</Text>
    {detail ? <>{lignes.map(({ r, a }) => <Text key={`${r.besoin.repasId}:${r.besoin.ingredientCle}`} style={T.bodyVariant}>{planning.repas.find((m) => m.id === r.besoin.repasId)?.titre ?? "Repas"} · {new Date(`${r.besoin.dateSoir}T12:00:00`).toLocaleDateString("fr-FR")} · {quantiteMenu(a.quantite, a.unite)}</Text>)}<Text style={T.bodyVariant}>Ces réservations ne bloquent pas vos actions manuelles. Les menus et les courses liées seront recalculés après modification.</Text></> : null}
  </View>;
}
