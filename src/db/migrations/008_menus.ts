export const migration008 = `
CREATE TABLE repas_planifies (
  id TEXT PRIMARY KEY, foyer_id TEXT NOT NULL REFERENCES foyers(id),
  date_soir TEXT NOT NULL, type TEXT NOT NULL CHECK (type IN ('recette','restes','sortie','libre')),
  titre TEXT NOT NULL, recette_id TEXT REFERENCES recettes(id), recette_revision INTEGER,
  recette_snapshot TEXT, portions INTEGER CHECK (portions BETWEEN 1 AND 100),
  statut TEXT NOT NULL DEFAULT 'prevu' CHECK (statut IN ('prevu','cuisine','annule')),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0), derniere_commande_id TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE (foyer_id, id),
  CHECK ((type = 'recette' AND recette_id IS NOT NULL AND recette_revision IS NOT NULL AND recette_snapshot IS NOT NULL AND portions IS NOT NULL)
    OR (type <> 'recette' AND recette_id IS NULL AND recette_revision IS NULL AND recette_snapshot IS NULL))
);
CREATE UNIQUE INDEX idx_un_repas_par_soir ON repas_planifies(foyer_id, date_soir) WHERE statut <> 'annule';
CREATE UNIQUE INDEX idx_commande_repas ON repas_planifies(foyer_id, derniere_commande_id) WHERE derniere_commande_id IS NOT NULL;
CREATE INDEX idx_repas_foyer_date ON repas_planifies(foyer_id, date_soir, statut);
CREATE TABLE reservations_repas (
  id TEXT PRIMARY KEY, foyer_id TEXT NOT NULL REFERENCES foyers(id), repas_id TEXT NOT NULL,
  ingredient_cle TEXT NOT NULL, produit_id TEXT REFERENCES produits(id), libelle TEXT NOT NULL,
  quantite REAL CHECK (quantite > 0), unite TEXT,
  etat TEXT NOT NULL CHECK (etat IN ('disponible','partiel','incertain','manquant')),
  manquant REAL CHECK (manquant >= 0), partage INTEGER NOT NULL CHECK (partage IN (0,1)),
  UNIQUE (foyer_id, id), UNIQUE (foyer_id, repas_id, ingredient_cle),
  FOREIGN KEY (foyer_id, repas_id) REFERENCES repas_planifies(foyer_id, id)
);
CREATE INDEX idx_reservations_produit ON reservations_repas(foyer_id, produit_id);
CREATE TABLE allocations_repas (
  id TEXT PRIMARY KEY, foyer_id TEXT NOT NULL REFERENCES foyers(id), reservation_id TEXT NOT NULL,
  stock_item_id TEXT NOT NULL REFERENCES stock_items(id), revision_lot INTEGER NOT NULL CHECK (revision_lot >= 0),
  quantite REAL CHECK (quantite > 0), unite TEXT, ordre INTEGER NOT NULL CHECK (ordre >= 0),
  UNIQUE (reservation_id, stock_item_id),
  FOREIGN KEY (foyer_id, reservation_id) REFERENCES reservations_repas(foyer_id, id)
);
CREATE INDEX idx_allocations_lot ON allocations_repas(foyer_id, stock_item_id);
CREATE TABLE contributions_courses (
  id TEXT PRIMARY KEY, foyer_id TEXT NOT NULL REFERENCES foyers(id),
  liste_course_id TEXT NOT NULL REFERENCES liste_courses(id), repas_id TEXT,
  origine TEXT NOT NULL CHECK (origine IN ('manuel','fond','epuise','assistant','menu')),
  origine_cle TEXT NOT NULL, quantite REAL CHECK (quantite > 0), unite TEXT,
  prioritaire INTEGER NOT NULL DEFAULT 0 CHECK (prioritaire IN (0,1)),
  UNIQUE (liste_course_id, origine, origine_cle),
  FOREIGN KEY (foyer_id, repas_id) REFERENCES repas_planifies(foyer_id, id),
  CHECK (origine <> 'menu' OR repas_id IS NOT NULL)
);
CREATE INDEX idx_contributions_repas ON contributions_courses(foyer_id, repas_id);
INSERT INTO contributions_courses (id, foyer_id, liste_course_id, origine, origine_cle, quantite, unite)
SELECT id, foyer_id, id, CASE WHEN raison = 'menu' THEN 'manuel' ELSE raison END, id, quantite, unite
FROM liste_courses;
PRAGMA user_version = 8;
`;
