// Migration 003 — remise à zéro complète du contenu du foyer.
// Remplace la purge conditionnelle de la 002 : toutes les données de contenu
// sont supprimées (produits, stock, mouvements, listes, paramètres, journal IA),
// quel que soit leur contenu. Le foyer et ses rayons sont conservés (recréés
// automatiquement sinon). Les prochaines migrations doivent rester additives.

export const migration003 = `PRAGMA foreign_keys = ON;

DELETE FROM mouvements_stock;
DELETE FROM stock_items;
DELETE FROM liste_courses;
DELETE FROM liste_fond;
DELETE FROM parametres;
DELETE FROM journal_ia;
DELETE FROM produits;

PRAGMA user_version = 3;
`;
