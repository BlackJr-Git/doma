/**
 * Client du moteur IA Doma.
 * - Si Supabase est configuré : appels authentifiés aux Edge Functions
 *   (`analyser-ticket`, `interpreter-dictee`, `assistant`, `sante`) avec le jeton de session.
 * - Sinon (dev hors-ligne) : serveur local `npm run ai` (server/index.ts).
 * Aucune clé d'API IA dans l'app : seul le jeton utilisateur Supabase circule.
 */
import { SUPABASE_KEY, SUPABASE_URL, supabase } from "../auth/supabase";

export const IA_URL = (process.env.EXPO_PUBLIC_AI_URL ?? "http://localhost:8787").replace(/\/$/, "");

export type ZoneIA = "frigo" | "congelateur" | "placard";
export type NiveauIA = "ok" | "bas" | "epuise";

export interface ActionIA {
  outil: string;
  params: Record<string, unknown>;
  confirmation_requise?: boolean;
}

export interface ArticleTicketIA {
  libelle_ticket?: string;
  nom: string;
  categorie?: string | null;
  quantite?: number | null;
  unite?: string | null;
  zone_conseillee: ZoneIA;
  conseil?: string | null;
  note?: string | null;
  portions_suggerees?: number | null;
  confiance?: number;
}

export interface ReponseTicketIA {
  magasin: "supermarche" | "marche";
  articles: ArticleTicketIA[];
  lignes_ignorees: string[];
}

export interface ContexteIA {
  stock: { nom: string; zone: string; niveau: string; quantite?: number | null; unite?: string | null }[];
  liste: { libelle: string; magasin?: string | null; rayon?: string | null }[];
  produits_connus: string[];
}

export interface MessageIA {
  role: "user" | "assistant";
  content: string;
}

export interface ReponseAssistantIA {
  reponse: string;
  actions: ActionIA[];
}

export interface ReponseDicteeIA {
  reponse: string;
  actions: ActionIA[];
}

/** Appel à une Edge Function Supabase avec le jeton de session de l'utilisateur. */
async function appelSupabase<T>(fonction: string, corps: unknown | undefined, timeoutMs: number): Promise<T> {
  if (!supabase) throw new Error("Supabase n'est pas configuré.");
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw new Error("Session expirée — reconnectez-vous.");

  const controleur = new AbortController();
  const minuteur = setTimeout(() => controleur.abort(), timeoutMs);
  try {
    const reponse = await fetch(`${SUPABASE_URL}/functions/v1/${fonction}`, {
      method: corps === undefined ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${token}`,
      },
      body: corps === undefined ? undefined : JSON.stringify(corps),
      signal: controleur.signal,
    });
    const data = (await reponse.json().catch(() => ({}))) as T & { error?: string };
    if (!reponse.ok) throw new Error(data?.error ?? `Erreur IA ${reponse.status}`);
    return data;
  } finally {
    clearTimeout(minuteur);
  }
}

/** Appel au serveur local de développement (sans Supabase). */
async function appelLocal<T>(chemin: string, corps: unknown, timeoutMs: number): Promise<T> {
  const controleur = new AbortController();
  const minuteur = setTimeout(() => controleur.abort(), timeoutMs);
  try {
    const reponse = await fetch(`${IA_URL}${chemin}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corps),
      signal: controleur.signal,
    });
    const data = (await reponse.json()) as T & { error?: string };
    if (!reponse.ok) throw new Error(data?.error ?? `Erreur IA ${reponse.status}`);
    return data;
  } finally {
    clearTimeout(minuteur);
  }
}

async function postIA<T>(fonction: string, cheminLocal: string, corps: unknown, timeoutMs = 45000): Promise<T> {
  return supabase ? appelSupabase<T>(fonction, corps, timeoutMs) : appelLocal<T>(cheminLocal, corps, timeoutMs);
}

export async function santeIA(): Promise<{ ok: boolean; modele: string; cleConfiguree: boolean }> {
  if (supabase) {
    try {
      return await appelSupabase<{ ok: boolean; modele: string; cleConfiguree: boolean }>("sante", undefined, 5000);
    } catch {
      return { ok: false, modele: "", cleConfiguree: false };
    }
  }
  const controleur = new AbortController();
  const minuteur = setTimeout(() => controleur.abort(), 2500);
  try {
    const reponse = await fetch(`${IA_URL}/api/sante`, { signal: controleur.signal });
    if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
    return (await reponse.json()) as { ok: boolean; modele: string; cleConfiguree: boolean };
  } finally {
    clearTimeout(minuteur);
  }
}

export function analyserTicket(texte: string, produitsConnus: string[]): Promise<ReponseTicketIA> {
  return postIA<ReponseTicketIA>("analyser-ticket", "/api/analyser-ticket", { texte, produits_connus: produitsConnus });
}

export function interpreterDictee(texte: string, produitsConnus: string[], contexte?: ContexteIA): Promise<ReponseDicteeIA> {
  return postIA<ReponseDicteeIA>("interpreter-dictee", "/api/interpreter-dictee", {
    texte,
    produits_connus: produitsConnus,
    contexte,
  });
}

export function demanderAssistant(
  message: string,
  historique: MessageIA[],
  contexte: ContexteIA,
): Promise<ReponseAssistantIA> {
  return postIA<ReponseAssistantIA>("assistant", "/api/assistant", { message, historique, contexte });
}
