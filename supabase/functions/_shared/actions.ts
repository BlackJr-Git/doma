import type { ActionIA } from "./schemas.ts";

/** Applique la règle de confirmation du brief (§8) côté serveur. */
export function normaliserActions(actions: ActionIA[]): ActionIA[] {
  const transfertsMultiples = actions.filter((a) => a.outil === "transferer").length > 1;
  return actions.map((action) => {
    const supprime = ["retirer_stock", "retirer_liste"].includes(action.outil) || (action.outil === "transferer" && transfertsMultiples);
    const jete = action.outil === "retirer_stock" && action.params.raison === "jete";
    const reporte = action.outil === "reporter_tache";
    const confirmee = supprime || jete || reporte || action.confirmation_requise === true;
    return { ...action, confirmation_requise: confirmee };
  });
}
