import { z } from "zod";
import type { Db } from "../driver";
import { commande } from "../transaction";
import type { LigneTicket } from "../../features/ticket/ticket";

const texte = z.string().max(20000);
const zone = z.enum(["frigo", "congelateur", "placard"]);
const conservation = z.object({ categorie: texte.nullable().optional(), type: z.enum(["alimentaire", "menager"]).optional(), rayonId: texte.nullable().optional(), magasinPrefere: z.enum(["supermarche", "marche"]).nullable().optional(), dureeFrigoJ: z.number().nullable().optional(), dureeCongelateurJ: z.number().nullable().optional(), dureePlacardJ: z.number().nullable().optional(), dureeOuvertJ: z.number().nullable().optional(), uniteDefaut: texte.nullable().optional(), conseilConservation: texte.nullable().optional() });
const ligne: z.ZodType<LigneTicket> = z.object({ id: texte.min(1), nom: texte, confiance: z.number().min(0).max(1).optional(), quantite: z.number().nullable().optional(), unite: texte.nullable().optional(), note: texte.nullable().optional(), portions: z.number().nullable().optional(), portionsFrigo: z.number().optional(), produit: conservation.optional(), correctionsProduit: conservation.extend({ zoneConseillee: zone.optional() }).optional(), zoneSuggeree: zone, fusion: z.object({ lotId: texte, libelle: texte, heures: z.number() }).nullable().optional() });
export const editionSchema = z.object({
  corrections: z.record(z.string(), z.object({ nom: texte, quantite: texte, unite: texte, portions: texte, frigo: texte })).default({}),
  conservation: z.record(z.string(), z.record(z.string(), texte)).default({}),
  exclues: z.array(texte).default([]), zones: z.record(z.string(), zone).default({}), fusionner: z.record(z.string(), z.boolean()).default({}), verifiees: z.array(texte).default([]),
});
export type EditionTicket = z.infer<typeof editionSchema>;
export const editionVide = (): EditionTicket => editionSchema.parse({});
export const brouillonSchema = z.object({ version: z.literal(1), id: texte.min(1), texte, magasin: z.enum(["supermarche", "marche"]), etape: z.enum(["texte", "validation", "importe"]), lignes: z.array(ligne).max(1000), journalId: texte.nullable(), edition: editionSchema });
export type BrouillonTicket = z.infer<typeof brouillonSchema>;
export async function lireBrouillon(db: Db, foyerId: string): Promise<BrouillonTicket | null> {
  const ligne = await db.getFirstAsync<{ donnees: string }>("SELECT donnees FROM brouillons_ticket WHERE foyer_id = ?", [foyerId]);
  if (!ligne) return null;
  let brut: unknown;
  try { brut = JSON.parse(ligne.donnees); } catch { throw new Error("Le brouillon est illisible. Aucun article n’a été importé."); }
  const resultat = brouillonSchema.safeParse(brut);
  if (!resultat.success) throw new Error("Brouillon incompatible. Le stock est inchangé.");
  return resultat.data.etape === "importe" ? null : resultat.data;
}
export const sauverBrouillon = commande(async (db: Db, foyerId: string, brouillon: BrouillonTicket | null) => {
  if (!brouillon) { await db.runAsync("DELETE FROM brouillons_ticket WHERE foyer_id = ?", [foyerId]); return; }
  const valide = brouillonSchema.parse(brouillon);
  await db.runAsync("INSERT INTO brouillons_ticket (foyer_id, donnees, updated_at) VALUES (?, ?, ?) ON CONFLICT(foyer_id) DO UPDATE SET donnees = excluded.donnees, updated_at = excluded.updated_at", [foyerId, JSON.stringify(valide), new Date().toISOString()]);
});
