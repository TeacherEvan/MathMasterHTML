// Regression tests for 2026-12-26 surgical audit fixes (node:test + vm harness).
import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import vm from "node:vm";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, "../../../../..");

function createClassList() {
  const set = new Set();
  return {
    add: (...names) => names.forEach((n) => set.add(n)),
    remove: (...names) => names.forEach((n) => set.delete(n)),
    contains: (name) => set.has(name),
    toggle: (name, force) => {
      if (force === undefined) {
        if (set.has(name)) {
          set.delete(name);
          return false;
        }
        set.add(name);
        return true;
      }
      if (force) set.add(name);
      else set.delete(name);
      return Boolean(force);
    },
  };
}

function createFakeTimers() {
  let nextId = 1;
  const active = new Map();
  let clearedCount = 0;

  return {
    setTimeout: (fn, ms) => {
      const id = nextId++;
      active.set(id, { fn, ms });
      return id;
    },
    clearTimeout: (id) => {
      if (active.has(id)) {
        clearedCount += 1;
        active.delete(id);
      }
    },
    runAll: () => {
      const entries = [...active.entries()];
      active.clear();
      entries.forEach(([, item]) => item.fn());
    },
    activeCount: () => active.size,
    clearedCount: () => clearedCount,
  };
}

test("P1-1: rapid double correct answers use compositor class and clear previous timer", () => {
  const timers = createFakeTimers();
  const bodyClassList = createClassList();
  const styleProps = new Map();
  const bodyStyle = {
    background: "",
    setProperty: (k, v) => styleProps.set(k, v),
    removeProperty: (k) => styleProps.delete(k),
  };

  const doc = {
    body: { classList: bodyClassList, style: bodyStyle },
    dispatchEvent: () => {},
  };
  const win = {
    GameInit: { solutionContainer: { querySelectorAll: () => [] } },
    GameProblemManager: {
      currentProblem: { steps: ["x = 1"] },
      currentSolutionStepIndex: 0,
      getCachedStepSymbols: () => [],
      invalidateStepCache: () => {},
      checkProblemCompletion: () => {},
    },
    GameConstants: { FEEDBACK_TIMING: { GLOW_MS: 300, SCREEN_EFFECT_MS: 500, INCORRECT_FLASH_MS: 400 } },
    ComboSystem: { hit: () => ({ multiplier: 1.5, level: "great", screenEffect: "great-pulse" }), break: () => {} },
    addEventListener: () => {},
  };

  const ctx = vm.createContext({
    console,
    Math,
    Event: class Event { constructor(t) { this.type = t; } },
    CustomEvent: class CustomEvent { constructor(t, o) { this.type = t; this.detail = o?.detail; } },
    document: doc,
    window: win,
    normalizeSymbol: (s) => s,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  });

  const file = resolve(REPO_ROOT, "src/scripts/game-symbol-handler.core.js");
  vm.runInContext(readFileSync(file, "utf8"), ctx, { filename: file });

  win.GameSymbolHandlerCore.handleCorrectAnswer("1", "symbolClick");
  assert.equal(bodyStyle.background, "");
  assert.equal(bodyClassList.contains("feedback-glow"), true);
  assert.equal(bodyClassList.contains("great-pulse"), true);
  assert.equal(timers.activeCount(), 2);

  // Second hit inside the glow/effect window must clear the previous timers.
  win.GameSymbolHandlerCore.handleCorrectAnswer("2", "symbolClick");
  assert.equal(bodyStyle.background, "");
  assert.equal(timers.clearedCount(), 2);
  assert.equal(timers.activeCount(), 2);
  assert.equal(bodyClassList.contains("feedback-glow"), true);

  timers.runAll();
  assert.equal(bodyClassList.contains("feedback-glow"), false);
  assert.equal(bodyClassList.contains("great-pulse"), false);
});

test("P1-3: SettingsDialog.mount returns null safely for missing shell without throwing", () => {
  const ctx = vm.createContext({
    console,
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
    window: {},
    location: { search: "" },
    URLSearchParams,
  });

  const file = resolve(REPO_ROOT, "src/scripts/welcome-page.settings.js");
  vm.runInContext(readFileSync(file, "utf8"), ctx, { filename: file });

  const result = ctx.window.SettingsDialog.mount({
    shellId: "non-existent-shell",
    dialogId: "non-existent-dialog",
    openButtonSelector: "#missing",
  });
  assert.equal(result, null);
});

test("P1-4: AchievementSystem and FirstWinCelebration survive throwing localStorage", () => {
  const throwingStorage = {
    getItem: () => { throw new Error("SecurityError: storage disabled"); },
    setItem: () => { throw new Error("QuotaExceededError"); },
  };

  const doc = {
    readyState: "complete",
    addEventListener: () => {},
    dispatchEvent: () => {},
    getElementById: () => null,
    querySelectorAll: () => [],
    body: { classList: createClassList(), appendChild: () => {} },
  };
  const win = {
    ACHIEVEMENT_DEFINITIONS: {},
    matchMedia: () => ({ matches: true }),
  };

  const ctx = vm.createContext({
    console,
    localStorage: throwingStorage,
    document: doc,
    window: win,
    CustomEvent: class CustomEvent { constructor(t, o) { this.type = t; this.detail = o?.detail; } },
    setTimeout,
    clearTimeout,
  });

  const achFile = resolve(REPO_ROOT, "src/scripts/utils-achievements.js");
  vm.runInContext(readFileSync(achFile, "utf8"), ctx, { filename: achFile });
  assert.doesNotThrow(() => win.AchievementSystem._saveProgress());
  assert.equal(win.AchievementSystem.getAll().length, 0);

  const fwFile = resolve(REPO_ROOT, "src/scripts/first-win-celebration.js");
  vm.runInContext(readFileSync(fwFile, "utf8"), ctx, { filename: fwFile });
  assert.equal(win.FirstWinCelebration.hasSeenFirstWin(), false);
  assert.doesNotThrow(() => win.FirstWinCelebration.markFirstWinSeen());
});

