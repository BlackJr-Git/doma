import type { Db } from "../driver";
import { commande } from "../transaction";
import { newId } from "../../lib/uuid";

export type CategorieAstuce = "rangement" | "conservation" | "anti-gaspillage" | "cuisine" | "menage";

export interface Astuce {
  id: string;
  texte: string;
  categorie: CategorieAstuce;
  creeLe: string;
}

interface LigneAstuce {
  id: string;
  texte: string;
  categorie: CategorieAstuce;
  created_at: string;
}

/** Dernière astuce enregistrée pour ce foyer (ou null s'il n'y en a jamais eu). */
export async function lireDerniereAstuce(db: Db, foyerId: string): Promise<Astuce | null> {
  const ligne = await db.getFirstAsync<LigneAstuce>(
    "SELECT id, texte, categorie, created_at FROM astuces WHERE foyer_id = ? ORDER BY created_at DESC, id DESC LIMIT 1",
    [foyerId],
  );
  return ligne ? { id: ligne.id, texte: ligne.texte, categorie: ligne.categorie, creeLe: ligne.created_at } : null;
}

/** Textes des dernières astuces, pour demander à l'IA de ne pas se répéter. */
export async function listerAstucesRecentes(db: Db, foyerId: string, limite = 5): Promise<string[]> {
  const lignes = await db.getAllAsync<{ texte: string }>(
    "SELECT texte FROM astuces WHERE foyer_id = ? ORDER BY created_at DESC, id DESC LIMIT ?",
    [foyerId, limite],
  );
  return lignes.map((l) => l.texte);
}

/** Enregistre une nouvelle astuce et ne garde que les 20 plus récentes par foyer. */
export const enregistrerAstuce = commande(
  async (db: Db, foyerId: string, entree: { texte: string; categorie: CategorieAstuce }): Promise<Astuce> => {
    const texte = entree.texte.trim();
    if (texte.length < 20 || texte.length > 320) throw new Error("Astuce invalide : texte trop court ou trop long.");
    const maintenant = new Date().toISOString();
    const id = newId();
    await db.runAsync(
      "INSERT INTO astuces (id, foyer_id, texte, categorie, created_at) VALUES (?, ?, ?, ?, ?)",
      [id, foyerId, texte, entree.categorie, maintenant],
    );
    await db.runAsync(
      "DELETE FROM astuces WHERE foyer_id = ? AND id NOT IN (SELECT id FROM astuces WHERE foyer_id = ? ORDER BY created_at DESC, id DESC LIMIT 20)",
      [foyerId, foyerId],
    );
    return { id, texte, categorie: entree.categorie, creeLe: maintenant };
  },
);
