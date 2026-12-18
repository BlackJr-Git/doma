export const migration009 = `
CREATE TABLE retours_repas (
  id TEXT PRIMARY KEY, foyer_id TEXT NOT NULL REFERENCES foyers(id),
  repas_id TEXT, recette_id TEXT, titre TEXT NOT NULL,
  avis TEXT NOT NULL CHECK (avis IN ('aime','trop_long','bof')),
  portions_congelees INTEGER NOT NULL DEFAULT 0 CHECK (portions_congelees BETWEEN 0 AND 100),
  created_at TEXT NOT NULL,
  FOREIGN KEY (foyer_id, repas_id) REFERENCES repas_planifies(foyer_id, id)
);
CREATE INDEX idx_retours_recette ON retours_repas(foyer_id, recette_id, created_at);
CREATE TABLE plats_secours (
  id TEXT PRIMARY KEY, foyer_id TEXT NOT NULL REFERENCES foyers(id),
  titre TEXT NOT NULL, portions INTEGER NOT NULL CHECK (portions BETWEEN 0 AND 100),
  repas_id TEXT, recette_id TEXT, date_congelation TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
  FOREIGN KEY (foyer_id, repas_id) REFERENCES repas_planifies(foyer_id, id)
);
CREATE INDEX idx_plats_secours_foyer ON plats_secours(foyer_id, deleted_at, date_congelation);
PRAGMA user_version = 9;
`;
