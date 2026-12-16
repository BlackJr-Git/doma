// POST /functions/v1/interpreter-dictee — phrase dictée → actions sur le stock / la liste.
import { demanderJson } from "../_shared/deepseek.ts";
import { normaliserActions } from "../_shared/actions.ts";
import { corsHeaders, ErreurHttp, json, repondreErreur, utilisateurId } from "../_shared/http.ts";
import { DICTEE_SYSTEM } from "../_shared/prompts.ts";
import { verifierQuota } from "../_shared/quota.ts";
import { reponseDicteeSchema } from "../_shared/schemas.ts";
import { z } from "npm:zod@4.6.7";

const schemaDictee = z.object({
  texte: z.string().min(3, "La phrase dictée est trop courte"),
  produits_connus: z.array(z.string()).optional().default([]),
  contexte: z.unknown().optional(),
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Méthode non autorisée" });
  try {
    const userId = utilisateurId(req);
    await verifierQuota(userId);
    const body = schemaDictee.parse(await req.json());
    const reponse = await demanderJson(reponseDicteeSchema, [
      { role: "system", content: DICTEE_SYSTEM },
      {
        role: "user",
        content: JSON.stringify({
          phrase: body.texte,
          produits_connus: body.produits_connus,
          contexte: body.contexte ?? null,
        }),
      },
    ]);
    return json(200, { ...reponse, actions: normaliserActions(reponse.actions) });
  } catch (error) {
    if (error instanceof ErreurHttp) return repondreErreur(error);
    return repondreErreur(error);
  }
});
