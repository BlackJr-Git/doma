import type { LigneTicket } from "../screens/ValidationTicket";

/**
 * Ticket d'exemple affiché quand on touche « Photo ticket » tant que la
 * lecture photo n'est pas branchée (les Edge Functions d'OCR arriveront plus tard).
 */
/**
 * Texte brut du ticket de démonstration : il est envoyé au serveur IA pour
 * être structuré (tant que la lecture photo/OCR n'est pas branchée).
 */
export const TICKET_DEMO_TEXTE = `SUPERMARCHE LA COLIBRE
ESCALOPES DE DINDE 500G     6,90
LAIT DEMI ECREM 1L x2       3,20
CREME FRAICHE EPAISSE 15CL  2,10
HUILE OLIVE VIERGE EXTRA 1L 9,50
CAFE GRAINS 250G            5,40
PAPIER CUISSON AIR FRYER    2,80
TOTAL                       30,00
TVA 5%                       1,50
CB                          30,00`;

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
