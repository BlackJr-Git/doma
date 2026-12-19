import { describe, expect, it } from "vitest";

import { normaliserActions } from "../server/actions";
import { actionSchema, reponseAssistantSchema, reponseTicketSchema } from "../server/schemas";

describe("schémas du moteur IA", () => {
  it("valide une réponse de ticket structurée", () => {
    const parse = reponseTicketSchema.safeParse({
      magasin: "supermarche",
      articles: [
        {
          libelle_ticket: "LAIT DEMI ECREM 1L x2",
          nom: "Lait",
          quantite: 2,
          unite: "L",
          zone_conseillee: "frigo",
          note: "Retiré des courses",
          confiance: 0.95,
        },
      ],
      lignes_ignorees: ["TOTAL"],
    });
    expect(parse.success).toBe(true);
  });

  it("rejette un ticket sans article ou avec une zone inconnue", () => {
    expect(reponseTicketSchema.safeParse({ magasin: "supermarche", articles: [] }).success).toBe(false);
    expect(
      reponseTicketSchema.safeParse({
        articles: [{ nom: "Lait", zone_conseillee: "grenier" }],
      }).success,
    ).toBe(false);
  });

  it("applique la règle de confirmation : suppressions, jetés et transferts", () => {
    const actions = [
      { outil: "ajouter_stock", params: { produit: "Tomates", zone: "frigo" } },
      { outil: "changer_niveau", params: { produit: "Lait", niveau: "epuise" } },
      { outil: "retirer_stock", params: { produit: "Lait", raison: "jete" } },
      { outil: "transferer", params: { produit: "Poulet", zone_vers: "congelateur" } },
      { outil: "ajouter_liste", params: { produit_ou_libelle: "Café" } },
    ].map((a) => actionSchema.parse(a));

    const normalisees = normaliserActions(actions);
    expect(normalisees.map((a) => a.confirmation_requise)).toEqual([false, false, true, false, false]);
  });

  it("valide les actions de ménage et confirme toujours le report d'une tâche", () => {
    const actions = [
      { outil: "ajouter_tache", params: { nom: "Laver les vitres", piece: "Salon", frequence_jours: 15 } },
      { outil: "marquer_tache_faite", params: { tache: "Nettoyer la salle de bain" } },
      { outil: "reporter_tache", params: { tache: "Sortir les poubelles", jours: 1 } },
      { outil: "proposer_seance_menage", params: {} },
    ].map((a) => actionSchema.parse(a));
    expect(normaliserActions(actions).map((a) => a.confirmation_requise)).toEqual([false, false, true, false]);
    expect(actionSchema.safeParse({ outil: "ajouter_tache", params: {} }).success).toBe(false);
    expect(actionSchema.safeParse({ outil: "ajouter_tache", params: { nom: "Vitres", frequence_jours: 0 } }).success).toBe(false);
    expect(actionSchema.safeParse({ outil: "reporter_tache", params: { tache: "Poubelles", jours: 99 } }).success).toBe(false);
    expect(actionSchema.safeParse({ outil: "marquer_tache_faite", params: {} }).success).toBe(false);
  });

  it("rejette des paramètres incohérents avant toute exécution", () => {
    expect(actionSchema.safeParse({ outil: "ajouter_stock", params: { produit: "Lait", zone: "frigo", quantite: -1 } }).success).toBe(false);
    expect(actionSchema.safeParse({ outil: "transferer", params: { produit: "Lait", zone_vers: "grenier" } }).success).toBe(false);
    expect(actionSchema.safeParse({ outil: "retirer_stock", params: {} }).success).toBe(false);
  });

  it("confirme les transferts multiples même si le modèle ne le demande pas", () => {
    const actions = ["Poulet", "Poisson"].map((produit) => actionSchema.parse({ outil: "transferer", params: { produit, zone_vers: "congelateur" }, confirmation_requise: false }));
    expect(normaliserActions(actions).every((a) => a.confirmation_requise)).toBe(true);
  });

  it("valide une réponse d'assistant avec actions", () => {
    const parse = reponseAssistantSchema.safeParse({
      reponse: "Tu as du poulet au congélateur.",
      actions: [{ outil: "consulter_stock", params: { zone: "congelateur" } }],
    });
    expect(parse.success).toBe(true);
  });
});
