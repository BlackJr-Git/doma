This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Project verification and data safety

- This repository uses npm and package-lock.json. Run `npm test`, `npm run typecheck`, `npm run typecheck:server`, and `npx eslint App.tsx src tests server`; the server typecheck also covers test types. Vitest uses `node:sqlite` with isolated in-memory databases.
- `npx expo export --platform web` checks Metro routing and bundling, not native runtime behavior. The web dev server config supplies the cross-origin isolation headers required by SQLite WASM.
- Camera OCR (`rn-mlkit-ocr`, bundled Latin model), keyboard controller, speech recognition, and notifications require a new development build. Never claim these were tested on iOS/Android based on web or unit tests alone.
- Do not edit migrations 001–006; subsequent schema changes are additive. Migration startup blocks populated databases at SQLite versions 1/2 before their historical purge scripts; device backup and a targeted non-destructive recovery must precede upgrading those installations.
- Repository writes use `atomique`/`commande` from `src/db/transaction.ts`. Compound commands must pass their transaction handle to nested repositories rather than reopening a transaction on the base handle. Reads for a complete UI snapshot also wait on this queue.
- The foyer is device-local and is not synchronized by signing in. Supabase sessions only authorize AI requests. Confirmations stay in memory across routes, are cleared on account or local foyer change, and are never replayed after restart.
- Restores create a separate foyer and remap all references. `etat_app` stores the active foyer; use `getDatabasePourFoyer` for UI writes and invalidate in-flight work when switching. Never replace an existing foyer to restore a backup.
- JSON backups are versioned, size-limited and validated in `src/db/repositories/sauvegardes.ts`; tokens, raw AI logs and executable pending actions are excluded. Technical SQLite recovery copies contain the whole database and are not JSON restore files.
- Expo SDK 58 `File.write` is asynchronous: always await it, especially before allowing a migration after its safety copy. File sharing/import and local notifications still require physical-device verification.
- Recipe contracts in `server/recettes.ts` are shared by the app and local server; their Edge mirror in `supabase/functions/_shared/recettes.ts` must differ only in the Zod import. A test enforces this. Photo OCR is shared through `src/features/ocr/lecture.ts`; images are never sent to the recipe endpoint.
- Backup JSON v2/schema 7 includes recipes, their drafts and cuisine preferences; the reader still accepts v1/schema 6 and normalizes it to the current model. Restore remaps draft product/recipe references and never executes drafts.
- SQLite WASM OPFS permits only one open access handle per file/origin. For independent browser tests, use another local port/origin instead of deleting storage or interrupting an existing tab.
- Migration 008 adds evening plans, frozen recipe snapshots, per-lot reservations and shopping origins. JSON v3/schema 8 includes them and the selected shopping period; v1/schema 6 and v2/schema 7 remain readable. Restore remaps references and clears applied command identifiers.
- Menu reservations never consume physical stock. `chargerPlanning` reconciles reservations and menu shopping contributions inside the shared transaction before Courses is read. Do not call `autoCompleterListe` from menu reconciliation or aggregate menu needs with `ajouterArticle`.
- Menu shopping uses an explicitly confirmed period in `menus:fenetre:v1`. Non-menu origins remain independent, explicit quantity edits are authoritative, and manually removed menu needs remain excluded until explicit reintegration. Ticket matching receives quantity/unit evidence; reconciling an already checked purchase must not check another order.
