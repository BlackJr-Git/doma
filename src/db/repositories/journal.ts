import type { Db } from "../driver";
import { commande } from "../transaction";
import { newId } from "../../lib/uuid";

export type FonctionIA = "ticket" | "dictee" | "assistant";

export interface EntreeJournalIA {
  id: string;
  foyer_id: string;
  fonction: FonctionIA;
  entree: string | null;
  reponse_json: string;
  corrections: string | null;
  date: string;
}

/** Journal IA (brief §7) : réponse brute du modèle + corrections faites à la validation. */
export const journaliserReponseIA = commande(journaliserReponseIAInterne);
async function journaliserReponseIAInterne(
  db: Db,
  foyerId: string,
  fonction: FonctionIA,
  entree: string | null,
  reponse: unknown,
): Promise<string> {
  const id = newId();
  await db.runAsync(
    "INSERT INTO journal_ia (id, foyer_id, fonction, entree, reponse_json) VALUES (?, ?, ?, ?, ?)",
    [id, foyerId, fonction, entree, JSON.stringify(reponse)],
  );
  return id;
}

export const enregistrerCorrectionsIA = commande(enregistrerCorrectionsIAInterne);
async function enregistrerCorrectionsIAInterne(db: Db, journalId: string, corrections: unknown): Promise<void> {
  await db.runAsync("UPDATE journal_ia SET corrections = ? WHERE id = ?", [JSON.stringify(corrections), journalId]);
}

export async function listerJournalIA(db: Db, foyerId: string, limite = 20): Promise<EntreeJournalIA[]> {
  return db.getAllAsync<EntreeJournalIA>(
    "SELECT * FROM journal_ia WHERE foyer_id = ? ORDER BY date DESC LIMIT ?",
    [foyerId, limite],
  );
}
