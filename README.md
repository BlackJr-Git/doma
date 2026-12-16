# Doma

Application mobile « gouvernante de maison » — V1 : la boucle courses / frigo.
Projet initialisé depuis le *Brief produit et technique Doma (v1, décembre 2026)*.

## Stack

- React Native + Expo (SDK 58), TypeScript strict
- Base locale SQLite via `expo-sqlite` (web : wa-sqlite)
- UUID générés côté appli (`expo-crypto`)
- Tests des règles métier avec Vitest + `node:sqlite` (vraie base SQLite en mémoire)

## Lancer

```bash
npm install
npm start          # Expo (QR code Expo Go)
npm run web        # aperçu navigateur (expo-sqlite web + wasm)
npm test           # 15 tests : migration, péremption, boucle stock/liste
npm run typecheck  # tsc --noEmit
```

## Structure

```
src/
  db/
    driver.ts            # contrat Db (partagé expo-sqlite / tests)
    migrate.ts           # runner PRAGMA user_version
    migrations/
      001_init.sql       # schéma V1 (9 tables, 3 vues) — source de vérité
      001_init.ts        # le même SQL, embarqué pour l'appli
    repositories/
      foyer.ts           # foyer + rayons (seed)
      produits.ts        # catalogue (nom normalisé unique, upsert)
      stock.ts           # lots, niveaux, transferts, retraits, mouvements
      courses.ts         # liste, cochage → stock, liste de fond automatique
    rules/
      peremption.ts      # règle « péremption estimée » (pure)
    seed.ts              # jeu de démo (premier lancement)
    client.ts            # ouverture exo-sqlite + migrations + seed
  lib/uuid.ts
App.tsx                  # 3 onglets : Aujourd'hui, Stock, Liste
tests/                   # vitest + adaptateur node:sqlite
```

## Règles déjà implémentées (V1)

- Migration incrémentale `PRAGMA user_version` (idempotente)
- Péremption estimée : date d'entrée + durée de la zone, puis minimum avec ouverture + durée après ouverture
- Transfert de zone : péremption recalculée, `date_congelation` renseignée, mouvement `transfert`
- Tout changement de stock écrit dans `mouvements_stock` (entrée, niveau, transfert, consommé, jeté)
- Liste automatique : produit de fond au niveau « bas » (ou « épuisé » selon le déclencheur) → liste de courses, sans doublon
- Cochage au magasin : crée le lot dans la zone conseillée (source `liste`) ; décochage : l'annule s'il n'a pas été modifié
- Vues `v_stock_actif`, `v_bientot_perimes`, `v_liste_triee` utilisées par les écrans

## Reste à faire (étapes du brief)

- [ ] Écran de validation IA (ticket / dictée) + contrats Edge Functions
- [ ] `analyser-ticket` / `interpreter-dictee` / `assistant` (Supabase + modèle)
- [ ] Notifications locales (péremption, rappel courses, plage d'absence)
- [ ] Écran gaspillage + `journal_ia`
- [ ] Liste de fond : écran de gestion
- [ ] V2 menus, V3 ménage

## Limites connues de l'initialisation

- Le lien article de liste ↔ lot créé au cochage passe par `parametres` (clé `liste_lot:<id>`), le schéma n'ayant pas de colonne dédiée.
- Les écrans sont volontairement minimaux : ils démontrent la boucle complète sur données réelles.
