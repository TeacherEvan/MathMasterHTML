# Surgical Audit Report: MathMasterHTML

| Audit Metadata | Specification |
| :--- | :--- |
| **Audit Date** | 2026-12-26 |
| **Audited Scope** | `src/pages/`, `src/scripts/`, `src/scripts/practice/`, `src/styles/css/`, `src/assets/problems/Assets/`, `service-worker.js`, `tests/`, `src/tools/scripts/verify/` (`343` pre / `344` post code files, `48,212` pre / `48,718` post effective LOC, `1,691` HTML LOC) |
| **Tech Stack & Runtime** | Browser-native HTML/CSS/JS, script-tag driven (`window.*` globals + DOM events), no bundler; PWA Service Worker; Playwright `1.65`; ESLint `10`; TypeScript `7` (`checkJs`); Node `24+` |
| **Pre/Post Audit SHA-256** | Pre-remediation (zero-mutation baseline `7e2e19a`): `70aae309b4a1cd66` / Post-remediation (`ffb60f0`): `9aeefe6c18cb06fee50fd59d8bc7b511fe633ff0287a75e1060b31f775b9c442` (full post-remediation hash recorded in companion SARIF `invocations[0].properties.tree_integrity_sha256`) |
| **Deterministic Health Score** | **Before: `83 / 100` (`MODERATE`)** (`D_raw = 68`, `P_test = 7.125`, `M_kill = 52.5%`, `21/40`) → **After: `98 / 100` (`LOW`)** (`D_raw = 4`, `P_test = 1.875`, `M_kill = 87.5%`, `35/40`) |
| **Vibe-Debt Risk Level** | **Before: `MODERATE`** → **After: `LOW`** |

> Companion SARIF 2.1.0 artifact: [`mathmasterhtml-surgical-audit-2026-12-26.sarif`](mathmasterhtml-surgical-audit-2026-12-26.sarif).
> Scores computed deterministically with `surgical-audit/scripts/score_audit.py`.

## 1. Executive Architecture & Vibe-Debt Triage

MathMasterHTML is a multi-page, browser-native educational game combining three tracks: the symbol-rain Algebra game (`beginner`, `warrior`, `master`), the early-learner Arithmetic missions (`arithmetic.html`), and the newly salvaged local Arithmetic Practice drills + stats dashboard (`practice.html`, `practice-stats.html`, profile v5). The baseline audit at `7e2e19a` found **0 P0 defects**, **5 P1 defects**, **8 P2 defects** (`P2-2`–`P2-9`; `P2-1` was a verified false positive and excluded from defect totals), and **4 P3 defects** (`P3-1`–`P3-4`). The highest-impact failure modes were (1) full-viewport `body.style.background` repaints with racing untracked timers in the core answer handler, (2) silent per-fact eviction because `MAX_PRACTICE_FACTS_PER_MODE` (`400`) was smaller than the `add-sub` `integers` deck (`590` unique facts), (3) a null dereference before the null guard in `SettingsDialog.mount()`, (4) uncaught `localStorage` access in `AchievementSystem` and `FirstWinCelebration`, and (5) offline precache gaps where `arithmetic.html` and `life-stats.html` were absent from `service-worker.js` `STATIC_ASSETS` / `ACTIVE_RUNTIME_PAGES`. Remediation fixed all 5 P1 findings, 7 of 8 P2 findings (`P2-2` open), and 3 of 4 P3 findings (`P3-3` open) with Node regression tests (`audit-regressions.test.js` + `practice-stats.test.js`), moving the health score from **`83 / 100` (`MODERATE`)** to **`98 / 100` (`LOW`)**.

