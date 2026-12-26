// Unit tests: local practice stats in the v5 player profile (node:test + vm harness).
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = resolve(__dirname, "../../../../scripts");
const HELPERS_PATH = resolve(ROOT, "player-storage.helpers.js");
const STORAGE_PATH = resolve(ROOT, "player-storage.js");
const PROFILE_KEY = "mathmaster_player_profile_v1";

function loadRuntime(seed) {
  const map = new Map();
  const localStorage = {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
  if (seed !== undefined) localStorage.setItem(PROFILE_KEY, JSON.stringify(seed));

  const context = vm.createContext({ console, Math, Date, JSON, localStorage, window: {} });
  vm.runInContext(readFileSync(HELPERS_PATH, "utf8"), context, {
    filename: HELPERS_PATH,
  });
  vm.runInContext(readFileSync(STORAGE_PATH, "utf8"), context, {
    filename: STORAGE_PATH,
  });
  return { storage: context.window.PlayerStorage, helpers: context.window.PlayerStorageHelpers, map };
}

test("init writes a v5 profile with empty practice stats", () => {
  const { storage, map } = loadRuntime();
  storage.init();
  const profile = JSON.parse(map.get(PROFILE_KEY));
  assert.equal(profile.version, 5);
  assert.deepEqual(profile.practice.modes["add-sub"].facts, {});
  assert.equal(profile.practice.sessions.length, 0);
});

test("v4 profiles migrate without losing level scores and gain practice defaults", () => {
  const { storage, helpers } = loadRuntime({
    version: 4,
    name: "Evan",
    levels: { beginner: { problemsCompleted: 4, totalScore: 900 } },
    streak: { count: 3, lastPlayed: "2026-01-01" },
  });
  const migrated = helpers.migrateProfile(storage.getProfile() || {});
  assert.equal(migrated.levels.beginner.totalScore, 900);
  assert.equal(migrated.streak.count, 3);
  assert.equal(migrated.practice.modes["mul-div"].attempts, 0);
});

test("recording answers updates totals, streaks and per-fact mastery", () => {
  const { storage } = loadRuntime();
  storage.init();
  storage.recordPracticeAnswer({ mode: "add-sub", fact: "7+8", correct: true, responseMs: 1200 });
  const summary = storage.recordPracticeAnswer({
    mode: "add-sub",
    fact: "7+8",
    correct: false,
    responseMs: 2400,
  });

  assert.equal(summary.attempts, 2);
  assert.equal(summary.correct, 1);
  assert.equal(summary.accuracy, 50);
  assert.equal(summary.currentStreak, 0);
  assert.equal(summary.bestStreak, 1);
  assert.equal(summary.factCount, 1);

  const stats = storage.getPracticeStats("add-sub");
  assert.equal(stats.facts["7+8"].attempts, 2);
  assert.equal(stats.facts["7+8"].avgMs, 1800);
});

test("unicode minus facts are normalized to a single storage key", () => {
  const { storage, helpers } = loadRuntime();
  storage.init();
  assert.equal(helpers.sanitizeFactKey("5−2"), "5-2");
  storage.recordPracticeAnswer({ mode: "add-sub", fact: "5−2", correct: true });
  storage.recordPracticeAnswer({ mode: "add-sub", fact: "5-2", correct: true });
  assert.equal(Object.keys(storage.getPracticeStats("add-sub").facts).length, 1);
});

test("sessions are normalized, capped and cleared independently of game scores", () => {
  const { storage } = loadRuntime({
    version: 5,
    levels: { beginner: { problemsCompleted: 2, totalScore: 500 } },
  });
  for (let index = 0; index < 30; index += 1) {
    storage.recordPracticeSession({
      mode: "mul-div",
      questions: 10,
      correct: 8,
      durationMs: 5000,
      startedAt: 1700000000000 + index,
      endedAt: 1700000001000 + index,
    });
  }
  const summary = storage.getPracticeSummary();
  assert.equal(summary.sessions.length, 25);
  assert.equal(storage.getProfile().levels.beginner.totalScore, 500);
  assert.equal(storage.getPracticeStats("mul-div").attempts, 0);

  storage.resetPracticeStats();
  assert.equal(storage.getPracticeSummary().overall.sessions, 0);
  assert.equal(storage.getProfile().levels.beginner.totalScore, 500);
});

test("malformed practice data cannot break the summary", () => {
  const { storage } = loadRuntime({
    version: 5,
    practice: {
      modes: { "add-sub": { attempts: -4, facts: { evil: { attempts: "NaN" } } } },
      sessions: [{ mode: "bogus" }, null],
    },
  });
  const summary = storage.getPracticeSummary();
  assert.equal(summary.modes["add-sub"].attempts, 0);
  assert.equal(summary.sessions.length, 0);
});

test("all 590 distinct add-sub facts survive normalization without silent eviction", () => {
  const facts = {};
  let count = 0;
  for (let left = 1; left <= 20; left += 1) {
    for (let right = 1; right <= 20; right += 1) {
      if (left + right <= 20) {
        facts[`${left}+${right}`] = { attempts: 1, correct: 1, lastSeen: 1000 + count, avgMs: 500 };
        count += 1;
      }
      facts[`${left}-${right}`] = { attempts: 1, correct: 1, lastSeen: 1000 + count, avgMs: 500 };
      count += 1;
    }
  }
  assert.equal(count, 590);

  const { storage } = loadRuntime({
    version: 5,
    practice: {
      modes: { "add-sub": { attempts: count, correct: count, facts } },
      sessions: [],
    },
  });
  const summary = storage.getPracticeSummary();
  assert.equal(summary.modes["add-sub"].factCount, 590);
});

test("v5 practice XP, achievements, and unlocked tiers persist and reset independently of game scores", () => {
  const { storage } = loadRuntime({
    version: 5,
    levels: { beginner: { problemsCompleted: 3, totalScore: 1500 } },
  });
  storage.recordPracticeAnswer({
    mode: "add-sub",
    tier: "within-10",
    fact: "3+4",
    correct: true,
    responseMs: 900,
    xpEarned: 18,
  });
  storage.recordPracticeSession({
    mode: "add-sub",
    tier: "within-10",
    questions: 10,
    correct: 9,
    xpEarned: 18,
    durationMs: 12000,
    startedAt: 1700000000000,
    endedAt: 1700000012000,
    unlockedTier: "within-20",
    newAchievements: ["first_drill", "tier_unlocker"],
  });

  const summary = storage.getPracticeSummary();
  assert.equal(summary.xp, 18);
  assert.equal(summary.achievements.includes("first_drill"), true);
  assert.equal(summary.achievements.includes("tier_unlocker"), true);
  assert.equal(summary.modes["add-sub"].tiers["within-20"].unlocked, true);
  assert.equal(summary.modes["add-sub"].tiers.integers.unlocked, false);

  storage.resetPracticeStats();
  const cleared = storage.getPracticeSummary();
  assert.equal(cleared.xp, 0);
  assert.equal(cleared.achievements.length, 0);
  assert.equal(cleared.modes["add-sub"].tiers["within-20"].unlocked, false);
  assert.equal(storage.getProfile().levels.beginner.totalScore, 1500);
});
