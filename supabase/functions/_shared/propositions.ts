import { z } from "npm:zod@4.6.7";

const nom = z.string().trim().min(1).max(200);
const duree = z.number().int().min(0).max(1440).nullable().default(null);

export const propositionRecetteSchema = z.object({
  titre: nom,
  description: z.string().trim().min(1).max(600),
  portions: z.number().int().min(1).max(100),
  preparationMin: duree,
  cuissonMin: duree,
  equipements: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  ingredients: z.array(z.object({
    libelle: nom,
    quantite: z.number().finite().positive().nullable().default(null),
    unite: z.string().trim().min(1).max(50).nullable().default(null),
    produitId: z.string().min(1).max(200).nullable().default(null),
  })).min(1).max(8),
  etapes: z.array(z.string().trim().min(1).max(500)).min(1).max(12),
}).strict();
export type PropositionRecette = z.infer<typeof propositionRecetteSchema>;

export const reponsePropositionsSchema = z.object({
  propositions: z.array(propositionRecetteSchema).min(1).max(4),
}).strict();

export const requetePropositionsSchema = z.object({
  contexte: z.record(z.string(), z.unknown()),
}).strict();

export const PROPOSITIONS_SYSTEM = `Tu es Doma, l'assistant d'une application de gestion de foyer. Propose 3 idées de plats pour la maison, en français.

Réponds UNIQUEMENT en JSON valide, sans texte autour :
{
  "propositions": [
    {
      "titre": "nom du plat",
      "description": "une phrase d'accroche",
      "portions": 2,
      "preparationMin": 10,
      "cuissonMin": 20,
      "equipements": ["air fryer"],
      "ingredients": [{ "libelle": "riz", "quantite": 200, "unite": "g", "produitId": "id-du-produit-si-connu" }],
      "etapes": ["Étape courte et concrète."]
    }
  ]
}

Règles :
- Des plats SIMPLES : 8 ingrédients maximum, 30 minutes en tout en semaine (respecte tempsSemaineMin du contexte), étapes courtes.
- Adapte au contexte : équipements disponibles (n'utilise que ceux-là), localisation et saison (mois), allergies et exclusions (strictement interdites), régime, portions habituelles.
- Varie autour des plats habituels (inspire-toi des titres fournis, sans les recopier tels quels) et écoute les retours : évite les plats marqués « trop_long » ou « bof ».
- Priorité aux produits du contexte « stock_urgent » (à périmer ou congelés anciens) et au stock disponible ; n'invente aucun produit qu'il ne pourrait pas acheter localement.
- Si le contexte fournit « produits_connus » (liste {id, nom}) et qu'un ingrédient correspond, réutilise exactement ce nom et ce produitId. Sinon produitId = null.
- Les quantités sont en grammes, millilitres, pièces, etc. ; utilise null si tu n'es pas sûr.
- Les associations d'ingrédients doivent être réalistes et appétissantes ; pas d'idée farfelue.
- Termine par 2 à 6 étapes claires. Aucun texte hors du JSON.`;
