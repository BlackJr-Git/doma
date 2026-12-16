# Doma

Application mobile « gouvernante de maison » — V1 : la boucle courses / frigo.
Projet initialisé depuis le *Brief produit et technique Doma (v1, décembre 2026)*.

## Stack

- React Native + Expo (SDK 58), TypeScript strict
- Base locale SQLite via `expo-sqlite` (web : wa-sqlite)
- UUID générés côté appli (`expo-crypto`)
- Moteur IA : petit serveur Node local (`server/`), compatible DeepSeek (API OpenAI-compatible), pensé pour être porté plus tard en Edge Functions Supabase
- Dictée vocale : `expo-speech-recognition` (Web Speech API sur le web, reconnaissance native iOS/Android dans un development build)
- Tests : Vitest + `node:sqlite` (vraie base SQLite en mémoire)

## Lancer

```bash
npm install

# 1) Moteur IA local (clé dans server/.env, voir server/.env.example)
cp server/.env.example server/.env   # puis renseigner DEEPSEEK_API_KEY
npm run ai            # http://localhost:8787

# 2) Application
npm start             # Expo (QR code Expo Go)
npm run web           # aperçu navigateur (expo-sqlite web + wasm)

npm test              # tests : migration, péremption, boucle stock/liste, actions IA, ticket, interactions, schémas IA
npm run typecheck     # tsc --noEmit (app)
npm run typecheck:server
```

Variables : `EXPO_PUBLIC_AI_URL` (défaut `http://localhost:8787`) côté app ; sur un téléphone physique, mettre l'IP LAN du Mac. La clé du modèle reste dans `server/.env`, jamais dans l'app.

Dictée vocale : elle fonctionne dans le navigateur (Chrome/Edge/Safari) et sur un development build natif (`npx expo run:ios` / `npx expo run:android`, ou un build EAS). Dans Expo Go, le module natif n'existe pas : le micro est désactivé proprement et la saisie texte reste disponible.

## Structure

```
App.tsx                  # navigation 4 onglets, état, application des actions IA
src/
  db/
    driver.ts            # contrat Db (partagé expo-sqlite / tests)
    migrate.ts           # runner PRAGMA user_version
    migrations/001_init.sql|ts  # schéma V1 (9 tables, 3 vues)
    repositories/        # foyer, produits, stock, courses, journal (aucune requête SQL hors d'ici)
    rules/peremption.ts  # règle « péremption estimée » (pure)
    client.ts            # ouverture expo-sqlite + migrations (foyer vide au premier lancement)
  features/ai/client.ts  # client HTTP du moteur IA (ticket, dictée, assistant)
  features/ai/actions.ts # exécution locale des actions IA sur les repositories (+ liste auto)
  features/ticket/ticket.ts # validation d'un ticket : produits, lots, mouvements, liste
  features/voice/useDictee.ts  # dictée vocale (expo-speech-recognition, chargé paresseusement)
  screens/               # Accueil, Stock, Courses, Assistant, TicketTexte, ValidationTicket, Gaspillage
  ui/                    # thème (tokens maquettes), composants, format
server/
  index.ts               # routes /api/analyser-ticket, /api/interpreter-dictee, /api/assistant, /api/sante
  deepseek.ts            # appel au modèle en JSON + validation zod + 1 retry
  schemas.ts             # contrats zod (ticket, actions, assistant, dictée)
  prompts.ts             # consignes versionnées par fonction
  actions.ts             # règle de confirmation (suppressions/jetés/transferts)
design/mockups/          # maquettes HTML de référence
tests/                   # vitest
```

## Règles déjà implémentées (V1)

- Migration incrémentale `PRAGMA user_version` (idempotente) — migration 3 : remet à zéro le contenu du foyer des anciennes installations (produits, stock, mouvements, listes, paramètres, journal) ; foyer et rayons conservés
- Démarrage sur un foyer vide : seules les tables de référence (foyer + 6 rayons) sont créées, aucune donnée fictive
- Péremption estimée : date d'entrée + durée de la zone, puis minimum avec ouverture + durée après ouverture
- Transfert de zone : péremption recalculée, `date_congelation` renseignée, mouvement `transfert`
- Tout changement de stock écrit dans `mouvements_stock` (entrée, niveau, transfert, consommé, jeté)
- Liste automatique : produit de fond au niveau « bas » (ou « épuisé » selon le déclencheur) → liste de courses, sans doublon — relancée après chaque écriture de l'app
- Liste de fond : ajout d'un indispensable, bascule du déclencheur (bas / épuisé), retrait
- Cochage au magasin : crée le lot dans la zone conseillée (source `liste`) ; pour un article libre, l'app demande la zone et crée le produit. Décocher (12 dernières heures) annule le lot s'il n'a pas été modifié depuis
- Ticket : l'utilisateur colle le texte réel de son ticket (OCR photo pas encore branché) → moteur IA → écran de validation → un lot `ticket` + mouvement par ligne, article de liste soldé. Si un article a été coché au magasin dans les 6 dernières heures, la fusion dans ce lot est proposée
- Gaspillage : tout retrait « jeté » alimente l'écran des produits jetés sur 30 jours (accessible depuis l'Accueil)
- `journal_ia` : chaque réponse IA (ticket, dictée, assistant) est journalisée avec sa saisie ; les corrections de la validation ticket (articles retirés, zones changées, fusions) sont enregistrées à côté
- **Moteur IA** : ticket → articles structurés ; dictée → actions ; assistant conversationnel → réponse + actions.
  Les actions sont exécutées **localement** par l'app (`features/ai/actions.ts`, jamais de SQL côté IA) : `ajouter_stock`, `changer_niveau`, `retirer_stock`, `transferer`, `ajouter_liste`, `retirer_liste` (+ `consulter_stock` et `conseil_conservation` en lecture). Suppressions, jetés et transferts passent par une confirmation dans l'Assistant.

## Reste à faire

- [ ] Lecture photo/OCR réelle du ticket (l'écran « Photo du ticket » accepte pour l'instant le texte collé)
- [ ] Auth + Supabase (migration des 3 routes du serveur en Edge Functions)
- [ ] Notifications locales (péremption, rappel courses, plage d'absence) + écran Paramètres
- [ ] V2 menus, V3 ménage

## Limites connues

- Le lien article de liste ↔ lot créé au cochage passe par `parametres` (clé `liste_lot:<id>`), le schéma n'ayant pas de colonne dédiée.
- DeepSeek `deepseek-chat` est texte seul : l'analyse de ticket part du texte OCR ; brancher un modèle vision est prévu dans `server/deepseek.ts` (module unique).
