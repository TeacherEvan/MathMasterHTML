// Unit tests: practice progression (tier unlocks, XP/rank, combo, adaptive, achievements, next goal).
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROG_PATH = resolve(__dirname, "../../../../scripts/practice/practice-progression.js");
const PROBLEMS_PATH = resolve(__dirname, "../../../../scripts/practice/practice-problems.js");

function loadModule(path) {
  const context = vm.createContext({ console, Math, module: { exports: {} }, window: {} });
  vm.runInContext(readFileSync(path, "utf8"), context, { filename: path });
  return context.module.exports;
}

const prog = loadModule(PROG_PATH);
const problems = loadModule(PROBLEMS_PATH);

test("tier unlocking keeps harder tiers locked until mastery threshold (80%, 8+ questions)", () => {
  assert.equal(prog.isTierUnlocked("add-sub", "within-10", {}), true);
  assert.equal(prog.isTierUnlocked("add-sub", "within-20", {}), false);
  assert.equal(prog.isTierUnlocked("add-sub", "integers", {}), false);
  assert.equal(prog.isTierUnlocked("mul-div", "tables-10", {}), true);
  assert.equal(prog.isTierUnlocked("mul-div", "tables-12", {}), false);

  // 7/10 = 70% stays locked
  const failRun = prog.evaluateSessionUnlock("add-sub", "within-10", 7, 10, {});
  assert.equal(failRun.unlockedTier, null);

  // 8/10 = 80% unlocks within-20
  const passRun = prog.evaluateSessionUnlock("add-sub", "within-10", 8, 10, {});
  assert.equal(passRun.unlockedTier, "within-20");

  // Once within-20 is unlocked, mastering within-20 unlocks integers
  const tierMap = { "within-10": { unlocked: true }, "within-20": { unlocked: true } };
  const passIntegers = prog.evaluateSessionUnlock("add-sub", "within-20", 9, 10, tierMap);
  assert.equal(passIntegers.unlockedTier, "integers");

  // mul-div unlocks tables-12
  const passMulDiv = prog.evaluateSessionUnlock("mul-div", "tables-10", 8, 8, {});
  assert.equal(passMulDiv.unlockedTier, "tables-12");
});

test("XP calculation awards effort XP on miss and applies combo multipliers, tier, and speed bonuses on hit", () => {
  assert.equal(prog.calculateAnswerXp({ correct: false, streak: 5, tierIndex: 2 }), 2);
  const baseHit = prog.calculateAnswerXp({ correct: true, streak: 0, tierIndex: 0, responseMs: 5000 });
  const goodComboHit = prog.calculateAnswerXp({ correct: true, streak: 3, tierIndex: 0, responseMs: 5000 });
  const fastStreakHit = prog.calculateAnswerXp({ correct: true, streak: 5, tierIndex: 1, responseMs: 1800 });
  const streak10Hit = prog.calculateAnswerXp({ correct: true, streak: 10, tierIndex: 0, responseMs: 5000 });
  const streak12Hit = prog.calculateAnswerXp({ correct: true, streak: 12, tierIndex: 0, responseMs: 5000 });
  assert.equal(baseHit, 10);
  assert.equal(goodComboHit, 20);
  assert.equal(fastStreakHit, 42);
  assert.equal(streak10Hit, 53);
  assert.equal(streak12Hit, 60);
  assert.ok(streak12Hit > streak10Hit);
});

test("rank progression advances across thresholds and caps cleanly at Grand Master", () => {
  const lv1 = prog.getRankInfo(0);
  assert.equal(lv1.level, 1);
  assert.equal(lv1.rank, "Initiate");
  assert.equal(lv1.xpToNextRank, 100);

  const lv2 = prog.getRankInfo(100);
  assert.equal(lv2.level, 2);
  assert.equal(lv2.rank, "Padawan");

  const maxRank = prog.getRankInfo(5000);
  assert.equal(maxRank.isMaxRank, true);
  assert.equal(maxRank.progressPct, 100);
  assert.equal(maxRank.xpToNextRank, 0);
});

