import { generationFoyer, getDatabase } from "../../db/client";
import type { Db } from "../../db/driver";
import type { ListeCourse, Niveau, StockActif, Zone } from "../../db/types";
import { atomique } from "../../db/transaction";
import { ajouterArticle, ajouterListeFond, autoCompleterListe } from "../../db/repositories/courses";
import { modifierArticleCourses, modifierHabitudes, type EditionCourses, cocherArticle, decocherArticle, retirerArticle, retirerListeFond, changerDeclencheurFond, type ListerListeFond } from "../../db/repositories/courses";
import { entrerLot } from "../../db/repositories/stock";
import { upsertProduit } from "../../db/repositories/produits";
import { actionAnnulable, type Annulation } from "../../db/repositories/annulations";

const suivant: Record<Niveau, Niveau> = { ok: "bas", bas: "epuise", epuise: "ok" };
export function creerCommandesFoyer(rafraichir: () => Promise<void>, afficher: (message: string) => void, proposerAnnulation: (a: Annulation) => void, foyerAttendu: string) {
  const occupes = new Set<string>();
  const executer = async (action: (db: Db, foyerId: string) => Promise<string | void | { texte: string; annulation: Annulation }>, cle?: string) => {
    if (cle && occupes.has(cle)) return;
    if (cle) occupes.add(cle);
    const generation = generationFoyer;
    try {
      const { db, foyerId } = await getDatabase();
      if (foyerId !== foyerAttendu) throw new Error("Le foyer a changé. Réessayez depuis le foyer actif.");
      const message = await atomique(db, async (tx) => {
        if (generation !== generationFoyer) throw new Error("Le foyer a changé. Réessayez depuis le foyer actif.");
        const resultat = await action(tx, foyerId);
        await autoCompleterListe(tx, foyerId);
        return resultat;
      });
      await rafraichir();
      if (generation !== generationFoyer) return;
      if (typeof message === "string") afficher(message);
      else if (message) { afficher(message.texte); proposerAnnulation(message.annulation); }
    } catch (e) { if (generation === generationFoyer) afficher(e instanceof Error ? e.message : "Écriture impossible. Votre saisie est conservée."); throw e; }
    finally { if (cle) occupes.delete(cle); }
  };
  return {
    cyclerNiveau: (item: StockActif) => executer(async (db, foyerId) => { const a = await actionAnnulable(db, foyerId, item.id, { type: "niveau", niveau: suivant[item.niveau] }); return { texte: `${item.nom} : niveau mis à jour.`, annulation: a }; }, item.id),
    congeler: (item: StockActif) => executer(async (db, foyerId) => { const a = await actionAnnulable(db, foyerId, item.id, { type: "transfert", zone: "congelateur" }); return { texte: `${item.nom} déplacé au congélateur.`, annulation: a }; }, item.id),
    ajouterCourses: (item: StockActif) => executer(async (db, foyerId) => { await ajouterArticle(db, { foyerId, produitId: item.produit_id, raison: "assistant" }); return `${item.nom} ajouté à la liste de courses.`; }),
    creerAuStock: (nom: string, zone: Zone) => executer(async (db, foyerId) => { const produitId = await upsertProduit(db, foyerId, { nom, zoneConseillee: zone }); await entrerLot(db, { foyerId, produitId, zone, source: "manuel" }); }),
    cocher: (item: ListeCourse, zoneLibre?: Zone) => executer(async (db) => { await cocherArticle(db, item.id, new Date(), zoneLibre ? { zoneLibre } : {}); return item.produit_id || zoneLibre ? `${item.libelle} ajouté au stock.` : `${item.libelle} coché, sans entrée au stock.`; }),
    decocher: (item: ListeCourse) => executer(async (db) => { const r = await decocherArticle(db, item.id); return `${item.libelle} remis sur la liste${r === "lot_conserve" ? " (le lot modifié est conservé)" : r === "lot_annule" ? " (lot annulé)" : ""}.`; }),
    ajouterArticleListe: (libelle: string, magasin: "supermarche" | "marche") => executer(async (db, foyerId) => { await ajouterArticle(db, { foyerId, libelleLibre: libelle, magasin, raison: "manuel" }); return `${libelle} ajouté à la liste de courses.`; }),
    modifierCourses: (id: string, valeurs: EditionCourses) => executer((db, foyerId) => modifierArticleCourses(db, foyerId, id, valeurs)),
    retirerArticleListe: (item: ListeCourse) => executer(async (db) => { await retirerArticle(db, item.id); return `${item.libelle} retiré de la liste de courses.`; }, item.id),
    modifierFond: (id: string, valeurs: EditionCourses) => executer((db, foyerId) => modifierHabitudes(db, foyerId, id, valeurs)),
    ajouterFond: (nom: string, declencheur: "bas" | "epuise") => executer(async (db, foyerId) => { const produitId = await upsertProduit(db, foyerId, { nom }); await ajouterListeFond(db, foyerId, produitId, declencheur); return `${nom} ajouté à la liste de fond.`; }),
    retirerFond: (id: string) => executer(async (db) => { await retirerListeFond(db, id); return "Produit retiré de la liste de fond."; }),
    basculerFond: (f: ListerListeFond) => executer((db) => changerDeclencheurFond(db, f.id, f.declencheur === "bas" ? "epuise" : "bas")),
  };
}