| Severity Tier | Before | After | Deduction Weight | Primary Failure Domains |
| :--- | :--- | :--- | :--- | :--- |
| **P0 — Critical (Crash / Data Loss / Security / Leak)** | `0` | `0` | `-18 pts ea` | None found |
| **P1 — High (Frame-Budget / Race / Logic Bug)** | `5` | `0` | `-8 pts ea` | Full-viewport repaint/timer races, practice fact cap eviction, null deref, throwing storage, SW precache drift |
| **P2 — Medium (God File / Split-Brain State / Debt)** | `8` | `1` | `-3 pts ea` | Transform clobber, `innerHTML` sinks, missing `pagehide` teardowns, CSV formula escape, typecheck coverage, empty-submit penalty (`P2-1` dead-export sweep excluded as verified false positive; 1 open: `P2-2` God-file decomposition) |
| **P3 — Low (Magic Constants / DX / Portability)** | `4` | `1` | `-1 pt ea` | Ignored CSP `frame-ancestors`, unused helper warning, `aria-hidden` on brand wrapper, redirect specs (1 open: `P3-3` dev-only `npm audit` transitive advisories + remaining magic timeout literals) |

### High-Risk File Telemetry Hotspots

| File Path | Effective LOC | Risk Score | Silent Catches | Primary Vibe-Debt Signature |
| :--- | :--- | :--- | :--- | :--- |
| `service-worker.js` | `593` | `602.0` | `0` | Large single-file SW managing install/activate/fetch/push; missing new route precache (fixed) |
| `src/scripts/worm-powerups.ui.js` | `562` | `568.0` | `0` | UI God file combining positioning, drag, and rendering |
| `src/scripts/service-worker-register.js` | `456` | `567.0` | `2` | Page-lifetime registration & update flow; interval teardown fixed in prior commit |
| `src/scripts/display-manager.js` | `555` | `565.0` | `0` | Layout orchestrator owning responsive/compact classification |
| `src/scripts/symbol-rain-controller.js` | `461` | `477.0` | `0` | High-branch rain orchestration module |
| `src/scripts/arithmetic-page.js` | `456` | `470.0` | `0` | DOM controller missing `pagehide` timer cleanup (fixed) |
| `src/scripts/game-symbol-handler.core.js` | `236` | — | `0` | Inline `body.style.background` + untracked feedback timers (fixed) |
| `src/scripts/welcome-page.settings.js` | `339` | `360.0` | `0` | Null deref before guard + no `destroy()` teardown (fixed) |

## 2. The 10-Principal-Engineer Deep Audit

### Lens 1 — Systems Architect
- **[P2-1] Dead-export sweep false positives on global-object constants** — `src/scripts/worm-constants.js:52,62,75`, `src/tools/scripts/verify/checks/manifest-screenshots.js:16`
  - **Root Cause Mechanism:** `dead_export_sweep.py` flagged `CACHE_DURATION_OBSTACLES`, `CHAIN_LIGHTNING_KILL_COUNT_BASE`, and `MAX_WORMS_DEFAULT` because they are exported as ES bindings while runtime consumers read `window.WormConstants.*`. `checkImageExtensionMatchesContent` is actively called internally at `manifest-screenshots.js:191` and re-exported by `verify.checks.js:9`.
  - **Status:** Verified false positive — **retained**, no dead code deleted.
- **[P2-2] Remaining God files (>450 effective LOC)** — `service-worker.js`, `src/scripts/worm-powerups.ui.js`, `src/scripts/display-manager.js`, `src/scripts/symbol-rain-controller.js`
  - **Root Cause Mechanism:** Multiple concerns live in single script-tag modules (expected in a no-bundler runtime, still elevates cognitive load).
  - **Status:** Open (low-risk structural debt; deferred so runtime load order stays untouched).

### Lens 2 — Frame-Budget & Performance
- **[P1-1] Full-viewport `body.style.background` repaint and racing feedback timers** — `src/scripts/game-symbol-handler.core.js:91-103,136-137`
  - **Root Cause Mechanism:** Every correct answer mutated `document.body.style.background` with a radial gradient and armed untracked `setTimeout`s (`300ms` glow, `500ms` screen effect, `400ms` incorrect flash). Rapid double answers allowed the first timer to wipe the second effect and triggered a full-viewport background repaint.
  - **Surgical Fix (Applied in `ffb60f0`):** Added `FEEDBACK_TIMING` to `src/scripts/constants.part.ui.js`; replaced inline background writes with compositor-only `body.feedback-glow::after` / `body.incorrect-flash::after` overlays in `src/styles/css/game-effects.css`; tracked and cleared `feedbackTimers.{glow,screenEffect,incorrect}` before re-arming and on `pagehide`. Covered by `audit-regressions.test.js` (`P1-1`).

