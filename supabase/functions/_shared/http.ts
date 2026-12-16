// Utilitaires HTTP communs aux Edge Functions (CORS, JSON, utilisateur du JWT).

export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

export function json(status: number, payload: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", ...extra },
  });
}

export class ErreurHttp extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function decoderJwt(token: string): Record<string, unknown> | null {
  try {
    const partie = token.split(".")[1];
    if (!partie) return null;
    const base64 = partie.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
}

/**
 * L'utilisateur à l'origine de l'appel. Le JWT est déjà vérifié par la passerelle
 * Supabase (verify_jwt) ; on lit simplement son identifiant `sub`.
 */
export function utilisateurId(req: Request): string {
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const claims = token ? decoderJwt(token) : null;
  const sub = typeof claims?.sub === "string" ? claims.sub : null;
  if (!sub) throw new ErreurHttp(401, "Authentification requise");
  return sub;
}

export function repondreErreur(error: unknown): Response {
  if (error instanceof ErreurHttp) return json(error.status, { error: error.message });
  if (error && typeof error === "object" && (error as { name?: string }).name === "ZodError") {
    return json(400, { error: "Requête invalide", details: (error as { issues?: unknown }).issues });
  }
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[doma-edge] ${message}`);
  return json(500, { error: message });
}
