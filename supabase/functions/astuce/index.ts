// POST /functions/v1/astuce — une astuce de gouvernante adaptée au contexte du foyer.
import { demanderJson } from "../_shared/deepseek.ts";
import { corsHeaders, ErreurHttp, json, repondreErreur, utilisateurId } from "../_shared/http.ts";
import { verifierQuota } from "../_shared/quota.ts";
import { ASTUCE_SYSTEM, reponseAstuceSchema, requeteAstuceSchema } from "../_shared/astuces.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Méthode non autorisée" });
  try {
    const userId = utilisateurId(req);
    await verifierQuota(userId);
    const body = requeteAstuceSchema.parse(await req.json());
    const reponse = await demanderJson(reponseAstuceSchema, [
      { role: "system", content: ASTUCE_SYSTEM },
      { role: "user", content: JSON.stringify(body.contexte) },
    ], { temperature: 0.85 });
    return json(200, reponse);
  } catch (error) {
    return repondreErreur(error);
  }
});