### Lens 3 — Mathematical, Physics & Algorithmic
- **[P1-2] Silent per-fact data loss in practice stats (`400 < 590`)** — `src/scripts/player-storage.helpers.js:10,111-120`
  - **Root Cause Mechanism:** `MAX_PRACTICE_FACTS_PER_MODE` was `400`, while `PracticeProblems.buildDeck("add-sub", "integers")` contains **`590`** unique facts (`within-10`: `100`, `within-20`: `400`, `integers`: `590`; `mul-div` union: `280`). `Object.keys(rawFacts).slice(0, 400)` silently evicted 190 facts in insertion order on profile normalization.
  - **Surgical Fix (Applied in `ffb60f0`):** Raised `MAX_PRACTICE_FACTS_PER_MODE` to `650` and sorted facts by `lastSeen` descending before slicing. Covered by `practice-stats.test.js` (seeds and verifies all 590 facts survive).

### Lens 4 — Concurrency, Async & Determinism
- **[P2-3] `ComboUI` transform clobbering and untracked pulse timer** — `src/scripts/utils-combo.ui.js:36-41`
  - **Root Cause Mechanism:** Pulsing set `transform = "scale(1.2)"` and reset to `"scale(1)"`, stripping the centering `translateX(-50%)` declared at creation time and leaving rapid updates racing on untracked timeouts.
  - **Surgical Fix (Applied in `ffb60f0`):** Preserved `translateX(-50%)` on both pulse and reset, tracked `_pulseTimer`, cleared before re-arming. Covered by `audit-regressions.test.js` (`P2-3`).
- **[P2-4] Missing `pagehide` timer cleanup on page controllers** — `src/scripts/practice/practice-page.js`, `src/scripts/arithmetic-page.js`, `src/scripts/practice/practice-stats-page.js:148`
  - **Root Cause Mechanism:** `advanceTimer` / `shakeTimer` were never cleared on `pagehide`, and `URL.revokeObjectURL(url)` ran with a `0ms` delay that can race slow downloads on mobile browsers.
  - **Surgical Fix (Applied in `ffb60f0`):** Added `pagehide` timer cleanup on both drill pages and raised `revokeObjectURL` delay to `1000ms`.

### Lens 5 — Memory & Resource Lifecycle
- **[P1-3] Null dereference before null guard + missing teardown in `SettingsDialog.mount()`** — `src/scripts/welcome-page.settings.js:244-253`
  - **Root Cause Mechanism:** `shell.querySelector(...)` executed before `if (!shell || !dialog) return null;`, throwing `TypeError` if mounted against a missing shell. Listeners had no duplicate-mount guard or `destroy()` cleanup.
  - **Surgical Fix (Applied in `ffb60f0`):** Moved null check above `shell.querySelector`, guarded with `shell.dataset.settingsMounted`, tracked listeners with `destroy()`, and wired non-persisted `pagehide` cleanup. Covered by `audit-regressions.test.js` (`P1-3`).
- **[P2-5] `index-page.effects.js` listener lacks teardown** — `src/scripts/index-page.effects.js:107-155`
  - **Surgical Fix (Applied in `ffb60f0`):** Added `destroyDynamicEffects()` removing the `reducedMotionQuery` listener and clearing `ctaResetId`, invoked on non-persisted `pagehide`.

### Lens 6 — Security & Trust-Boundary
- **[P2-6] `innerHTML` sinks and CSV formula injection** — `src/scripts/utils-combo.ui.js`, `src/scripts/utils-achievements.ui.js`, `src/scripts/ux-toast.js`, `src/scripts/first-win-celebration.js`, `src/scripts/practice/practice-stats-page.js`
  - **Root Cause Mechanism:** Notification/celebration components assembled DOM via `innerHTML` instead of DOM APIs (`docs/SECURITY.md`), and CSV export wrote raw strings without neutralizing leading formula characters (`=`, `+`, `-`, `@`, `\t`, `\r`).
  - **Surgical Fix (Applied in `ffb60f0`):** Replaced all four `innerHTML` assignments with `document.createElement` + `textContent` and added `sanitizeCsvCell()` to `practice-stats-page.js`. Covered by `audit-regressions.test.js` (`P2-6`).
