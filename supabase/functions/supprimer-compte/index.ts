// POST /functions/v1/supprimer-compte — supprime définitivement le compte de l'utilisateur
// (identifiants Supabase Auth + compteur de quota IA). Les données du foyer restent sur l'appareil.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, ErreurHttp, json, repondreErreur, utilisateurId } from "../_shared/http.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Méthode non autorisée" });
  try {
    const userId = utilisateurId(req);
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SB_SECRET_KEY")!,
      { auth: { persistSession: false } },
    );

    // 1. Compteur d'appels IA (best effort : la table peut ne pas avoir de ligne).
    const { error: erreurQuota } = await admin.from("ia_quotas").delete().eq("user_id", userId);
    if (erreurQuota) throw new Error(`Suppression du quota impossible : ${erreurQuota.message}`);

    // 2. Compte d'authentification.
    const { error: erreurCompte } = await admin.auth.admin.deleteUser(userId);
    if (erreurCompte) throw new ErreurHttp(500, `Suppression du compte impossible : ${erreurCompte.message}`);

    return json(200, { ok: true });
  } catch (error) {
    return repondreErreur(error);
  }
});
