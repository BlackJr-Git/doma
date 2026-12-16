// Migration 002 — purge des données fictives du seed de démonstration.
// Le seed n'existe plus dans l'app, mais les installations déjà créées (builds de test)
// gardent son contenu dans doma.db. On le supprime uniquement si la signature du seed
// est présente (Poulet fermier au congélateur 270 jours en kg) : une base vierge ou
// remplie uniquement avec de vraies saisies n'est pas touchée.

export const migration002 = `PRAGMA foreign_keys = ON;

CREATE TEMP TABLE IF NOT EXISTS _purge_demo (flag INTEGER);
DELETE FROM _purge_demo;
INSERT INTO _purge_demo (flag)
SELECT CASE WHEN EXISTS (
  SELECT 1 FROM produits
  WHERE nom_normalise = 'poulet fermier' AND duree_vie_congelateur_j = 270 AND unite_defaut = 'kg'
) THEN 1 ELSE 0 END;

DELETE FROM mouvements_stock WHERE (SELECT flag FROM _purge_demo) = 1;
DELETE FROM stock_items     WHERE (SELECT flag FROM _purge_demo) = 1;
DELETE FROM liste_courses   WHERE (SELECT flag FROM _purge_demo) = 1;
DELETE FROM liste_fond      WHERE (SELECT flag FROM _purge_demo) = 1;
DELETE FROM parametres      WHERE (SELECT flag FROM _purge_demo) = 1;
DELETE FROM journal_ia      WHERE (SELECT flag FROM _purge_demo) = 1;
DELETE FROM produits        WHERE (SELECT flag FROM _purge_demo) = 1;

DROP TABLE _purge_demo;

PRAGMA user_version = 2;
`;
