// Migration 001 — schéma SQLite local V1 (extrait du brief Doma, doma_schema_v1.sql)
// Ne jamais modifier une migration livrée : ajouter 002_*.ts.

export const migration001 = `PRAGMA foreign_keys = ON;


-- ---------------------------------------------------------------------
-- Foyer : un seul pour l'instant, mais présent dès le départ
-- ---------------------------------------------------------------------
CREATE TABLE foyers (
  id          TEXT PRIMARY KEY,
  nom         TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  deleted_at  TEXT
);


-- ---------------------------------------------------------------------
-- Rayons : pour trier la liste de courses dans l'ordre du magasin
-- ---------------------------------------------------------------------
CREATE TABLE rayons (
  id          TEXT PRIMARY KEY,
  foyer_id    TEXT NOT NULL REFERENCES foyers(id),
  nom         TEXT NOT NULL,              -- 'Fruits et légumes', 'Frais', 'Épicerie'…
  ordre       INTEGER NOT NULL DEFAULT 0, -- ordre de passage dans le magasin
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  deleted_at  TEXT
);


-- ---------------------------------------------------------------------
-- Catalogue de produits : ce que Doma "connaît"
-- Rempli progressivement par l'IA (ticket, dictée) et corrigé par toi.
-- ---------------------------------------------------------------------
CREATE TABLE produits (
  id                        TEXT PRIMARY KEY,
  foyer_id                  TEXT NOT NULL REFERENCES foyers(id),
  nom                       TEXT NOT NULL,       -- nom affiché
  nom_normalise             TEXT NOT NULL,       -- minuscules sans accents, pour la recherche
  categorie                 TEXT,                -- 'légume', 'viande', 'laitage'…
  type                      TEXT NOT NULL DEFAULT 'alimentaire'
                            CHECK (type IN ('alimentaire','menager')),
  rayon_id                  TEXT REFERENCES rayons(id),
  magasin_prefere           TEXT CHECK (magasin_prefere IN ('supermarche','marche')),
  zone_conseillee           TEXT NOT NULL DEFAULT 'frigo'
                            CHECK (zone_conseillee IN ('frigo','congelateur','placard')),
  duree_vie_frigo_j         INTEGER,             -- durées de vie typiques, en jours
  duree_vie_congelateur_j   INTEGER,
  duree_vie_placard_j       INTEGER,
  duree_vie_ouvert_j        INTEGER,             -- une fois entamé
  unite_defaut              TEXT,                -- 'pièce', 'g', 'botte', 'tas', 'sachet'…
  conseil_conservation      TEXT,                -- texte de l'IA ("fractionner en portions"…)
  created_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  deleted_at                TEXT
);
CREATE UNIQUE INDEX idx_produits_nom ON produits(foyer_id, nom_normalise)
  WHERE deleted_at IS NULL;


-- ---------------------------------------------------------------------
-- Stock : ce qui est réellement chez toi, zone par zone
-- Une ligne = un lot (ex. "4 portions de viande hachée congelées le 10/12")
-- ---------------------------------------------------------------------
CREATE TABLE stock_items (
  id                      TEXT PRIMARY KEY,
  foyer_id                TEXT NOT NULL REFERENCES foyers(id),
  produit_id              TEXT NOT NULL REFERENCES produits(id),
  zone                    TEXT NOT NULL
                          CHECK (zone IN ('frigo','congelateur','placard')),
  niveau                  TEXT NOT NULL DEFAULT 'ok'
                          CHECK (niveau IN ('ok','bas','epuise')), -- j'en ai / un peu / plus rien
  quantite                REAL,                -- optionnelle : le niveau suffit souvent
  unite                   TEXT,
  portions                INTEGER,             -- pour les lots fractionnés / le batch cooking
  date_entree             TEXT NOT NULL,
  date_ouverture          TEXT,
  date_congelation        TEXT,
  date_peremption_estimee TEXT,                -- recalculée à chaque changement de zone
  source                  TEXT NOT NULL DEFAULT 'manuel'
                          CHECK (source IN ('ticket','dictee','assistant','liste','manuel')),
  statut                  TEXT NOT NULL DEFAULT 'actif'
                          CHECK (statut IN ('actif','consomme','jete')),
  created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  deleted_at              TEXT
);
CREATE INDEX idx_stock_actif     ON stock_items(foyer_id, statut, zone);
CREATE INDEX idx_stock_peremption ON stock_items(date_peremption_estimee)
  WHERE statut = 'actif';


-- ---------------------------------------------------------------------
-- Mouvements : historique de tout ce qui entre, sort ou change de zone
-- Sert à l'IA de fond pour apprendre tes rythmes de consommation
-- et mesurer le gaspillage (critère de réussite de la V1).
-- ---------------------------------------------------------------------
CREATE TABLE mouvements_stock (
  id             TEXT PRIMARY KEY,
  foyer_id       TEXT NOT NULL REFERENCES foyers(id),
  stock_item_id  TEXT REFERENCES stock_items(id),
  produit_id     TEXT NOT NULL REFERENCES produits(id),
  type           TEXT NOT NULL
                 CHECK (type IN ('entree','consomme','jete','transfert','niveau')),
  zone_depuis    TEXT,
  zone_vers      TEXT,
  niveau_vers    TEXT,
  source         TEXT,
  date           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX idx_mouvements_produit ON mouvements_stock(produit_id, date);


-- ---------------------------------------------------------------------
-- Liste de fond : les produits de base à toujours avoir
-- ---------------------------------------------------------------------
CREATE TABLE liste_fond (
  id                   TEXT PRIMARY KEY,
  foyer_id             TEXT NOT NULL REFERENCES foyers(id),
  produit_id           TEXT NOT NULL REFERENCES produits(id),
  declencheur          TEXT NOT NULL DEFAULT 'bas'
                       CHECK (declencheur IN ('bas','epuise')), -- quand l'ajouter à la liste
  quantite_habituelle  REAL,
  unite                TEXT,
  actif                INTEGER NOT NULL DEFAULT 1,
  updated_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  deleted_at           TEXT
);


-- ---------------------------------------------------------------------
-- Liste de courses
-- ---------------------------------------------------------------------
CREATE TABLE liste_courses (
  id              TEXT PRIMARY KEY,
  foyer_id        TEXT NOT NULL REFERENCES foyers(id),
  produit_id      TEXT REFERENCES produits(id),   -- NULL si saisie libre pas encore reconnue
  libelle_libre   TEXT,
  quantite        REAL,
  unite           TEXT,
  magasin         TEXT CHECK (magasin IN ('supermarche','marche')),
  raison          TEXT NOT NULL DEFAULT 'manuel'
                  CHECK (raison IN ('fond','epuise','manuel','assistant','menu')),
  coche           INTEGER NOT NULL DEFAULT 0,
  date_coche      TEXT,
  ajoute_au_stock INTEGER NOT NULL DEFAULT 0,      -- coché au magasin => entré dans le stock
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  deleted_at      TEXT,
  CHECK (produit_id IS NOT NULL OR libelle_libre IS NOT NULL)
);
CREATE INDEX idx_liste_ouverte ON liste_courses(foyer_id, coche);


-- ---------------------------------------------------------------------
-- Paramètres (clé / valeur) : heures d'absence, heure des rappels…
-- ex. ('absence_semaine', '{"debut":"08:00","fin":"18:00"}')
-- ---------------------------------------------------------------------
CREATE TABLE parametres (
  foyer_id    TEXT NOT NULL REFERENCES foyers(id),
  cle         TEXT NOT NULL,
  valeur      TEXT NOT NULL,                -- JSON
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  PRIMARY KEY (foyer_id, cle)
);


-- ---------------------------------------------------------------------
-- Journal IA : réponses brutes du modèle + tes corrections
-- Pour repérer les erreurs fréquentes et améliorer les consignes.
-- ---------------------------------------------------------------------
CREATE TABLE journal_ia (
  id            TEXT PRIMARY KEY,
  foyer_id      TEXT NOT NULL REFERENCES foyers(id),
  fonction      TEXT NOT NULL CHECK (fonction IN ('ticket','dictee','assistant')),
  entree        TEXT,                       -- texte dicté / message (pas l'image)
  reponse_json  TEXT NOT NULL,
  corrections   TEXT,                       -- JSON des modifications faites à la validation
  date          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);


-- ---------------------------------------------------------------------
-- Vues utiles pour les écrans et l'IA de fond
-- ---------------------------------------------------------------------
CREATE VIEW v_stock_actif AS
SELECT s.*, p.nom, p.categorie, p.type
FROM stock_items s
JOIN produits p ON p.id = s.produit_id
WHERE s.statut = 'actif' AND s.deleted_at IS NULL;


-- Produits à consommer (ou congeler) dans les 2 jours
CREATE VIEW v_bientot_perimes AS
SELECT * FROM v_stock_actif
WHERE zone <> 'congelateur'
  AND date_peremption_estimee IS NOT NULL
  AND date_peremption_estimee <= strftime('%Y-%m-%dT%H:%M:%SZ','now','+2 days')
ORDER BY date_peremption_estimee;


-- Liste de courses triée par magasin puis par rayon
CREATE VIEW v_liste_triee AS
SELECT l.*, COALESCE(p.nom, l.libelle_libre) AS libelle,
       r.nom AS rayon, COALESCE(r.ordre, 999) AS ordre_rayon
FROM liste_courses l
LEFT JOIN produits p ON p.id = l.produit_id
LEFT JOIN rayons   r ON r.id = p.rayon_id
WHERE l.coche = 0 AND l.deleted_at IS NULL
ORDER BY l.magasin, ordre_rayon, libelle;


PRAGMA user_version = 1;
`;
