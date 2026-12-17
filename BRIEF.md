Bon choix : React Native te donne les deux plateformes avec une seule base de code, et l'écosystème couvre bien tout ce dont Doma a besoin (caméra, micro, notifications, base de données locale). Voici comment j'organiserais l'architecture de la V1.
Expo pour démarrer vite
Expo simplifie énormément le développement React Native : caméra, notifications, stockage local et compilation pour iOS et Android sont prêts à l'emploi, et tu peux tester sur ton téléphone sans configurer Xcode ou Android Studio au début. Pour un développeur seul, c'est un gros gain de temps.
Les données : local d'abord
Je stockerais le stock et la liste de courses en local sur le téléphone, avec SQLite. L'appli reste rapide, fonctionne sans connexion (pratique au supermarché quand le réseau est faible), et tes données restent chez toi. Une synchronisation avec un serveur pourra s'ajouter plus tard, au moment du mode colocs.
Le modèle de données de la V1 peut rester simple : un catalogue de produits (nom, catégorie, rayon, zone de rangement conseillée, durée de vie typique), les éléments du stock (produit, zone, niveau, date d'entrée, date de péremption estimée, nombre de portions), la liste de fond, et la liste de courses.
L'IA : un petit serveur intermédiaire
L'appli ne doit pas contenir directement ta clé d'API du modèle d'IA, sinon n'importe qui pourrait l'extraire. Il faut un petit backend qui reçoit les requêtes de l'appli et appelle le modèle. Une fonction serverless suffit largement (Supabase Edge Functions, Firebase Functions, Cloudflare Workers ou équivalent).
Pour les trois usages de la V1, un modèle qui gère la vision et l'appel d'outils fait tout le travail. Pour la photo du ticket, l'image est envoyée au modèle, qui renvoie une liste structurée en JSON (produit, quantité, zone conseillée, durée de vie, conseil de fractionnement). Pour la dictée, la reconnaissance vocale du téléphone transforme ta voix en texte, puis le texte part au modèle. Pour l'assistant conversationnel, le modèle reçoit des « outils » (ajouter au stock, retirer, marquer comme bas, ajouter à la liste, consulter le stock) et décide lesquels appeler. L'appli exécute ensuite ces actions sur la base locale : l'assistant et les écrans modifient bien les mêmes données, comme on l'avait prévu.
L'IA de fond : surtout du calcul local
Pour la V1, pas besoin d'un modèle d'IA en permanence. Les alertes de péremption et le rappel de courses peuvent être de simples règles calculées sur le téléphone, avec des notifications locales programmées hors de tes heures d'absence (par exemple le matin avant 8h et le soir après 18h). L'IA générative n'intervient que quand il faut comprendre ou rédiger quelque chose. C'est plus simple, moins cher et plus fiable.
Un ordre de développement possible
D'abord le stock et la liste de courses avec saisie manuelle, pour avoir une base utilisable rapidement. Ensuite le backend et la photo du ticket, puis la dictée et l'assistant conversationnel, et enfin les notifications et alertes. À chaque étape, tu peux déjà utiliser l'appli chez toi.
Côté backend, tu as déjà une préférence ou de l'expérience avec un service comme Supabase ou Firebase ?
DATABASE 

-- =====================================================================
-- Doma — Schéma SQLite local, V1 (boucle courses / frigo)
-- Cible : expo-sqlite. Migration n°1 (PRAGMA user_version = 1).
--
-- Conventions :
--   * id        : UUID texte généré côté appli (expo-crypto randomUUID)
--   * dates     : texte ISO 8601 (ex. '2026-12-10T18:30:00Z')
--   * booléens  : INTEGER 0/1
--   * updated_at + deleted_at (suppression douce) sur chaque table
--     => prépare la future synchro avec Supabase (mode colocs)
-- =====================================================================

PRAGMA foreign_keys = ON;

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


PRODUCT BRIEF 

Doma — Brief produit et technique
Brief de référence pour l'agent IA de développement · Version 1 · Décembre 2026
1. Vision
Doma est une application mobile « gouvernante de maison » qui aide une personne à gérer son foyer : le contenu du frigo, du congélateur et du placard, la liste de courses, le programme des repas et le planning du ménage.
Sa valeur ne vient pas de quatre modules séparés, mais de leur connexion en une seule boucle : les menus consomment le stock, ce qui manque alimente la liste de courses, les courses remplissent le stock, et l'IA surveille l'ensemble pour éviter les oublis, les achats en double et le gaspillage.
Doma combine deux formes d'IA qui agissent sur les mêmes données :
Un assistant conversationnel (texte et voix) pour les actions rapides et les questions : « j'ai fini le lait », « qu'est-ce que j'ai au congélateur ? ».
Une IA discrète en arrière-plan qui surveille et propose : alertes de péremption, proposition de congeler, rappel de courses. Elle propose, l'utilisateur valide.
2. Utilisateur cible et contexte
La première version est construite pour le foyer du développeur lui-même, qui est aussi le premier testeur.
Personne seule. Extension prévue plus tard à des colocataires.
En semaine, absent de la maison de 8h à 18h. Les soirs de semaine sont courts.
Fait tout le ménage lui-même.
Courses surtout au supermarché, parfois au marché.
Équipement : frigo avec grand compartiment congélateur, air fryer, micro-ondes, four électrique, friteuse.
Possède ses propres recettes, souhaite aussi des propositions de l'IA simples et adaptées à la localisation (produits disponibles localement, noms locaux, saisonnalité, monnaie locale).
Problème principal à résoudre en priorité : le duo courses / frigo (oublis, achats en double, produits périmés jetés).
3. Principes produit
Saisie minimale. Chaque action doit demander le moins d'effort possible : photo du ticket, dictée, coche au magasin. Jamais de formulaire long obligatoire.
Stock approximatif mais vivant. Le niveau « j'en ai / il en reste un peu / plus rien » suffit. La quantité exacte est optionnelle.
L'IA propose, l'utilisateur valide. Toute donnée produite par l'IA passe par un écran de validation ou une confirmation en un geste. L'IA ne modifie jamais les plans sans accord.
Une seule source de vérité. L'assistant conversationnel et les écrans lisent et modifient exactement les mêmes données locales.
Respect du rythme de vie. Aucune notification pendant les heures d'absence configurées. Rappels le matin avant le départ ou le soir après le retour.
Pas de culpabilisation. Si l'utilisateur saute une tâche ou une action, les choses glissent ; pas de listes rouges interminables.
Local d'abord. L'appli fonctionne hors connexion (le réseau peut être faible au supermarché). Seuls les appels IA nécessitent Internet.
4. Périmètre par version
V1 — Boucle courses / frigo (à développer maintenant)
Stock en trois zones : frigo, congélateur, placard.
Remplissage du stock par photo de ticket de caisse, par dictée, ou manuellement.
Conseils de conservation au moment du rangement (zone conseillée, fractionnement en portions avant congélation).
Liste de fond (produits de base à toujours avoir).
Liste de courses automatique, triée par magasin puis par rayon, avec cochage au magasin qui fait entrer l'article dans le stock.
Assistant conversationnel agissant sur le stock et la liste.
IA de fond minimale : alertes avant péremption avec proposition de congeler, rappel de courses.
V2 — Menus
Répertoire de recettes personnelles (saisie par dictée ou photo).
Propositions de l'IA : simples (6 à 8 ingrédients maximum, temps limité en semaine), adaptées à l'équipement, à la localisation et à la saison, avec variantes des plats habituels.
Planning souple : 3 à 4 repas cuisinés par semaine, cases libres pour restes et sorties.
Priorité aux produits qui vont périmer et aux produits congelés anciens.
Réservation des ingrédients des repas prévus ; déduction automatique du stock quand un repas est cuisiné.
Batch cooking : portions restantes congelées, « menu de secours » des plats maison prêts à réchauffer.
Rappels de décongélation (le matin avant 8h ou la veille au soir).
Liste de courses complétée par les besoins des menus.
Retour rapide après repas (aimé / trop long / bof) pour l'apprentissage.
V3 — Ménage
Tâches par pièce avec fréquence souhaitée et durée estimée ; priorité calculée selon le retard.
Micro-tâches de 5 à 15 minutes les soirs de semaine, séance plus longue le week-end.
Mode minimum pour les semaines chargées.
Liens avec le reste : nettoyer le frigo quand il est presque vide avant les courses, dégivrer le congélateur quand le stock congelé est bas, entretien des appareils (air fryer, micro-ondes, four, huile de friteuse).
Produits ménagers suivis dans le stock et ajoutés à la liste de courses.
Ajustement automatique des fréquences selon le comportement réel.
Plus tard
Mode colocs : foyer partagé, stock partagé ou personnel, liste de courses commune, partage des dépenses, rotation des tâches.
Suivi du budget.
Apprentissage fin des rythmes de consommation.
Hors périmètre de la V1 (ne pas développer maintenant)
Menus, ménage, budget, scan de codes-barres, photo de l'intérieur du frigo, synchronisation cloud du stock, multi-utilisateur.
5. Stack technique
Application : React Native avec Expo, iOS et Android, TypeScript.
Base locale : SQLite via expo-sqlite. Schéma de référence : fichier doma_schema_v1.sql.
Backend : Supabase.
Auth (connexion e-mail) : obligatoire, même pour un seul utilisateur, pour protéger les fonctions IA.
Edge Functions : intermédiaire unique vers le modèle d'IA. La clé d'API est stockée dans les secrets Supabase, jamais dans l'appli.
Postgres, Row Level Security et Realtime : réservés au futur mode colocs, non utilisés en V1 pour le stock.
Storage : optionnel, non requis en V1 (les images de ticket sont envoyées directement à la fonction, sans conservation).
IA : un modèle gérant la vision, les sorties JSON structurées et l'appel d'outils. Le choix du fournisseur et du modèle reste à arrêter ; le code doit isoler l'appel au modèle dans un module unique pour pouvoir en changer.
Voix : reconnaissance vocale du téléphone pour transformer la dictée en texte avant envoi.
Notifications : notifications locales programmées (expo-notifications).
UUID : générés côté appli (expo-crypto).
6. Architecture
[App React Native / Expo]
   ├─ Écrans (stock, liste, validation, assistant, paramètres)
   ├─ Couche données (repositories SQLite)  ← source de vérité unique
   ├─ Moteur de règles local (péremption, liste auto, notifications)
   └─ Client IA → appelle les Edge Functions avec le jeton Supabase

[Supabase]
   ├─ Auth
   └─ Edge Functions : analyser-ticket, interpreter-dictee, assistant
           └─ Appel au modèle d'IA (clé en secret)
Règles d'architecture :
Les Edge Functions ne lisent ni n'écrivent le stock. Elles reçoivent un contexte, renvoient du JSON, et l'appli applique les changements localement.
Les écrans et l'assistant passent par la même couche de repositories. Aucune écriture SQL directe depuis les composants.
Chaque modification du stock crée un enregistrement dans mouvements_stock.
L'IA de fond de la V1 est purement locale et déterministe (règles + notifications). L'IA générative n'est appelée que pour comprendre une entrée (ticket, dictée, message) ou rédiger une réponse.
Les consignes (prompts) de chaque Edge Function sont dans des fichiers séparés, versionnés.
7. Modèle de données (SQLite local)
Le schéma complet est dans doma_schema_v1.sql (migration n°1, PRAGMA user_version = 1). Résumé :
foyers : un seul foyer en V1, présent pour préparer le mode colocs.
rayons : nom et ordre de passage, pour trier la liste de courses.
produits : catalogue de ce que Doma connaît. Nom, nom normalisé (unique par foyer), catégorie, type (alimentaire / ménager), rayon, magasin préféré, zone conseillée, durées de vie par zone (frigo, congélateur, placard, après ouverture), unité par défaut, conseil de conservation.
stock_items : un lot réellement présent. Produit, zone, niveau (ok / bas / epuise), quantité et unité optionnelles, portions, dates d'entrée, d'ouverture, de congélation et de péremption estimée, source, statut (actif / consomme / jete).
mouvements_stock : historique (entree, consomme, jete, transfert, niveau).
liste_fond : produits de base, déclencheur (bas ou epuise), quantité habituelle.
liste_courses : produit ou libellé libre, quantité, magasin, raison (fond, epuise, manuel, assistant, menu), coché, ajouté au stock.
parametres : clé / valeur JSON (heures d'absence, heures de rappel…).
journal_ia : réponses brutes du modèle et corrections de l'utilisateur.
Vues : v_stock_actif, v_bientot_perimes (hors congélateur, sous 2 jours), v_liste_triee.
Conventions : UUID texte, dates ISO 8601 en texte, booléens 0/1, colonnes updated_at et deleted_at (suppression douce) sur les tables synchronisables futures.
8. Contrats des Edge Functions
Toutes les fonctions exigent un jeton d'authentification Supabase valide, appliquent une limite d'appels par utilisateur et par jour, et renvoient uniquement du JSON validé côté fonction (rejet et message d'erreur clair si le modèle renvoie un JSON invalide).
analyser-ticket
Entrée : image du ticket compressée côté appli (base64), devise et localisation de l'utilisateur, liste des noms de produits déjà connus (pour réutiliser les mêmes noms).
Sortie :
{
  "magasin": "supermarche",
  "articles": [
    {
      "libelle_ticket": "POUL FERM 1KG",
      "nom": "Poulet fermier",
      "categorie": "viande",
      "quantite": 1,
      "unite": "kg",
      "zone_conseillee": "congelateur",
      "duree_vie_frigo_j": 2,
      "duree_vie_congelateur_j": 270,
      "conseil": "Garder une portion au frigo, congeler le reste en 4 portions.",
      "portions_suggerees": 4,
      "confiance": 0.85
    }
  ],
  "lignes_ignorees": ["TOTAL", "TVA"]
}
interpreter-dictee
Entrée : texte issu de la reconnaissance vocale, contexte minimal (produits connus, extrait du stock actif).
Sortie : une liste d'actions de même format que les appels d'outils de l'assistant (voir ci-dessous), par exemple entrée de produits achetés au marché, avec quantités informelles acceptées (tas, botte, sachet).
assistant
Entrée : message de l'utilisateur, historique court de la conversation, résumé du stock actif et de la liste de courses, paramètres utiles.
Le modèle dispose des outils suivants ; la fonction renvoie la réponse texte et la liste des appels d'outils, que l'appli exécute localement après confirmation si nécessaire :
ajouter_stock(produit, zone, quantite?, unite?, portions?)
changer_niveau(produit, niveau) — ok, bas, epuise
retirer_stock(produit, raison) — consomme ou jete
transferer(produit, zone_vers) — ex. congeler un produit
ajouter_liste(produit_ou_libelle, quantite?, magasin?)
retirer_liste(produit_ou_libelle)
consulter_stock(zone?, filtre?)
conseil_conservation(produit)
Règle de confirmation : les ajouts simples et les consultations s'exécutent directement ; les suppressions, les « jeté » et les transferts multiples demandent une confirmation en un geste.
9. Règles métier de la V1
Péremption estimée. À l'entrée en stock : date_entree + durée de vie de la zone. À l'ouverture : minimum entre la date actuelle et date_ouverture + durée de vie après ouverture. À chaque changement de zone : recalcul à partir de la durée de vie de la nouvelle zone, et mouvement transfert. Au congélateur : date_congelation renseignée.
Liste automatique. Un produit de la liste de fond passe dans la liste de courses quand son niveau atteint le déclencheur (bas ou epuise), sauf s'il y est déjà. Un produit ne doit jamais apparaître en double dans la liste ouverte.
Cochage au magasin. Cocher un article crée un lot dans le stock (zone conseillée du produit, source liste) et marque ajoute_au_stock. Décocher annule ce lot s'il n'a pas été modifié depuis.
Doublons avec le ticket. Si un article du ticket correspond à un article déjà coché au magasin dans les dernières heures, proposer de fusionner au lieu de créer un second lot.
Fractionnement. Si l'IA suggère des portions, l'écran de validation propose de créer N portions au congélateur et éventuellement une au frigo.
Catalogue. Avant de créer un produit, chercher par nom normalisé. L'IA reçoit la liste des noms connus pour les réutiliser.
Mesure du gaspillage. Tout retrait avec raison jete est enregistré ; un écran simple affiche les produits jetés sur les 30 derniers jours.
10. IA de fond et notifications (V1)
Calculs locaux, exécutés à l'ouverture de l'appli et via des notifications planifiées :
Alerte péremption : produits de v_bientot_perimes, regroupés en une seule notification, avec action « congeler » quand le produit a une durée de vie au congélateur.
Rappel de courses : quand la liste ouverte contient des produits de fond épuisés ou dépasse un seuil configurable, notification en fin de journée (vers 17h30-18h, juste avant ou au moment du retour), pour un passage au magasin sur le trajet.
Vérification douce : de temps en temps, demander si un produit frais ancien est toujours là (« il te reste du fromage ? »), au maximum une fois par jour.
Plages interdites : aucune notification pendant la plage d'absence (par défaut 8h-18h en semaine), sauf le rappel de courses explicitement autorisé à 17h30. Plage par défaut et horaires modifiables dans les paramètres.
11. Écrans de la V1
Accueil : à consommer bientôt, alertes, résumé de la liste de courses, bouton d'ajout rapide (photo ticket / dictée / manuel).
Stock : onglets frigo, congélateur, placard ; niveau modifiable d'un geste ; date de congélation visible au congélateur.
Validation IA : liste des articles reconnus, éditables, avec zone et conseil de conservation ; bouton de validation globale.
Liste de courses : groupée par magasin puis rayon, cochage rapide, ajout libre.
Liste de fond : gestion des produits de base.
Assistant : conversation texte et voix, actions affichées et confirmables.
Paramètres : heures d'absence, heures de rappel, rayons, devise et localisation.
12. Ordre de développement
Initialisation Expo + TypeScript, migrations SQLite, repositories, données de test.
Stock et liste de courses en saisie manuelle (premier usage réel possible).
Liste de fond, liste automatique, cochage au magasin vers le stock.
Supabase Auth et Edge Function analyser-ticket + écran de validation.
Dictée (interpreter-dictee) et assistant conversationnel (assistant).
Moteur de règles local, notifications et plages horaires.
Écran gaspillage et journal_ia.
Chaque étape doit laisser l'appli dans un état utilisable.
13. Consignes pour l'agent de développement
TypeScript strict. Pas de logique métier dans les composants d'écran.
Toute écriture en base passe par les repositories et crée le mouvement de stock correspondant, dans une transaction.
Jamais de clé d'API ou de secret dans le code de l'appli.
Toute sortie IA est validée par un schéma (par exemple Zod) avant usage, côté fonction et côté appli.
Toutes les migrations sont incrémentales et basées sur PRAGMA user_version ; ne jamais modifier une migration déjà livrée.
Interface en français. Textes destinés à l'utilisateur centralisés pour faciliter une traduction future.
Écrire des tests pour les règles métier (péremption, liste automatique, cochage, transferts).
Ne pas développer les fonctionnalités hors périmètre V1 ; préparer seulement leurs points d'extension (foyer, UUID, updated_at / deleted_at).
En cas d'ambiguïté sur une règle produit, choisir l'option la plus simple pour l'utilisateur et la signaler dans le compte rendu.
14. Critères d'acceptation de la V1
Un ticket de supermarché photographié remplit le stock en moins d'une minute, validation comprise.
Une dictée du type « j'ai acheté des tomates, des oignons et du poisson » crée les bons lots.
Un produit de fond épuisé apparaît automatiquement dans la liste de courses, sans doublon.
Cocher un article au magasin le fait entrer dans le stock dans la bonne zone.
Un produit qui périme dans les 2 jours déclenche une alerte avec proposition de congeler, hors plage d'absence.
L'assistant répond correctement à « qu'est-ce que j'ai au congélateur ? » et exécute « plus de lait ».
L'appli fonctionne hors connexion pour tout sauf les appels IA.
Critère d'usage, après deux semaines : moins d'oublis au magasin, moins d'achats en double, moins de produits jetés.

