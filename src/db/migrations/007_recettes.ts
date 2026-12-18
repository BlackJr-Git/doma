export const migration007 = `
CREATE TABLE recettes (
  id TEXT PRIMARY KEY, foyer_id TEXT NOT NULL REFERENCES foyers(id), titre TEXT NOT NULL,
  titre_normalise TEXT NOT NULL, portions INTEGER NOT NULL CHECK (portions BETWEEN 1 AND 100),
  preparation_min INTEGER CHECK (preparation_min >= 0), cuisson_min INTEGER CHECK (cuisson_min >= 0),
  equipements TEXT NOT NULL DEFAULT '[]', source TEXT NOT NULL CHECK (source IN ('manuel','photo','dictee','ia')),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
  UNIQUE (foyer_id, id)
);
CREATE INDEX idx_recettes_foyer ON recettes(foyer_id, deleted_at, titre_normalise);
CREATE TABLE recette_ingredients (
  id TEXT PRIMARY KEY, foyer_id TEXT NOT NULL REFERENCES foyers(id), recette_id TEXT NOT NULL,
  produit_id TEXT, libelle TEXT NOT NULL, quantite REAL CHECK (quantite > 0), unite TEXT,
  confiance REAL CHECK (confiance BETWEEN 0 AND 1), ordre INTEGER NOT NULL CHECK (ordre >= 0),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
  FOREIGN KEY (foyer_id, recette_id) REFERENCES recettes(foyer_id, id),
  FOREIGN KEY (produit_id) REFERENCES produits(id)
);
CREATE INDEX idx_ingredients_recette ON recette_ingredients(foyer_id, recette_id, deleted_at, ordre);
CREATE TABLE recette_etapes (
  id TEXT PRIMARY KEY, foyer_id TEXT NOT NULL REFERENCES foyers(id), recette_id TEXT NOT NULL,
  texte TEXT NOT NULL, ordre INTEGER NOT NULL CHECK (ordre >= 0),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
  FOREIGN KEY (foyer_id, recette_id) REFERENCES recettes(foyer_id, id)
);
CREATE INDEX idx_etapes_recette ON recette_etapes(foyer_id, recette_id, deleted_at, ordre);
CREATE TABLE brouillons_recette (
  foyer_id TEXT NOT NULL REFERENCES foyers(id), cle TEXT NOT NULL, donnees TEXT NOT NULL,
  updated_at TEXT NOT NULL, PRIMARY KEY (foyer_id, cle)
);
PRAGMA user_version = 7;
`;
