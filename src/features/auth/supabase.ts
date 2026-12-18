import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";

/** Configuration Supabase (clés publiques uniquement : URL + clé publishable/anon). */
export const SUPABASE_URL = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
export const SUPABASE_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_KEY ?? process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const supabaseConfigure = Boolean(SUPABASE_URL && SUPABASE_KEY);

export const supabase: SupabaseClient | null = supabaseConfigure
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;

export async function sessionCourante(): Promise<Session | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session ?? null;
}

/**
 * Supprime définitivement le compte de l'utilisateur connecté (Edge Function `supprimer-compte`),
 * puis ferme la session locale. Les données du foyer restent sur l'appareil.
 */
export async function supprimerCompte(): Promise<void> {
  if (!supabase) throw new Error("La suppression du compte nécessite une connexion.");
  const { error } = await supabase.functions.invoke("supprimer-compte", { method: "POST" });
  if (error) {
    let message = error.message;
    const contexte = (error as { context?: Response }).context;
    if (contexte && typeof contexte.json === "function") {
      try {
        const corps = (await contexte.json()) as { error?: string };
        if (corps?.error) message = corps.error;
      } catch {
        // Réponse non JSON : on garde le message d'origine.
      }
    }
    throw new Error(message || "Suppression du compte impossible.");
  }
  await supabase.auth.signOut();
}
