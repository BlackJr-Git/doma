export const migration006 = `
CREATE TABLE etat_app (id INTEGER PRIMARY KEY CHECK (id = 1), foyer_actif_id TEXT NOT NULL REFERENCES foyers(id));
ALTER TABLE foyers ADD COLUMN origine_sauvegarde TEXT;
ALTER TABLE mouvements_stock ADD COLUMN annule_le TEXT;
CREATE TABLE annulations (id TEXT PRIMARY KEY, foyer_id TEXT NOT NULL REFERENCES foyers(id), donnees TEXT NOT NULL, expire_le TEXT NOT NULL, annule_le TEXT);
CREATE TABLE brouillons_ticket (foyer_id TEXT PRIMARY KEY REFERENCES foyers(id), donnees TEXT NOT NULL, updated_at TEXT NOT NULL);
PRAGMA user_version = 6;
`;
