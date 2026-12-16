// Quota journalier d'appels IA par utilisateur (table public.ia_quotas).
import { createClient } from "npm:@supabase/supabase-js@2";
import { ErreurHttp } from "./http.ts";

const LIMITE_JOUR = Number(Deno.env.get("IA_QUOTA_JOUR") ?? 40);

let clientService: ReturnType<typeof createClient> | null = null;

function serviceClient() {
  if (!clientService) {
    const url = Deno.env.get("SUPABASE_URL")!;
    const cle = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SB_SECRET_KEY")!;
    clientService = createClient(url, cle, { auth: { persistSession: false } });
  }
  return clientService;
}

/**
 * Incrémente le compteur d'appels du jour et lève une 429 si la limite est atteinte.
 * Retourne le nombre d'appels restants après celui-ci.
 */
export async function verifierQuota(userId: string): Promise<number> {
  const { data, error } = await serviceClient().rpc("consommer_quota", {
    p_user: userId,
    p_limite: LIMITE_JOUR,
  });
  if (error) throw new Error(`Quota indisponible : ${error.message}`);
  if (data === false) {
    throw new ErreurHttp(429, `Limite quotidienne atteinte (${LIMITE_JOUR} appels IA par jour). Réessayez demain.`);
  }
  return LIMITE_JOUR;
}

export const quotaParJour = LIMITE_JOUR;
