import type { Db } from "../../db/driver";
import { commande } from "../../db/transaction";
import { actionSchema } from "../../../server/schemas";
import {
  ajouterArticle,
  autoCompleterListe,
  listerListeOuverte,
  retirerArticle,
} from "../../db/repositories/courses";
import { listProduits, normaliserNom, upsertProduit } from "../../db/repositories/produits";
import { changerNiveau, entrerLot, listerStockActif, retirer, transferer } from "../../db/repositories/stock";
import type { Niveau, SourceStock, Zone } from "../../db/types";
import { libelleZone } from "../../ui/format";
import type { ActionIA } from "./client";

export interface OptionsActions {
  /** Source enregistrée sur les lots créés (brief §7 : « dictee » pour une dictée, « assistant » sinon). */
  source?: Extract<SourceStock, "dictee" | "assistant">;
}

const LIBELLE_NIVEAU: Record<Niveau, string> = {
  ok: "J'en ai",
  bas: "Il en reste peu",
  epuise: "Plus rien",
};

function texte(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function nombre(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function zoneValide(v: unknown): Zone | null {
  return v === "frigo" || v === "congelateur" || v === "placard" ? v : null;
}

function niveauValide(v: unknown): Niveau | null {
  return v === "ok" || v === "bas" || v === "epuise" ? v : null;
}

/**
 * Exécute localement les actions proposées par le moteur IA (brief §8) sur les
 * repositories — l'IA ne manipule jamais SQL. Retourne la liste des faits
 * appliqués (pour l'affichage), vide si aucune action n'a pu être appliquée.
 */
export const appliquerActionsIA = commande(appliquerActionsInterne);
async function appliquerActionsInterne(
  db: Db,
  foyerId: string,
  actions: ActionIA[],
  options: OptionsActions = {},
): Promise<string[]> {
  const source = options.source ?? "assistant";
  const faits: string[] = [];
  const produits = await listProduits(db, foyerId);
  const lots = await listerStockActif(db, foyerId);
  const liste = await listerListeOuverte(db, foyerId);

  const trouverProduit = (nom: string) => produits.find((p) => normaliserNom(p.nom) === normaliserNom(nom));
  const trouverLot = (nom: string, id?: unknown) => {
    const candidats = lots.filter((l) => id ? l.id === id : normaliserNom(l.nom) === normaliserNom(nom));
    if (candidats.length > 1) throw new Error(`Plusieurs lots de ${nom}. Précisez le lot depuis le stock.`);
    if (candidats.length === 0) throw new Error(`Aucun lot disponible pour ${nom}.`);
    return candidats[0];
  };

  for (const brute of actions) {
    produits.splice(0, produits.length, ...await listProduits(db, foyerId));
    lots.splice(0, lots.length, ...await listerStockActif(db, foyerId));
    liste.splice(0, liste.length, ...await listerListeOuverte(db, foyerId));
    const action = actionSchema.parse(brute);
    const p: Record<string, unknown> = action.params;
    const nom = texte(p.produit) || texte(p.produit_ou_libelle);
    switch (action.outil) {
      case "ajouter_stock": {
        if (!nom) break;
        const zone = zoneValide(p.zone) ?? "frigo";
        const existant = trouverProduit(nom);
        const produitId = existant?.id ?? (await upsertProduit(db, foyerId, { nom, zoneConseillee: zone }));
        await entrerLot(db, {
          foyerId,
          produitId,
          zone,
          quantite: nombre(p.quantite),
          unite: texte(p.unite) || null,
          portions: nombre(p.portions),
          source,
        });
        faits.push(`${nom} ajouté au ${libelleZone(zone).toLowerCase()}`);
        break;
      }
      case "changer_niveau": {
        const niveau = niveauValide(p.niveau);
        const lot = nom ? trouverLot(nom, p.stock_item_id) : undefined;
        if (niveau && lot) {
          await changerNiveau(db, lot.id, niveau);
          faits.push(`${lot.nom} → « ${LIBELLE_NIVEAU[niveau]} »`);
        }
        break;
      }
      case "retirer_stock": {
        const lot = nom ? trouverLot(nom, p.stock_item_id) : undefined;
        if (lot) {
          const raison = p.raison === "jete" ? "jete" : "consomme";
          await retirer(db, lot.id, raison);
          faits.push(`${lot.nom} ${raison === "jete" ? "jeté" : "consommé"}`);
        }
        break;
      }
      case "transferer": {
        const zoneVers = zoneValide(p.zone_vers);
        const lot = nom ? trouverLot(nom, p.stock_item_id) : undefined;
        if (lot && zoneVers) {
          await transferer(db, lot.id, zoneVers);
          faits.push(`${lot.nom} transféré vers ${libelleZone(zoneVers).toLowerCase()}`);
        }
        break;
      }
      case "ajouter_liste": {
        if (!nom) break;
        const produit = trouverProduit(nom);
        await ajouterArticle(db, {
          foyerId,
          produitId: produit?.id ?? null,
          libelleLibre: produit ? null : nom,
          quantite: nombre(p.quantite),
          unite: texte(p.unite) || null,
          magasin: p.magasin === "marche" ? "marche" : p.magasin === "supermarche" ? "supermarche" : null,
          raison: "assistant",
        });
        faits.push(`${nom} ajouté à la liste de courses`);
        break;
      }
      case "retirer_liste": {
        if (!nom) break;
        const item = liste.find(
          (l) =>
            normaliserNom(l.libelle).includes(normaliserNom(nom)) ||
            normaliserNom(nom).includes(normaliserNom(l.libelle)),
        );
        if (item) {
          await retirerArticle(db, item.id);
          faits.push(`${item.libelle} retiré de la liste`);
        }
        break;
      }
      // consulter_stock / conseil_conservation : réponse texte uniquement, aucune écriture.
      default:
        break;
    }
  }

  if (faits.length > 0) {
    // Règle « Liste automatique » : un produit de fond passé sous son déclencheur entre dans la liste.
    await autoCompleterListe(db, foyerId);
  }

  return faits;
}
