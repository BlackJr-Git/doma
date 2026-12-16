// GET /functions/v1/sante — état du moteur IA (clé configurée, modèle).
import { cleConfiguree, modeleCourant } from "../_shared/deepseek.ts";
import { corsHeaders, json, repondreErreur, utilisateurId } from "../_shared/http.ts";

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    utilisateurId(req);
    return json(200, { ok: true, modele: modeleCourant(), cleConfiguree: cleConfiguree() });
  } catch (error) {
    return repondreErreur(error);
  }
});
