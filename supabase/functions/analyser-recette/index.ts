import { demanderJson } from "../_shared/deepseek.ts";
import { corsHeaders, json, repondreErreur, utilisateurId } from "../_shared/http.ts";
import { verifierQuota } from "../_shared/quota.ts";
import { RECETTE_SYSTEM, requeteRecetteSchema, reponseRecetteSchema } from "../_shared/recettes.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Méthode non autorisée" });
  try {
    const userId = utilisateurId(req);
    const body = requeteRecetteSchema.parse(await req.json());
    await verifierQuota(userId);
    const reponse = await demanderJson(reponseRecetteSchema, [{ role: "system", content: RECETTE_SYSTEM }, { role: "user", content: JSON.stringify(body) }]);
    return json(200, reponse);
  } catch (error) { return repondreErreur(error); }
});
