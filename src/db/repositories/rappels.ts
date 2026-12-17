import { z } from "zod";
import type { Db } from "../driver";
import { commande } from "../transaction";
import { ecrireParametre, lireParametre } from "./parametres";

export const exceptionsSchema = z.array(z.object({ lotId: z.string().min(1), type: z.enum(["peremption", "controle"]), ignore: z.boolean(), reporteAu: z.string().refine((v) => Number.isFinite(Date.parse(v))).nullable() })).max(10000);
export type ExceptionRappel = z.infer<typeof exceptionsSchema>[number];
export async function lireExceptions(db: Db, foyerId: string): Promise<ExceptionRappel[]> {
  return exceptionsSchema.parse(await lireParametre(db, foyerId, "rappels:exceptions") ?? []);
}
export const changerException = commande(async (db: Db, foyerId: string, exception: ExceptionRappel) => {
  const v = exceptionsSchema.element.parse(exception);
  if (!await db.getFirstAsync("SELECT id FROM stock_items WHERE id = ? AND foyer_id = ?", [v.lotId, foyerId])) throw new Error("Ce lot n’appartient pas au foyer actif.");
  const actuelles = await lireExceptions(db, foyerId);
  await ecrireParametre(db, foyerId, "rappels:exceptions", [...actuelles.filter((e) => e.lotId !== v.lotId || e.type !== v.type), v]);
});