- **[P3-1] Ignored `frame-ancestors 'self'` inside `<meta>` CSP** — `src/pages/practice.html:10`, `src/pages/practice-stats.html:10`
  - **Surgical Fix (Applied in `ffb60f0`):** Removed ignored meta directive to match the rest of the repo's pages (HTTP headers own `frame-ancestors`).

### Lens 7 — Reliability & Fault Tolerance
- **[P1-4] Uncaught `localStorage` errors in `AchievementSystem` and `FirstWinCelebration`** — `src/scripts/utils-achievements.js:45-64`, `src/scripts/first-win-celebration.js:7-14`
  - **Root Cause Mechanism:** Direct `localStorage.getItem` / `setItem` calls threw uncaught exceptions in restricted storage / quota-exceeded environments. `FirstWinCelebration` also left its 5000ms auto-dismiss timer uncancelled on manual dismiss and ignored `body.user-reduced-motion`.
  - **Surgical Fix (Applied in `ffb60f0`):** Wrapped storage calls in `try/catch` with `console.warn`, tracked `dismissTimerId`, cleaned up backdrop click listener, and respected `user-reduced-motion`. Covered by `audit-regressions.test.js` (`P1-4`).
- **[P1-5] Service Worker offline precache missing Arithmetic and Life Stats routes** — `service-worker.js`, `src/pages/arithmetic.html:110`
  - **Root Cause Mechanism:** `ACTIVE_RUNTIME_PAGES` and `STATIC_ASSETS` omitted `/arithmetic.html`, `/src/pages/arithmetic.html`, `arithmetic.css`, `mode-select.css`, `arithmetic-engine.js`, `arithmetic-page.js`, `/life-stats.html`, and `/src/pages/life-stats.html`. `arithmetic.html` also loaded unversioned `service-worker-register.js`.
  - **Surgical Fix (Applied in `ffb60f0`):** Added all missing routes and assets to `service-worker.js` (`118` `STATIC_ASSETS` entries at `ffb60f0`; `120` at branch HEAD after `0a25247` added `practice-progression.js` and `algebra-progression.js`) and aligned every page's `service-worker-register.js?v=` query string to `BUILD_VERSION`. Covered by `audit-regressions.test.js` (`P1-5`).

### Lens 8 — Type Systems, Schema & Contracts
- **[P2-7] New Arithmetic & Practice modules excluded from `tsconfig.typecheck.json`** — `tsconfig.typecheck.json`
  - **Surgical Fix (Applied in `ffb60f0`):** Added `src/scripts/arithmetic-engine.js`, `src/scripts/arithmetic-page.js`, and `src/scripts/practice/**/*.js` to `include`, upgraded `lib` to `ES2022` (for `Object.hasOwn`), and declared the `Window` globals in `src/types/types/global.d.ts`. `npm run typecheck` passes with `0` errors.

### Lens 9 — Platform, Viewport & Portability
- **[P2-8] Missing WAI-ARIA tab keyboard navigation & brand `aria-hidden` misuse** — `src/scripts/practice/practice-stats-page.js`, `src/pages/practice.html:35`, `src/pages/level-select.html:51`, `src/pages/arithmetic.html:30`
  - **Surgical Fix (Applied in `ffb60f0`):** Added `ArrowLeft`/`ArrowRight`/`Home`/`End` + roving `tabindex` to `#ps-tabs`, null-guarded button listeners, and moved `aria-hidden="true"` onto the decorative monogram mark `<span>` only so screen readers announce "Math Master".

### Lens 10 — Cognitive Load & AI Maintainability
- **[P2-9] Empty submit in Practice drills counted as wrong answer** — `src/scripts/practice/practice-page.js:181`
  - **Surgical Fix (Applied in `ffb60f0`):** Guarded blank/whitespace submit with a neutral prompt (`"Enter a number to check your answer."`) without penalizing streak or accuracy.
