import type { ActionIA } from "./schemas.ts";

/** Applique la règle de confirmation du brief (§8) côté serveur. */
export function normaliserActions(actions: ActionIA[]): ActionIA[] {
  return actions.map((action) => {
    const supprime = ["retirer_stock", "retirer_liste", "transferer"].includes(action.outil);
    const jete = action.params?.raison === "jete";
    const confirmee = supprime || jete || action.confirmation_requise === true;
    return { ...action, confirmation_requise: confirmee };
  });
}
