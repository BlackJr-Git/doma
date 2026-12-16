/**
 * Client du moteur IA Doma (serveur local `npm run ai`, compatible Supabase Edge
 * Functions plus tard). Aucune clé d'API ici : le serveur garde le secret.
 */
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

async function post<T>(chemin: string, corps: unknown, timeoutMs = 45000): Promise<T> {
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

export async function santeIA(): Promise<{ ok: boolean; modele: string; cleConfiguree: boolean }> {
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
  return post<ReponseTicketIA>("/api/analyser-ticket", { texte, produits_connus: produitsConnus });
}

export function interpreterDictee(texte: string, produitsConnus: string[], contexte?: ContexteIA): Promise<ReponseDicteeIA> {
  return post<ReponseDicteeIA>("/api/interpreter-dictee", { texte, produits_connus: produitsConnus, contexte });
}

export function demanderAssistant(
  message: string,
  historique: MessageIA[],
  contexte: ContexteIA,
): Promise<ReponseAssistantIA> {
  return post<ReponseAssistantIA>("/api/assistant", { message, historique, contexte });
}
