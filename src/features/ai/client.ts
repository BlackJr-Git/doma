/**
 * Client du moteur IA Doma.
 * - Si Supabase est configuré : appels authentifiés aux Edge Functions
 *   (`analyser-ticket`, `interpreter-dictee`, `assistant`, `sante`) avec le jeton de session.
 * - Sinon (dev hors-ligne) : serveur local `npm run ai` (server/index.ts).
 * Aucune clé d'API IA dans l'app : seul le jeton utilisateur Supabase circule.
 */
import { SUPABASE_KEY, SUPABASE_URL, supabase } from "../auth/supabase";
import { reponseTicketSchema, reponseAssistantSchema, reponseDicteeSchema } from "../../../server/schemas";
import { normaliserActions } from "../../../server/actions";
import type { ActionIA } from "../../../server/schemas";
import type { ZodType } from "zod";
import { requeteRecetteSchema, reponseRecetteSchema } from "../../../server/recettes";
import { requetePropositionsSchema, reponsePropositionsSchema } from "../../../server/propositions";
import { requeteAstuceSchema, reponseAstuceSchema, type ReponseAstuce } from "../../../server/astuces";

function validerReponse<T>(schema: ZodType<T>, brut: unknown): T {
  const resultat = schema.safeParse(brut);
  if (!resultat.success) throw new Error("La réponse de l’assistant est invalide. Rien n’a été modifié ; réessayez ou utilisez la saisie manuelle.");
  return resultat.data;
}
function erreurHttp(statut: number): Error {
  return new Error(statut === 401 ? "Session expirée. Reconnectez-vous dans les paramètres." : statut === 429 ? "Quota IA du jour atteint. Continuez manuellement et réessayez demain." : statut === 403 ? "Accès à l’assistant refusé pour cette session." : "L’assistant est momentanément indisponible. Réessayez plus tard.");
}

export const IA_URL = (process.env.EXPO_PUBLIC_AI_URL ?? "http://localhost:8787").replace(/\/$/, "");

export type ZoneIA = "frigo" | "congelateur" | "placard";
export type NiveauIA = "ok" | "bas" | "epuise";

export type { ActionIA } from "../../../server/schemas";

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
  duree_vie_frigo_j?: number | null;
  duree_vie_congelateur_j?: number | null;
  duree_vie_placard_j?: number | null;
  duree_vie_ouvert_j?: number | null;
}

export interface ReponseTicketIA {
  magasin: "supermarche" | "marche";
  articles: ArticleTicketIA[];
  lignes_ignorees: string[];
}

export interface ContexteIA {
  stock: { id?: string; nom: string; zone: string; niveau: string; quantite?: number | null; unite?: string | null }[];
  parametres?: { localisation: string; devise: string };
  liste: { libelle: string; magasin?: string | null; rayon?: string | null }[];
  produits_connus: string[];
  menage?: {
    mode: "normal" | "minimum";
    taches: {
      id: string;
      nom: string;
      piece: string;
      frequence_jours: number;
      duree_min: number;
      essentielle: boolean;
      dernier_fait_le: string | null;
      reportee_jusqua: string | null;
      etat: string;
      libelle: string;
    }[];
  };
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

export interface PropositionRecetteIA {
  titre: string;
  description: string;
  portions: number;
  preparationMin: number | null;
  cuissonMin: number | null;
  equipements: string[];
  ingredients: { libelle: string; quantite?: number | null; unite?: string | null; produitId?: string | null }[];
  etapes: string[];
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
    if (!reponse.ok) throw erreurHttp(reponse.status);
    const { data: sessionActuelle } = await supabase.auth.getSession();
    if (sessionActuelle.session?.user.id !== sessionData.session?.user.id) throw new Error("Le compte a changé pendant la demande. Votre saisie est conservée ; relancez l’analyse.");
    return data;
  } catch (e) {
    if (controleur.signal.aborted) throw new Error("Délai de réponse dépassé. Votre saisie est conservée ; réessayez.");
    if (e instanceof TypeError) throw new Error("Connexion impossible. Vérifiez Internet ; le stock et les courses restent disponibles hors ligne.");
    throw e;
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
    if (!reponse.ok) throw erreurHttp(reponse.status);
    return data;
  } catch (e) {
    if (controleur.signal.aborted) throw new Error("Délai de réponse dépassé. Votre saisie est conservée ; réessayez.");
    if (e instanceof TypeError) throw new Error("Connexion impossible. Vérifiez Internet ; le stock et les courses restent disponibles hors ligne.");
    throw e;
  } finally {
    clearTimeout(minuteur);
  }
}

async function postIA<T>(fonction: string, cheminLocal: string, corps: unknown, timeoutMs = 45000): Promise<T> {
  if (!supabase && !__DEV__) throw new Error("L’assistant nécessite une configuration Supabase authentifiée.");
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

export async function analyserRecette(texte: string) {
  const requete = requeteRecetteSchema.parse({ texte });
  const reponse = validerReponse(reponseRecetteSchema, await postIA<unknown>("analyser-recette", "/api/analyser-recette", requete));
  return { ...reponse, recette: { ...reponse.recette, ingredients: reponse.recette.ingredients.map((i) => ({ ...i, produitId: null })) } };
}

export async function analyserTicket(texte: string, produitsConnus: string[], parametres?: { localisation: string; devise: string; magasin?: "supermarche" | "marche" }): Promise<ReponseTicketIA> {
  return validerReponse(reponseTicketSchema, await postIA<unknown>("analyser-ticket", "/api/analyser-ticket", { texte, produits_connus: produitsConnus, ...parametres }));
}

export async function interpreterDictee(texte: string, produitsConnus: string[], contexte?: ContexteIA): Promise<ReponseDicteeIA> {
  const reponse = validerReponse(reponseDicteeSchema, await postIA<unknown>("interpreter-dictee", "/api/interpreter-dictee", {
    texte, produits_connus: produitsConnus, contexte,
  }));
  return { ...reponse, actions: normaliserActions(reponse.actions) };
}

export async function demanderAssistant(
  message: string,
  historique: MessageIA[],
  contexte: ContexteIA,
): Promise<ReponseAssistantIA> {
  const reponse = validerReponse(reponseAssistantSchema, await postIA<unknown>("assistant", "/api/assistant", { message, historique, contexte }));
  return { ...reponse, actions: normaliserActions(reponse.actions) };
}

/** Idées de plats rédigées par l'IA à partir du contexte du foyer (stock urgent, équipement, localisation, retours). */
export async function proposerRecettes(contexte: Record<string, unknown>): Promise<{ propositions: PropositionRecetteIA[] }> {
  const requete = requetePropositionsSchema.parse({ contexte });
  const reponse = validerReponse(reponsePropositionsSchema, await postIA<unknown>("proposer-recettes", "/api/proposer-recettes", requete));
  return { propositions: reponse.propositions };
}

export type { CategorieAstuce } from "../../../server/astuces";

/** Astuce de gouvernante générée par IA à partir du contexte du foyer. */
export async function demanderAstuce(contexte: Record<string, unknown>): Promise<ReponseAstuce> {
  const requete = requeteAstuceSchema.parse({ contexte });
  return validerReponse(reponseAstuceSchema, await postIA<unknown>("astuce", "/api/astuce", requete, 30000));
}
