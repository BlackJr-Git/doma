// POST /functions/v1/proposer-recettes — idées de plats adaptées au foyer (stock urgent, équipement, localisation, retours).
import { demanderJson } from "../_shared/deepseek.ts";
import { corsHeaders, ErreurHttp, json, repondreErreur, utilisateurId } from "../_shared/http.ts";
import { verifierQuota } from "../_shared/quota.ts";
import { PROPOSITIONS_SYSTEM, reponsePropositionsSchema, requetePropositionsSchema } from "../_shared/propositions.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Méthode non autorisée" });
  try {
    const userId = utilisateurId(req);
    await verifierQuota(userId);
    const body = requetePropositionsSchema.parse(await req.json());
    const reponse = await demanderJson(reponsePropositionsSchema, [
      { role: "system", content: PROPOSITIONS_SYSTEM },
      { role: "user", content: JSON.stringify(body.contexte) },
    ], { temperature: 0.7 });
    return json(200, reponse);
  } catch (error) {
    if (error instanceof ErreurHttp) return repondreErreur(error);
    return repondreErreur(error);
  }
});
