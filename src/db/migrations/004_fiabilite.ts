export const migration004 = `
ALTER TABLE stock_items ADD COLUMN liste_course_id TEXT REFERENCES liste_courses(id);
ALTER TABLE stock_items ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_stock_achat ON stock_items(liste_course_id);
UPDATE stock_items SET liste_course_id = (
  SELECT substr(p.cle, 11) FROM parametres p
  WHERE p.foyer_id = stock_items.foyer_id AND p.cle LIKE 'liste_lot:%' AND p.valeur = stock_items.id LIMIT 1
) WHERE liste_course_id IS NULL;
CREATE TABLE imports_ticket (
  foyer_id TEXT NOT NULL REFERENCES foyers(id),
  ligne_id TEXT NOT NULL,
  date TEXT NOT NULL,
  PRIMARY KEY (foyer_id, ligne_id)
);
PRAGMA user_version = 4;
`;
