export const migration011 = `
CREATE TABLE astuces (
  id TEXT PRIMARY KEY, foyer_id TEXT NOT NULL REFERENCES foyers(id),
  texte TEXT NOT NULL,
  categorie TEXT NOT NULL DEFAULT 'conservation' CHECK (categorie IN ('rangement','conservation','anti-gaspillage','cuisine','menage')),
  created_at TEXT NOT NULL,
  UNIQUE (foyer_id, id)
);
CREATE INDEX idx_astuces_foyer ON astuces(foyer_id, created_at);
PRAGMA user_version = 11;
`;