test("P1-5: every runtime page precaches in service-worker.js and matches BUILD_VERSION", () => {
  const swSource = readFileSync(resolve(REPO_ROOT, "service-worker.js"), "utf8");
  const versionMatch = swSource.match(/const\s+BUILD_VERSION\s*=\s*["'`]([^"'`]+)["'`]/);
  assert.ok(versionMatch, "service-worker.js must declare BUILD_VERSION");
  const buildVersion = versionMatch[1];

  const staticArrayMatch = swSource.match(/const\s+STATIC_ASSETS\s*=\s*\[\s*([\s\S]*?)\s*\]\s*;/);
  assert.ok(staticArrayMatch, "service-worker.js must declare STATIC_ASSETS");
  const staticAssets = new Set(
    [...staticArrayMatch[1].matchAll(/["'`]([^"'`]+)["'`]/g)].map((m) =>
      m[1].replace(/\$\{BUILD_VERSION\}/g, buildVersion).split("?")[0],
    ),
  );

  const pages = readdirSync(resolve(REPO_ROOT, "src/pages")).filter((f) => f.endsWith(".html"));
  assert.ok(pages.length >= 7);

  for (const page of pages) {
    assert.ok(
      staticAssets.has(`/src/pages/${page}`),
      `service-worker.js STATIC_ASSETS missing /src/pages/${page}`,
    );

    const html = readFileSync(resolve(REPO_ROOT, "src/pages", page), "utf8");
    const swRegMatch = html.match(/src="\/src\/scripts\/service-worker-register\.js(?:\?v=([^"]+))?"/);
    if (swRegMatch) {
      assert.equal(
        swRegMatch[1],
        buildVersion,
        `src/pages/${page} service-worker-register.js ?v= must match BUILD_VERSION ${buildVersion}`,
      );
    }

    const bvMatch = html.match(/src="\/src\/scripts\/build-version\.js(?:\?v=([^"]+))?"/);
    if (bvMatch) {
      assert.equal(
        bvMatch[1],
        buildVersion,
        `src/pages/${page} build-version.js ?v= must match BUILD_VERSION ${buildVersion}`,
      );
    }
  }

  const buildVersionSrc = readFileSync(resolve(REPO_ROOT, "src/scripts/build-version.js"), "utf8");
  const buildVersionConst = buildVersionSrc.match(/const\s+BUILD_VERSION\s*=\s*["']([^"']+)["']/);
  assert.equal(
    buildVersionConst?.[1],
    buildVersion,
    `src/scripts/build-version.js BUILD_VERSION must match service-worker.js ${buildVersion}`,
  );

  const gameJsSrc = readFileSync(resolve(REPO_ROOT, "src/scripts/game.js"), "utf8");
  const gameModConst = gameJsSrc.match(/const\s+GAME_MODULE_VERSION\s*=\s*["']([^"']+)["']/);
  assert.equal(
    gameModConst?.[1],
    buildVersion,
    `src/scripts/game.js GAME_MODULE_VERSION must match service-worker.js ${buildVersion}`,
  );

  const gameHtml = readFileSync(resolve(REPO_ROOT, "src/pages/game.html"), "utf8");
  const gameEffectsMatch = gameHtml.match(/href="\/src\/styles\/css\/game-effects\.css(?:\?v=([^"]+))?"/);
  assert.equal(
    gameEffectsMatch?.[1],
    buildVersion,
    `src/pages/game.html game-effects.css ?v= must match service-worker.js ${buildVersion}`,
  );
});

test("P2-3: ComboUI preserves translateX(-50%) on pulse and reset", () => {
  const timers = createFakeTimers();
  const createdNodes = [];
  const makeNode = (tag) => {
    const node = {
      tag,
      className: "",
      textContent: "",
      style: { color: "", display: "", transform: "", cssText: "" },
      children: [],
      replaceChildren(...kids) { this.children = kids; },
      appendChild(kid) { this.children.push(kid); },
    };
    createdNodes.push(node);
    return node;
  };
  const win = {};
  const ctx = vm.createContext({
    console,
    window: win,
    document: { createElement: makeNode, body: { appendChild: () => {} } },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  });

  const file = resolve(REPO_ROOT, "src/scripts/utils-combo.ui.js");
  vm.runInContext(readFileSync(file, "utf8"), ctx, { filename: file });

  win.ComboUI.updateDisplay(5, { color: "#00ffff", message: "GREAT" });
  assert.equal(win.ComboUI._displayElement.style.transform, "translateX(-50%) scale(1.2)");
  timers.runAll();
  assert.equal(win.ComboUI._displayElement.style.transform, "translateX(-50%) scale(1)");
});

test("P2-6: refactored notification/celebration modules contain zero innerHTML assignments", () => {
  const files = [
    "src/scripts/utils-combo.ui.js",
    "src/scripts/utils-achievements.ui.js",
    "src/scripts/ux-toast.js",
    "src/scripts/first-win-celebration.js",
  ];
  for (const rel of files) {
    const src = readFileSync(resolve(REPO_ROOT, rel), "utf8");
    assert.equal(/\.innerHTML\s*=/.test(src), false, `${rel} must not assign innerHTML`);
  }
});
