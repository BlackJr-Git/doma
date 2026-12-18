# Doma

Application mobile « gouvernante de maison » — V1 : la boucle courses / frigo.
Projet initialisé depuis le *Brief produit et technique Doma (v1, décembre 2026)*.

## Stack

- React Native + Expo (SDK 58), TypeScript strict
- Base locale SQLite via `expo-sqlite` (web : wa-sqlite)
- UUID générés côté appli (`expo-crypto`)
- Moteur IA : Edge Functions Supabase (`supabase/functions/`) authentifiées par la session utilisateur, ou en dev le serveur local `server/` (mêmes prompts/schémas). La clé DeepSeek vit dans les secrets Supabase, jamais dans l'app
- Auth : Supabase Auth e-mail + mot de passe (écran de connexion / inscription), session persistée on-device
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

Variables : `EXPO_PUBLIC_SUPABASE_URL` + `EXPO_PUBLIC_SUPABASE_KEY` (clé publishable/anon, dans `.env` local et dans les variables EAS « production ») pour l'auth et les Edge Functions. `EXPO_PUBLIC_AI_URL` (défaut `http://localhost:8787`) ne sert que si Supabase n'est pas configuré (serveur local `npm run ai`). La clé du modèle reste dans les secrets Supabase (ou `server/.env` pour le local), jamais dans l'app.

### Supabase (projet `tvpjnxkyhkulcdvbkulp`, Edge Functions + quotas)

```bash
# Déployer les fonctions (token dans SUPABASE_ACCESS_TOKEN)
npx supabase functions deploy sante analyser-ticket interpreter-dictee assistant analyser-recette proposer-recettes astuce --project-ref tvpjnxkyhkulcdvbkulp --use-api
# Secrets du projet (DEEPSEEK_API_KEY, DEEPSEEK_MODEL, DEEPSEEK_BASE_URL)
npx supabase secrets set --env-file server/.env --project-ref tvpjnxkyhkulcdvbkulp
```

- Navigation : 5 onglets (Accueil, Stock, Courses, Repas, Assistant) ; l’onglet **Repas** regroupe Semaine (menus), Plats (recettes, idées IA) et Ménage derrière le sélecteur du haut.
- `analyser-ticket`, `interpreter-dictee`, `assistant`, `sante` : JWT obligatoire (passerelle Supabase), code partagé dans `supabase/functions/_shared/` (prompts, schémas zod, client DeepSeek, règle de confirmation).
- Quota par utilisateur et par jour : table `ia_quotas` + fonction SQL `consommer_quota` (défaut 40 appels/jour, réponse 429 au-delà ; réglable via le secret `IA_QUOTA_JOUR`).
- Auth : e-mail + mot de passe ; confirmation d'e-mail désactivée sur le projet pour l'instant (`mailer_autoconfirm = true`).

Dictée vocale : elle fonctionne dans le navigateur (Chrome/Edge/Safari) et sur un development build natif (`npx expo run:ios` / `npx expo run:android`, ou un build EAS). Dans Expo Go, le module natif n'existe pas : le micro est désactivé proprement et la saisie texte reste disponible.

## Structure

