// POST /functions/v1/assistant — message + historique + contexte → réponse + actions.
import { demanderJson, type ChatMessage } from "../_shared/deepseek.ts";
import { normaliserActions } from "../_shared/actions.ts";
import { corsHeaders, ErreurHttp, json, repondreErreur, utilisateurId } from "../_shared/http.ts";
import { ASSISTANT_SYSTEM } from "../_shared/prompts.ts";
import { verifierQuota } from "../_shared/quota.ts";
import { reponseAssistantSchema } from "../_shared/schemas.ts";
import { z } from "npm:zod@4.6.7";

const schemaAssistant = z.object({
  message: z.string().min(1, "Message vide"),
  historique: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string() }))
    .optional()
    .default([]),
  contexte: z.unknown().optional(),
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Méthode non autorisée" });
  try {
    const userId = utilisateurId(req);
    await verifierQuota(userId);
    const body = schemaAssistant.parse(await req.json());

    const messages: ChatMessage[] = [
      { role: "system", content: ASSISTANT_SYSTEM },
      { role: "system", content: `Contexte du foyer : ${JSON.stringify(body.contexte ?? {})}` },
      ...body.historique.map((h) => ({ role: h.role, content: h.content })),
      { role: "user", content: body.message },
    ];
    const reponse = await demanderJson(reponseAssistantSchema, messages, { temperature: 0.3 });
    return json(200, { ...reponse, actions: normaliserActions(reponse.actions) });
  } catch (error) {
    if (error instanceof ErreurHttp) return repondreErreur(error);
    return repondreErreur(error);
  }
});
