// Schémas zod partagés (identiques à server/schemas.ts).
import { z } from "npm:zod@4.6.7";

export const zoneSchema = z.enum(["frigo", "congelateur", "placard"]);
export const niveauSchema = z.enum(["ok", "bas", "epuise"]);

export const articleTicketSchema = z.object({
  libelle_ticket: z.string().optional().default(""),
  nom: z.string().min(1),
  categorie: z.string().nullable().optional().default(null),
  quantite: z.number().positive().finite().nullable().optional().default(null),
  duree_vie_frigo_j: z.number().int().positive().max(3650).nullable().optional(),
  duree_vie_congelateur_j: z.number().int().positive().max(3650).nullable().optional(),
  duree_vie_placard_j: z.number().int().positive().max(3650).nullable().optional(),
  duree_vie_ouvert_j: z.number().int().positive().max(3650).nullable().optional(),
  unite: z.string().nullable().optional().default(null),
  zone_conseillee: zoneSchema,
  conseil: z.string().nullable().optional().default(null),
  note: z.string().nullable().optional().default(null),
  portions_suggerees: z.number().int().positive().nullable().optional().default(null),
  confiance: z.number().min(0).max(1).optional().default(0.8),
});

export const reponseTicketSchema = z.object({
  magasin: z.enum(["supermarche", "marche"]).optional().default("supermarche"),
  articles: z.array(articleTicketSchema).min(1),
  lignes_ignorees: z.array(z.string()).optional().default([]),
});

export const outilSchema = z.enum([
  "ajouter_stock",
  "changer_niveau",
  "retirer_stock",
  "transferer",
  "ajouter_liste",
  "retirer_liste",
  "consulter_stock",
  "conseil_conservation",
]);

const nom = z.string().trim().min(1).max(200);
const quantite = z.number().finite().positive().optional();
const cible = { produit: nom, stock_item_id: z.string().min(1).optional() };
const parametres = {
  ajouter_stock: z.object({ produit: nom, zone: zoneSchema, quantite, unite: nom.optional(), portions: z.number().int().positive().max(100).optional() }).strict(),
  changer_niveau: z.object({ ...cible, niveau: niveauSchema }).strict(),
  retirer_stock: z.object({ ...cible, raison: z.enum(["consomme", "jete"]) }).strict(),
  transferer: z.object({ ...cible, zone_vers: zoneSchema }).strict(),
  ajouter_liste: z.object({ produit_ou_libelle: nom.optional(), produit: nom.optional(), quantite, unite: nom.optional(), magasin: z.enum(["marche", "supermarche"]).optional() }).strict().refine((p) => Boolean(p.produit || p.produit_ou_libelle), "Nom obligatoire"),
  retirer_liste: z.object({ produit_ou_libelle: nom.optional(), produit: nom.optional() }).strict().refine((p) => Boolean(p.produit || p.produit_ou_libelle), "Nom obligatoire"),
  consulter_stock: z.object({ zone: zoneSchema.optional(), filtre: z.string().max(200).optional() }).strict(),
  conseil_conservation: z.object({ produit: nom }).strict(),
};

const confirmation = { confirmation_requise: z.boolean().optional() };
export const actionSchema = z.discriminatedUnion("outil", [
  z.object({ outil: z.literal("ajouter_stock"), params: parametres.ajouter_stock, ...confirmation }).strict(),
  z.object({ outil: z.literal("changer_niveau"), params: parametres.changer_niveau, ...confirmation }).strict(),
  z.object({ outil: z.literal("retirer_stock"), params: parametres.retirer_stock, ...confirmation }).strict(),
  z.object({ outil: z.literal("transferer"), params: parametres.transferer, ...confirmation }).strict(),
  z.object({ outil: z.literal("ajouter_liste"), params: parametres.ajouter_liste, ...confirmation }).strict(),
  z.object({ outil: z.literal("retirer_liste"), params: parametres.retirer_liste, ...confirmation }).strict(),
  z.object({ outil: z.literal("consulter_stock"), params: parametres.consulter_stock.optional().default({}), ...confirmation }).strict(),
  z.object({ outil: z.literal("conseil_conservation"), params: parametres.conseil_conservation, ...confirmation }).strict(),
]);

export const reponseAssistantSchema = z.object({
  reponse: z.string().min(1),
  actions: z.array(actionSchema).optional().default([]),
});

export const reponseDicteeSchema = z.object({
  actions: z.array(actionSchema).optional().default([]),
  reponse: z.string().optional().default(""),
});

export type ArticleTicket = z.infer<typeof articleTicketSchema>;
export type ReponseTicket = z.infer<typeof reponseTicketSchema>;
export type ActionIA = z.infer<typeof actionSchema>;
export type ReponseAssistant = z.infer<typeof reponseAssistantSchema>;
export type ReponseDictee = z.infer<typeof reponseDicteeSchema>;
