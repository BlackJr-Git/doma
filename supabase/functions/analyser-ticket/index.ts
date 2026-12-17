// POST /functions/v1/analyser-ticket — ticket texte → articles structurés.
import { demanderJson } from "../_shared/deepseek.ts";
import { corsHeaders, ErreurHttp, json, repondreErreur, utilisateurId } from "../_shared/http.ts";
import { TICKET_SYSTEM } from "../_shared/prompts.ts";
import { verifierQuota } from "../_shared/quota.ts";
import { reponseTicketSchema } from "../_shared/schemas.ts";
import { z } from "npm:zod@4.6.7";

const schemaTicket = z.object({
  texte: z.string().min(10, "Le texte du ticket est trop court"),
  produits_connus: z.array(z.string()).optional().default([]),
  localisation: z.string().max(100).optional().default("RDC"),
  devise: z.string().regex(/^[A-Z]{3}$/).optional().default("CDF"),
  magasin: z.enum(["supermarche", "marche"]).optional().default("supermarche"),
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Méthode non autorisée" });
  try {
    const userId = utilisateurId(req);
    await verifierQuota(userId);
    const body = schemaTicket.parse(await req.json());
    const reponse = await demanderJson(reponseTicketSchema, [
      { role: "system", content: TICKET_SYSTEM },
      {
        role: "user",
        content: JSON.stringify({
          ticket: body.texte,
          produits_connus: body.produits_connus,
          localisation: body.localisation,
          devise: body.devise,
          magasin: body.magasin,
        }),
      },
    ]);
    return json(200, reponse);
  } catch (error) {
    if (error instanceof ErreurHttp) return repondreErreur(error);
    return repondreErreur(error);
  }
});