- **[P3-2] Unused `pickInt` helper triggered the sole ESLint warning** — `src/scripts/practice/practice-problems.js:40`
  - **Surgical Fix (Applied in `ffb60f0`):** Removed unused helper; `npm run lint` now reports **0 errors, 0 warnings**.
- **[P3-3] Remaining inline magic timeout literals + dev-only `npm audit` advisories** — `src/scripts/game-effects.js`, `package-lock.json`
  - **Status:** Open (low risk; production `--omit=dev` audit clean; dev dependency bumps deferred to dedicated dependency PR).
- **[P3-4] Missing redirect entrypoint tests for `/practice.html` & `/practice-stats.html`** — `tests/redirect-entrypoints.spec.js`
  - **Surgical Fix (Applied in `ffb60f0`):** Added redirect verification cases preserving query strings and hash fragments for both routes.

## 3. Existing Test Suite Comparison & Mutation Truth Table

- **Test-to-Code File Ratio:** `98 / 238` browser specs vs src+sw modules (`+ 12` Node tooling test files at `ffb60f0`; `14` at branch HEAD under `src/tools/scripts/verify/checks/`)
- **Estimated Mutation Kill Score (`M_kill`):** Before: **`52.5%`** (`21/40` mutants across 10 audited critical modules) → After: **`87.5%`** (`35/40` mutants killed)

| Implementation Module | Critical Functions / Branches | Paired Test File | Pathologies Detected | Mutants Killed (`M1–M4`) | High-Priority Missing Assertions |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `src/scripts/game-symbol-handler.core.js` | `handleCorrectAnswer`, `handleIncorrectAnswer` | `audit-regressions.test.js` (new) | Was missing rapid-fire timer assertions | `2/4 → 4/4` | — |
| `src/scripts/player-storage.helpers.js` | `normalizePracticeStats`, `migrateProfile` | `practice-stats.test.js` | Was missing 590-fact capacity test | `2/4 → 4/4` | — |
| `src/scripts/welcome-page.settings.js` | `mount`, `destroy` | `audit-regressions.test.js` (new) | Was unpaired | `1/4 → 3/4` | full DOM control binding integration |
| `src/scripts/utils-achievements.js` | `_loadProgress`, `_saveProgress` | `audit-regressions.test.js` (new) | Was unpaired for throwing storage | `1/4 → 3/4` | unlock threshold boundary tests |
| `src/scripts/first-win-celebration.js` | `hasSeenFirstWin`, `markFirstWinSeen` | `audit-regressions.test.js` (new) | Was unpaired | `1/4 → 3/4` | confetti reduced-motion DOM assertion |
| `service-worker.js` | `STATIC_ASSETS`, `BUILD_VERSION` | `audit-regressions.test.js` (new) | Was checking hardcoded version | `2/4 → 4/4` | — |
| `src/scripts/utils-combo.ui.js` | `updateDisplay` | `audit-regressions.test.js` (new) | Was unpaired | `1/4 → 3/4` | — |
| `src/scripts/practice/practice-problems.js` | `buildDeck`, `createSession`, `checkAnswer` | `practice-problems.test.js` | None | `4/4 → 4/4` | — |
| `src/scripts/arithmetic-engine.js` | `generateQuestion`, `createSession` | `tests/unit/arithmetic-engine.spec.js` | None | `4/4 → 4/4` | — |
| `src/scripts/practice/practice-stats-page.js` | `render`, `exportCsv`, `handleTabKeydown` | `tests/practice-stats.spec.js` | Export download content untested | `3/4 → 3/4` | CSV formula neutralization unit test |
| **Total (10 modules)** | — | — | — | **`21/40 → 35/40`** | `52.5% → 87.5%` |

## 4. Surgical Refactoring Blueprints

### Refactor R1: Compositor-only transient feedback overlays (`applied`)
Replaced `document.body.style.background = radial-gradient(...)` with `body.feedback-glow::after` / `body.incorrect-flash::after` using `opacity` transitions and tracked `feedbackTimers` handles keyed by `FEEDBACK_TIMING` constants. Eliminates full-viewport background repaints on every answer and makes rapid consecutive answers deterministic.

