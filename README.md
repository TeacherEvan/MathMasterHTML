# MathMasterHTML

MathMasterHTML is a browser-native algebra training game built around active runtime pages in `src/pages/`. The gameplay runtime is script-tag driven, served over HTTP, and organized around the shared panel and symbol-rain contracts documented in the plan files.

## Quick Start

```bash
npm install
npm start
```

Open `http://localhost:8000/game.html?level=beginner` after the server starts.

## Core Pages

- `src/pages/index.html`: main landing page with the Arithmetic / Algebra mode selector and support links
- `src/pages/arithmetic.html`: early-learner arithmetic mode (addition, subtraction, multiplication; 4 stages each, 8-question sessions)
- `src/pages/level-select.html`: algebra level selection page
- `src/pages/game.html`: active algebra gameplay page
- `src/pages/practice.html`: local arithmetic drills (`+ / −` and `× / ÷`) with per-question feedback and session recap
- `src/pages/practice-stats.html`: local-only practice dashboard (per-operation totals, per-fact mastery, session history, JSON/CSV export)

## Arithmetic Mode

`src/pages/arithmetic.html` is a no-timer, choice-based track for young learners:

- Three operations (`addition`, `subtraction`, `multiplication`), four stages each, scaling from
  small numbers (up to 5) to two-digit work.
- Eight questions per session; pass a stage with 6 of 8 first-try answers to unlock the next.
- Progress is stored locally under `mathmaster_arithmetic_progress_v1`.
- Question generation lives in `src/scripts/arithmetic-engine.js` (pure logic, unit-tested);
  the DOM controller is `src/scripts/arithmetic-page.js`.
- Deep link: `/src/pages/arithmetic.html?operation=addition&stage=1`.

Support links (shared hub, Ko-fi, Wise, Paystack via hub) live on the landing page and in
`.github/FUNDING.yml`.

## Local Progress

No account or sign-up exists. Progress lives in `localStorage` under `mathmaster_player_profile_v1`; the v5 profile adds a `practice` section with per-operation stats, per-fact mastery (`7+8`, `56÷8`), and capped session history. The level-select **Reset** action clears it along with the rest of the local profile, and the practice dashboard has its own scoped "Clear practice stats" action.

## Runtime Notes

- `src/styles/css/star-wars.theme.*.css` owns the visual skin (Star Wars palette, holo chrome, tactile controls, starfield void): `tokens` → `surfaces` → `controls` → `motion` → `signature`, loaded last on every runtime page so they win the cascade. No DOM, state, or event contract changes live in those files. New pages must load the same stack, ending with `signature`, to inherit the skin and the shared tactile/focus contracts.
- `src/scripts/display-manager.js` owns panel sizing and compact/mobile classification.
- Compact mobile console clearance is exposed through `body.console-compact-clearance`. Panel A/B/C geometry is open to enhancement; when it changes, re-verify that the floating console still clears every panel with `tests/console-interactions.spec.js`, `tests/game-portrait-device-contract.spec.js`, and `tests/hud-mobile-viewport.spec.js` at 390px coarse-pointer and in landscape.
- Console and symbol-choice touch latency is handled with CSS `touch-action` plus primary-pointer activation, while programmatic `click()` paths remain valid for tests and assistive tooling.
- Symbol rain mobile targeting resolves against live `#symbol-rain-container` bounds and touch coordinates instead of stale panel-only geometry.
- Problem content lives under `src/assets/problems/Assets/` as runtime JSON.
- `service-worker.js` handles offline and update behavior.
- Use an HTTP server; `file://` is not supported for runtime assets.

## Scripts

- `npm run verify`: repo health and policy checks
- `npm run typecheck`: TypeScript checks for the configured script subset
- `npm test`: full Playwright run
- `npm run test:competition:smoke`: fast competition smoke lane
- `npm run test:perf:gate`: performance smoke gate
- `npm run test:manual`: manual launch reminder for the beginner game page

## Key Docs

- `docs/plans/Plan Genesis.md`: runtime architecture and engineering source of truth
- `docs/plans/Plan Beta.md`: roadmap and execution priorities
- `docs/plans/Plan Alpha.md`: product, UX, and design rules
- `docs/plans/JOBCARD.md`: rolling work log
- `docs/project-plan.md`: consolidated project plan and doc index
- `docs/index.md`: documentation index and cross-reference map
- `docs/SECURITY.md`: canonical output-escaping rule (`window.DomSanitizer.escapeHTML`)

## Validation

- `npm run verify`
- `npm run typecheck`
- `npx playwright test tests/console-interactions.spec.js tests/game-portrait-device-contract.spec.js tests/symbol-rain.mobile.spec.js --reporter=list`