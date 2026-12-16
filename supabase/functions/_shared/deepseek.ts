// Client DeepSeek (partagé par les Edge Functions). La clé vit dans les secrets Supabase.
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

const BASE_URL = Deno.env.get("DEEPSEEK_BASE_URL") ?? "https://api.deepseek.com";
const MODELE = Deno.env.get("DEEPSEEK_MODEL") ?? "deepseek-chat";

export function modeleCourant(): string {
  return MODELE;
}

export function cleConfiguree(): boolean {
  return Boolean(Deno.env.get("DEEPSEEK_API_KEY"));
}

function cleApi(): string {
  const key = Deno.env.get("DEEPSEEK_API_KEY");
  if (!key) throw new Error("DEEPSEEK_API_KEY manquant (secret Supabase)");
  return key;
}

function extraireJson(contenu: string): unknown {
  const texte = contenu.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const debut = texte.indexOf("{");
  const fin = texte.lastIndexOf("}");
  const brut = debut >= 0 && fin > debut ? texte.slice(debut, fin + 1) : texte;
  return JSON.parse(brut);
}

async function appelModele(messages: ChatMessage[], temperature: number): Promise<string> {
  const reponse = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cleApi()}`,
    },
    body: JSON.stringify({
      model: MODELE,
      messages,
      temperature,
      response_format: { type: "json_object" },
    }),
  });

  if (!reponse.ok) {
    const corps = (await reponse.text()).slice(0, 300);
    throw new Error(`DeepSeek ${reponse.status} : ${corps}`);
  }

  const data = (await reponse.json()) as { choices?: { message?: { content?: string } }[] };
  return data.choices?.[0]?.message?.content ?? "";
}

/**
 * Appelle le modèle en mode JSON et valide la réponse avec un schéma zod.
 * En cas de JSON invalide ou de schéma non respecté, un second essai est tenté.
 */
export async function demanderJson<T>(
  schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: unknown } },
  messages: ChatMessage[],
  options: { temperature?: number } = {},
): Promise<T> {
  const temperature = options.temperature ?? 0.2;

  const premier = await appelModele(messages, temperature);
  const essai = (texte: string) => {
    try {
      return schema.safeParse(extraireJson(texte));
    } catch (error) {
      return { success: false as const, error: { message: error instanceof Error ? error.message : String(error) } };
    }
  };

  let resultat = essai(premier);
  if (!resultat.success) {
    const seconde = await appelModele(
      [
        ...messages,
        { role: "assistant", content: premier || "{}" },
        {
          role: "user",
          content: `La réponse ci-dessus n'est pas un JSON valide ou ne respecte pas le schéma attendu. Corrige-la et renvoie UNIQUEMENT l'objet JSON valide. Erreur : ${JSON.stringify(resultat.error).slice(0, 400)}`,
        },
      ],
      temperature,
    );
    resultat = essai(seconde);
    if (!resultat.success) {
      throw new Error(`Réponse du modèle invalide : ${JSON.stringify(resultat.error).slice(0, 300)}`);
    }
  }

  return resultat.data;
}
