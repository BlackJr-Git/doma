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
import { creerTache, listerTaches, lireModeMenage, marquerFaite, reporterTache } from "../../db/repositories/menage";
import { changerNiveau, entrerLot, listerStockActif, retirer, transferer } from "../../db/repositories/stock";
import { contexteDepuisStock, proposerSeance, TACHES_COURANTES, type ModeMenage } from "../../db/rules/menage";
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
  const taches = await listerTaches(db, foyerId);

  const trouverProduit = (nom: string) => produits.find((p) => normaliserNom(p.nom) === normaliserNom(nom));
  const trouverLot = (nom: string, id?: unknown) => {
    const candidats = lots.filter((l) => id ? l.id === id : normaliserNom(l.nom) === normaliserNom(nom));
    if (candidats.length > 1) throw new Error(`Plusieurs lots de ${nom}. Précisez le lot depuis le stock.`);
    if (candidats.length === 0) throw new Error(`Aucun lot disponible pour ${nom}.`);
    return candidats[0];
  };
  const trouverTache = (nomTache: string, piece?: unknown, id?: unknown) => {
    const idVal = texte(id);
    const parId = idVal ? taches.find((t) => t.id === idVal) : undefined;
    if (parId) return parId;
    const mot = normaliserNom(nomTache);
    const pieceVal = normaliserNom(texte(piece));
    let candidats = taches.filter((t) => {
      const n = normaliserNom(t.nom);
      return n === mot || n.includes(mot) || mot.includes(n);
    });
    if (pieceVal) candidats = candidats.filter((t) => normaliserNom(t.piece) === pieceVal);
    if (candidats.length > 1) {
      const exacts = candidats.filter((t) => normaliserNom(t.nom) === mot);
      if (exacts.length === 1) return exacts[0];
      throw new Error(`Plusieurs tâches de ménage correspondent à ${nomTache}. Précisez la pièce.`);
    }
    if (candidats.length === 0) throw new Error(`Aucune tâche de ménage nommée « ${nomTache} ».`);
    return candidats[0];
  };

  for (const brute of actions) {
    produits.splice(0, produits.length, ...await listProduits(db, foyerId));
    lots.splice(0, lots.length, ...await listerStockActif(db, foyerId));
    liste.splice(0, liste.length, ...await listerListeOuverte(db, foyerId));
    taches.splice(0, taches.length, ...await listerTaches(db, foyerId));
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
      case "ajouter_tache": {
        const nomTache = texte(p.nom);
        if (!nomTache) break;
        const modele = TACHES_COURANTES.find((t) => normaliserNom(t.nom) === normaliserNom(nomTache));
        const piece = texte(p.piece) || modele?.piece || "Maison";
        const existante = taches.find(
          (t) => normaliserNom(t.nom) === normaliserNom(nomTache) && normaliserNom(t.piece) === normaliserNom(piece),
        );
        if (existante) {
          faits.push(`« ${existante.nom} » (${existante.piece}) est déjà dans le ménage`);
          break;
        }
        const frequence = typeof p.frequence_jours === "number" ? p.frequence_jours : modele?.frequenceJours ?? 7;
        const duree = typeof p.duree_min === "number" ? p.duree_min : modele?.dureeMin ?? 15;
        const essentielle = typeof p.essentielle === "boolean" ? p.essentielle : modele?.essentielle ?? false;
        await creerTache(db, foyerId, { nom: nomTache, piece, frequenceJours: frequence, dureeMin: duree, essentielle, produitId: null });
        faits.push(`Tâche « ${nomTache} » ajoutée au ménage (${piece}, tous les ${frequence} j)`);
        break;
      }
      case "marquer_tache_faite": {
        const nomTache = texte(p.tache);
        if (!nomTache) break;
        const tache = trouverTache(nomTache, p.piece, p.tache_id);
        const resultat = await marquerFaite(db, foyerId, tache.id);
        faits.push(
          `« ${tache.nom} » (${tache.piece}) marquée faite${resultat.frequenceAjustee !== null ? ` · fréquence ajustée à ${resultat.frequenceAjustee} jours` : ""}`,
        );
        break;
      }
      case "reporter_tache": {
        const nomTache = texte(p.tache);
        if (!nomTache) break;
        const tache = trouverTache(nomTache, p.piece, p.tache_id);
        const jours = typeof p.jours === "number" ? p.jours : 1;
        await reporterTache(db, foyerId, tache.id, jours);
        faits.push(`« ${tache.nom} » (${tache.piece}) reportée de ${jours} jour${jours > 1 ? "s" : ""}`);
        break;
      }
      case "proposer_seance_menage": {
        const modeChoisi: ModeMenage = p.mode === "minimum" ? "minimum" : p.mode === "normal" ? "normal" : await lireModeMenage(db, foyerId);
        const seance = proposerSeance(taches, new Date(), modeChoisi, contexteDepuisStock(lots));
        if (seance.taches.length === 0) faits.push("Aucune tâche de ménage à proposer pour le moment.");
        else faits.push(`${seance.libelle} (${seance.minutes} min) : ${seance.taches.map((t) => `${t.nom} — ${t.piece} (${t.duree_min} min)`).join(", ")}`);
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