### Refactor R2: Service Worker precache & version guard (`applied`)
`service-worker.js` owns `BUILD_VERSION`; at `ffb60f0`, `audit-regressions.test.js` (`P1-5`) enforced `STATIC_ASSETS` membership for every `src/pages/*.html` page and parity for each page's `service-worker-register.js?v=` tag (not every legacy `?v=` tag across the repo). Follow-up commit `cde9472` expanded the check to also verify `src/scripts/build-version.js` `BUILD_VERSION`, `src/scripts/game.js` `GAME_MODULE_VERSION`, each page's `build-version.js?v=` tag, and `game-effects.css?v=` in `src/pages/game.html`.

## 5. Phased Execution Status

1. **Phase 1 — Containment & Safety Lock (`P0/P1` Fixes):** All `5/5` P1 defects remediated with regression tests (`ffb60f0`).
2. **Phase 2 — Security, A11y, Typecheck & Hygiene (`P2/P3`):** `7/8` P2 and `3/4` P3 remediated (`ffb60f0`; `P2-1` was a verified false positive).
3. **Phase 3 — Remaining Follow-ups (Deferred):** God-file decomposition (`worm-powerups.ui.js`, `display-manager.js`, `symbol-rain-controller.js`), remaining inline timeout literals in `game-effects.js`, and dev-only transitive dependency bumps.

**Verification Gates (`ffb60f0` baseline / branch HEAD):**
- `npm run lint` → `0` errors, `0` warnings
- `npm run typecheck` → `0` errors (now covering `arithmetic-*` and `practice/**/*.js`)
- `npm run verify` → `8/8` checks passed (`118` `STATIC_ASSETS` / `12` tooling test files at `ffb60f0`; `120` `STATIC_ASSETS` / `14` tooling test files at branch HEAD)

## 6. Addendum (Post-Review Fixes, commit `cde9472`)

This report documents the baseline remediation snapshot from `7e2e19a` to `ffb60f0` and **predates** three subsequent feature/style commits on `feat/revamp-2026-12-26`: `8c72690` (tactile theme skin), `0a25247` (progressive practice unlocks, XP/rank, adaptive difficulty, and visible algebra progression), and `5869aba` (level-select footer button bindings + `settings-storage.spec.js` v3 sync).

A second-opinion review of branch tip `5869aba` identified 12 findings (3 P1, 6 P2, 3 P3). Commit `cde9472` resolved findings 1–11 with regression tests:
- Preserved `.progress-fill` `scaleX()` transforms under `prefers-reduced-motion: reduce`.
- Restored non-zero height for `.progress-bar` on `practice.html`.
- Fixed the `ConsoleManager` progression banner off-by-one on `problemCompleted` via `playerProfileUpdated` and a microtask refresh, and moved `.console-progression-banner` CSS into `console.css`.
- Replaced `body.feedback-glow::after` / `body.incorrect-flash::after` with a dedicated `#answer-feedback-overlay` element so Cosmic Console mode no longer masks answer feedback.
- Made `scoreFactDifficulty` tier-aware (populating Band 2 on `within-10`), cleared stale `#practice-adaptive-note` banners, switched `#practice-answer` `inputmode` to `"text"` on the `integers` tier, added a non-adaptive session fallback in `practice-page.js`, and applied combo multipliers inside `calculateAnswerXp`.
- Synced `build-version.js`, `GAME_MODULE_VERSION`, `game-effects.css?v=`, and `build-version.js?v=` tags to `20261226-revamp-1` and merged legacy `mathmaster_problems_<level>` counts into level-select progression cues.
- Added `test.setTimeout(60000)` to the 10-question practice loops in `tests/practice-page.spec.js` and `tests/practice-progression.spec.js`, and scoped `Back` button locators in `tests/level-select-interactions.spec.js` to `#back-button-top`.

Finding 12 (report inaccuracies above) is reconciled in this documentation update.
