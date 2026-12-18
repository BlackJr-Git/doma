import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";

import { demanderJson, modeleCourant, type ChatMessage } from "./deepseek";
import { ASSISTANT_SYSTEM, DICTEE_SYSTEM, TICKET_SYSTEM } from "./prompts";
import { normaliserActions } from "./actions";
import { reponseAssistantSchema, reponseDicteeSchema, reponseTicketSchema } from "./schemas";
import { RECETTE_SYSTEM, requeteRecetteSchema, reponseRecetteSchema } from "./recettes";
import { PROPOSITIONS_SYSTEM, reponsePropositionsSchema, requetePropositionsSchema } from "./propositions";
import { ASTUCE_SYSTEM, reponseAstuceSchema, requeteAstuceSchema } from "./astuces";

// Charge server/.env (chemin relatif à ce fichier, quel que soit le cwd).
try {
  const ici = path.dirname(fileURLToPath(import.meta.url));
  loadEnvFile(path.join(ici, ".env"));
} catch {
  // pas de fichier .env : on compte sur l'environnement du processus
}

const PORT = Number(process.env.AI_PORT ?? 8787);

function json(res: ServerResponse, status: number, payload: unknown) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

async function lireCorps(req: IncomingMessage): Promise<unknown> {
  const morceaux: Buffer[] = [];
  let taille = 0;
  for await (const chunk of req) {
    taille += chunk.length;
    if (taille > 1_500_000) throw new Error("Corps de requête trop volumineux");
    morceaux.push(chunk as Buffer);
  }
  const texte = Buffer.concat(morceaux).toString("utf-8");
  return texte ? JSON.parse(texte) : {};
}

const schemaTicket = z.object({
  texte: z.string().min(10),
  produits_connus: z.array(z.string()).optional().default([]),
  localisation: z.string().max(100).optional().default("RDC"),
  devise: z.string().regex(/^[A-Z]{3}$/).optional().default("CDF"),
  magasin: z.enum(["supermarche", "marche"]).optional().default("supermarche"),
});

const schemaDictee = z.object({
  texte: z.string().min(3),
  produits_connus: z.array(z.string()).optional().default([]),
  contexte: z.unknown().optional(),
});

const schemaAssistant = z.object({
  message: z.string().min(1),
  historique: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string() })).optional().default([]),
  contexte: z.unknown().optional(),
});

const serveur = createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    });
    res.end();
    return;
  }

  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);

  try {
    if (req.method === "GET" && url.pathname === "/api/sante") {
      json(res, 200, { ok: true, modele: modeleCourant(), cleConfiguree: Boolean(process.env.DEEPSEEK_API_KEY) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/analyser-recette") {
      const body = requeteRecetteSchema.parse(await lireCorps(req));
      const reponse = await demanderJson(reponseRecetteSchema, [{ role: "system", content: RECETTE_SYSTEM }, { role: "user", content: JSON.stringify(body) }]);
      json(res, 200, reponse);
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/proposer-recettes") {
      const body = requetePropositionsSchema.parse(await lireCorps(req));
      const reponse = await demanderJson(reponsePropositionsSchema, [
        { role: "system", content: PROPOSITIONS_SYSTEM },
        { role: "user", content: JSON.stringify(body.contexte) },
      ], { temperature: 0.7 });
      json(res, 200, reponse);
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/astuce") {
      const body = requeteAstuceSchema.parse(await lireCorps(req));
      const reponse = await demanderJson(reponseAstuceSchema, [
        { role: "system", content: ASTUCE_SYSTEM },
        { role: "user", content: JSON.stringify(body.contexte) },
      ], { temperature: 0.85 });
      json(res, 200, reponse);
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/analyser-ticket") {
      const body = schemaTicket.parse(await lireCorps(req));
      const reponse = await demanderJson(reponseTicketSchema, [
        { role: "system", content: TICKET_SYSTEM },
        {
          role: "user",
          content: JSON.stringify({
            ticket: body.texte,
            produits_connus: body.produits_connus,
            localisation: body.localisation,
            devise: body.devise,
            magasin: body.magasin,
          }),
        },
      ]);
      json(res, 200, reponse);
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/interpreter-dictee") {
      const body = schemaDictee.parse(await lireCorps(req));
      const reponse = await demanderJson(reponseDicteeSchema, [
        { role: "system", content: DICTEE_SYSTEM },
        {
          role: "user",
          content: JSON.stringify({
            phrase: body.texte,
            produits_connus: body.produits_connus,
            contexte: body.contexte ?? null,
          }),
        },
      ]);
      json(res, 200, { ...reponse, actions: normaliserActions(reponse.actions) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/assistant") {
      const body = schemaAssistant.parse(await lireCorps(req));
      const messages: ChatMessage[] = [
        { role: "system", content: ASSISTANT_SYSTEM },
        { role: "system", content: `Contexte du foyer : ${JSON.stringify(body.contexte ?? {})}` },
        ...body.historique.map((h) => ({ role: h.role, content: h.content })),
        { role: "user", content: body.message },
      ];
      const reponse = await demanderJson(reponseAssistantSchema, messages, { temperature: 0.3 });
      json(res, 200, { ...reponse, actions: normaliserActions(reponse.actions) });
      return;
    }

    json(res, 404, { error: "Route inconnue" });
  } catch (error) {
    if (error instanceof z.ZodError) {
      json(res, 400, { error: "Requête invalide", details: error.issues });
      return;
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[doma-ai] ${req.method} ${url.pathname} → ${message}`);
    json(res, 500, { error: message });
  }
});

serveur.listen(PORT, () => {
  console.log(`[doma-ai] serveur prêt sur http://localhost:${PORT} (modèle ${modeleCourant()})`);
});
