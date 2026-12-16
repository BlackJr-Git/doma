// Schémas zod partagés (identiques à server/schemas.ts).
import { z } from "npm:zod@4.6.7";

export const zoneSchema = z.enum(["frigo", "congelateur", "placard"]);
export const niveauSchema = z.enum(["ok", "bas", "epuise"]);

export const articleTicketSchema = z.object({
  libelle_ticket: z.string().optional().default(""),
  nom: z.string().min(1),
  categorie: z.string().nullable().optional().default(null),
  quantite: z.number().nullable().optional().default(null),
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

export const actionSchema = z.object({
  outil: outilSchema,
  params: z.record(z.string(), z.unknown()).optional().default({}),
  confirmation_requise: z.boolean().optional(),
});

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