test("combo tiers escalate multipliers at 3, 5, 8, and 12", () => {
  assert.equal(prog.getComboInfo(2).multiplier, 1.0);
  assert.equal(prog.getComboInfo(3).level, "good");
  assert.equal(prog.getComboInfo(5).level, "great");
  assert.equal(prog.getComboInfo(8).level, "amazing");
  assert.equal(prog.getComboInfo(12).level, "legendary");
});

test("adaptive state steps up after 3 correct and down after 2 mistakes", () => {
  let state = prog.createAdaptiveState("add-sub", "within-10");
  assert.equal(state.band, 1);

  state = prog.stepAdaptiveState(state, { correct: true });
  state = prog.stepAdaptiveState(state, { correct: true });
  assert.equal(state.band, 1);
  state = prog.stepAdaptiveState(state, { correct: true });
  assert.equal(state.band, 2);
  assert.equal(state.lastShift, "up");

  state = prog.stepAdaptiveState(state, { correct: false });
  assert.equal(state.band, 2);
  state = prog.stepAdaptiveState(state, { correct: false });
  assert.equal(state.band, 1);
  assert.equal(state.lastShift, "down");

  const deck = problems.buildDeck("add-sub", "within-20", problems.mulberry32(7));
  const picked = prog.pickNextAdaptiveProblem(deck, { band: 0 }, new Set(), problems.mulberry32(9));
  assert.ok(picked && typeof picked.prompt === "string");
});

test("tier-aware difficulty scoring populates all three bands across every tier including within-10", () => {
  const combos = [
    ["add-sub", "within-10"],
    ["add-sub", "within-20"],
    ["add-sub", "integers"],
    ["mul-div", "tables-10"],
    ["mul-div", "tables-12"],
  ];
  for (const [mode, tier] of combos) {
    const deck = problems.buildDeck(mode, tier, problems.mulberry32(11));
    const counts = [0, 0, 0];
    for (const fact of deck) {
      counts[prog.scoreFactDifficulty(fact, tier)] += 1;
    }
    assert.ok(counts[0] > 0, `${mode}/${tier} must have band-0 facts`);
    assert.ok(counts[1] > 0, `${mode}/${tier} must have band-1 facts`);
    assert.ok(counts[2] > 0, `${mode}/${tier} must have band-2 facts`);
  }

  const within10Deck = problems.buildDeck("add-sub", "within-10", problems.mulberry32(13));
  const challengePick = prog.pickNextAdaptiveProblem(
    within10Deck,
    { mode: "add-sub", tier: "within-10", band: 2 },
    new Set(),
    problems.mulberry32(17),
  );
  assert.equal(prog.scoreFactDifficulty(challengePick, "within-10"), 2);
});

test("achievements unlock idempotently without duplicates", () => {
  const first = prog.evaluateAchievements(
    { sessionCompleted: true, bestStreak: 10, sessionQuestions: 10, sessionCorrect: 10, unlockedTier: "within-20", rankLevel: 2 },
    [],
  );
  assert.equal(first.length, 6);

  const second = prog.evaluateAchievements(
    { sessionCompleted: true, bestStreak: 10, sessionQuestions: 10, sessionCorrect: 10, unlockedTier: "within-20", rankLevel: 2 },
    first.map((a) => a.id),
  );
  assert.equal(second.length, 0);
});

test("next goal cue points to unlocked tier or next unlock target", () => {
  const unlockedCue = prog.buildNextGoalCue({
    mode: "add-sub",
    tier: "within-10",
    sessionCorrect: 9,
    sessionQuestions: 10,
    unlockedNextTier: "within-20",
  });
  assert.equal(unlockedCue.ctaTier, "within-20");

  const lockedCue = prog.buildNextGoalCue({
    mode: "add-sub",
    tier: "within-10",
    sessionCorrect: 5,
    sessionQuestions: 10,
    tierMap: {},
  });
  assert.match(lockedCue.headline, /Unlock Within 20/);
});
