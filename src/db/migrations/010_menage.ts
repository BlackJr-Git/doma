export const migration010 = `
CREATE TABLE taches_menage (
  id TEXT PRIMARY KEY, foyer_id TEXT NOT NULL REFERENCES foyers(id),
  nom TEXT NOT NULL, piece TEXT NOT NULL,
  frequence_jours INTEGER NOT NULL CHECK (frequence_jours BETWEEN 1 AND 180),
  duree_min INTEGER NOT NULL CHECK (duree_min BETWEEN 1 AND 240),
  essentielle INTEGER NOT NULL DEFAULT 0 CHECK (essentielle IN (0,1)),
  dernier_fait_le TEXT, reportee_jusqua TEXT,
  produit_id TEXT REFERENCES produits(id),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
  UNIQUE (foyer_id, id)
);
CREATE INDEX idx_taches_menage_foyer ON taches_menage(foyer_id, deleted_at, piece, nom);
CREATE TABLE menage_historique (
  id TEXT PRIMARY KEY, foyer_id TEXT NOT NULL REFERENCES foyers(id),
  tache_id TEXT NOT NULL, fait_le TEXT NOT NULL, duree_min INTEGER CHECK (duree_min BETWEEN 1 AND 240),
  FOREIGN KEY (foyer_id, tache_id) REFERENCES taches_menage(foyer_id, id)
);
CREATE INDEX idx_menage_hist_tache ON menage_historique(foyer_id, tache_id, fait_le);
PRAGMA user_version = 10;
`;