```
App.tsx                  # navigation 4 onglets, état, application des actions IA
src/
  db/
    rules/menage.ts      # règles pures du ménage (priorité, séances, mode minimum, fréquence)
    rules/priorites.ts   # lots urgents, suggestions de recettes, plats de secours
    driver.ts            # contrat Db (partagé expo-sqlite / tests)
    migrate.ts           # runner PRAGMA user_version
    migrations/001_init…010_menage.ts  # schéma V1 puis V2 (recettes, menus, retours, plats de secours) et V3 (ménage)
    repositories/        # foyer, produits, stock, courses, journal (aucune requête SQL hors d'ici)
    rules/peremption.ts  # règle « péremption estimée » (pure)
    client.ts            # ouverture expo-sqlite + migrations (foyer vide au premier lancement)
  features/ai/client.ts  # client IA : Edge Functions Supabase (jeton de session) ou serveur local
  features/ai/actions.ts # exécution locale des actions IA sur les repositories (+ liste auto)
  features/auth/supabase.ts # client Supabase + session persistée (AsyncStorage)
  features/ticket/ticket.ts # validation d'un ticket : produits, lots, mouvements, liste
  features/voice/useDictee.ts  # dictée vocale (expo-speech-recognition, chargé paresseusement)
  screens/               # Connexion, Accueil, Stock, Courses, Menus, Ménage, Assistant, TicketTexte, ValidationTicket, Gaspillage
  ui/                    # thème (tokens maquettes), composants, format
supabase/
  config.toml, migrations/ (ia_quotas + consommer_quota)
  functions/             # analyser-ticket, interpreter-dictee, assistant, sante + _shared/
server/                  # serveur IA local de secours (mêmes prompts/schémas)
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

## V2 — finitions des menus

- **Repas cuisiné** : dans la Semaine, un repas prévu (jusqu’au soir même) peut être marqué « cuisiné » — les lots réservés sont décrémentés (quantité connue) ou passent à « bas » (quantité incertaine), mouvements `consomme`/`niveau` tracés, réservations libérées et courses des menus recalculées.
- **Retour rapide** (aimé / trop long / bof) après le repas, stocké dans `retours_repas` et utilisé pour classer les suggestions.
- **Batch cooking / menu de secours** : les portions restantes congelées créent un plat dans `plats_secours` ; l’écran Semaine liste le menu de secours et sert les portions une à une.
- **Priorités** : section « À cuisiner en priorité » classant les recettes du répertoire selon les lots à périmer, les congelés de plus de 60 jours et les retours passés.
- **Rappel de décongélation** : un repas du lendemain contenant un ingrédient encore congelé déclenche un rappel la veille au soir (19 h, hors absence) ou le matin même avant 8 h (destination /menus).

## V3 — ménage

- Table `taches_menage` (nom, pièce, fréquence 1–180 j, durée 1–240 min, essentielle, report, produit ménager associé, révision) et `menage_historique`.
- Règles pures (`src/db/rules/menage.ts`) : priorité selon le retard, séance du soir = micro-tâches ≤ 15 min (2 max), séance week-end ≤ 60 min, **mode minimum** (essentielles seulement, 10 min en semaine / 25 min le week-end).
- **Liens avec le stock** : frigo presque vide (≤ 1 lot) → nettoyage du frigo renforcé ; congélateur bas (≤ 2 lots) → dégivrage renforcé ; entretien des appareils (air fryer, micro-ondes, four, huile de friteuse) dans les tâches courantes.
- **Produits ménagers** (`produits.type = 'menager'`) suivis via le stock ; les manquants (niveau bas/épuisé) s’ajoutent à la liste de courses en un geste (`ajouterMenagersAListe`).
- **Fréquences auto-ajustées** : après 4 réalisations (3 intervalles), la médiane des intervalles remplace la fréquence si elle diffère (bornée 1–90 j).
- Écran **Ménage** (nouvel onglet) : séance proposée, tâches courantes à ajouter, liste complète classée par priorité, ajout/édition, report à demain, retrait, produits ménagers, dernières réalisations.

## Idées de plats par l’IA

- Écran **Idées de plats** (depuis *Mes recettes* ou *Semaine*) : l’IA propose 3 plats simples (≤ 8 ingrédients, 30 min max, portions et équipement respectés, allergies/exclusions strictes, produits à périmer et congelés anciens en priorité, inspiration des plats habituels et des retours).
- Le contexte envoyé : localisation, devise, équipements, allergies, exclusions, régime, portions, temps de semaine, plats habituels, retours récents, lots urgents, stock disponible, produits connus (id + nom pour réassocier les ingrédients).
- Chaque proposition est relue avant ajout : « Ajouter à mes recettes » crée la recette (source `ia`, ingrédients réassociés aux produits du foyer quand le nom correspond) puis ouvre sa fiche.
- Fonction IA `proposer-recettes` : route locale `/api/proposer-recettes` + Edge Function `supabase/functions/proposer-recettes` (quota 1 appel comme les autres fonctions IA).

## Astuces IA

- L’astuce affichée dans l’onglet **Stock** (« Astuce Doma ») est rédigée par l’IA à partir d’un contexte compact : mois/année, répartition du stock par zone, produits urgents (péremption ≤ 3 jours), produits bas ou épuisés, nombre de repas planifiés et les 5 dernières astuces (pour ne pas se répéter).
- Période : **24 h**. La dernière astuce est stockée dans la table locale `astuces` (migration 011, 20 max par foyer) et réaffichée hors ligne ; une nouvelle est demandée en arrière-plan quand la période est écoulée, ou immédiatement via le bouton « Demander une nouvelle astuce ».
- Fonction IA `astuce` : route locale `/api/astuce` + Edge Function `supabase/functions/astuce` (quota 1 appel comme les autres fonctions IA) ; schémas et prompt dans `server/astuces.ts` et `supabase/functions/_shared/astuces.ts`.

## Notifications du ménage

- `calculerRappelsMenage` (dans `rules/rappels.ts`) programme la séance proposée : soirs de semaine à 19 h (après le retour), week-end à 10 h, décalée si la plage d’absence couvre l’horaire ; rien si la séance est vide ou le mode minimum ne retient aucune tâche. Destination : onglet `/menage`.
- Les rappels sont fusionnés avec ceux du stock et des menus dans `App.tsx` et réconciliés via `reconcilierNotifications`.

## Reste à faire

- [ ] Déployer les Edge Functions `proposer-recettes` et `astuce` sur le projet Supabase (commande ci-dessus) — en attendant, Idées de plats et Astuce Doma passent par le serveur local `npm run ai` en développement
- [ ] Build/TestFlight à regenerer pour le store quand demandé

## Limites connues

- Le lien article de liste ↔ lot créé au cochage passe par `parametres` (clé `liste_lot:<id>`), le schéma n'ayant pas de colonne dédiée.
- DeepSeek `deepseek-chat` est texte seul : l'analyse de ticket part du texte OCR ; brancher un modèle vision est prévu dans `server/deepseek.ts` (module unique).
