import type { LigneTicket } from "../screens/ValidationTicket";

/**
 * Ticket d'exemple affiché quand on touche « Photo ticket » tant que la
 * lecture photo n'est pas branchée (les Edge Functions d'OCR arriveront plus tard).
 */
export const TICKET_DEMO: LigneTicket[] = [
  {
    id: "t1",
    nom: "Escalopes de dinde (500 g)",
    quantite: 1,
    unite: "barquette",
    note: "Fractionner en 2 portions",
    zoneSuggeree: "congelateur",
  },
  {
    id: "t2",
    nom: "Lait demi-écrémé",
    quantite: 2,
    unite: "bouteille",
    note: "Retiré des courses",
    zoneSuggeree: "frigo",
  },
  {
    id: "t3",
    nom: "Crème fraîche épaisse",
    note: "Retiré des courses",
    zoneSuggeree: "frigo",
  },
  {
    id: "t4",
    nom: "Huile d'olive vierge extra",
    note: "À l'abri de la lumière",
    zoneSuggeree: "placard",
  },
  {
    id: "t5",
    nom: "Café en grains (250 g)",
    note: "Boîte hermétique",
    zoneSuggeree: "placard",
  },
  {
    id: "t6",
    nom: "Papier cuisson air fryer",
    note: "Retiré des courses",
    zoneSuggeree: "placard",
  },
];
