// Unit tests: pure arithmetic fact generator (node:test + vm harness).
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROBLEMS_PATH = resolve(__dirname, "../../../../scripts/practice/practice-problems.js");

function loadApi() {
  const context = vm.createContext({ console, Math, module: { exports: {} }, window: {} });
  vm.runInContext(readFileSync(PROBLEMS_PATH, "utf8"), context, {
    filename: PROBLEMS_PATH,
  });
  return context.module.exports;
}

const api = loadApi();

test("add/sub deck contains both operations and never exceeds the tier ceiling", () => {
  const deck = api.buildDeck("add-sub", "within-10", api.mulberry32(1));
  assert.ok(deck.some((fact) => fact.op === "+"));
  assert.ok(deck.some((fact) => fact.op === "−"));
  deck.forEach((fact) => {
    assert.ok(fact.answer >= 0, `${fact.key} has a negative answer`);
    assert.ok(fact.answer <= 10, `${fact.key} exceeds within-10`);
  });
  assert.ok(deck.some((fact) => fact.key === "1+1"));
});

test("integers tier includes negative subtraction facts", () => {
  const deck = api.buildDeck("add-sub", "integers", api.mulberry32(2));
  assert.ok(deck.some((fact) => fact.answer < 0));
});

test("division facts are always exact and multiplication facts are correct", () => {
  for (const tier of ["tables-10", "tables-12"]) {
    const deck = api.buildDeck("mul-div", tier, api.mulberry32(3));
    assert.ok(deck.length > 0);
    deck.forEach((fact) => {
      const [left, right] = fact.key.split(fact.op).map(Number);
      const expected = fact.op === "×" ? left * right : left / right;
      assert.equal(fact.answer, expected, `${fact.key} is not exact`);
    });
  }
});

test("session generation is deterministic for a fixed seed", () => {
  const options = { mode: "mul-div", tier: "tables-10", count: 12 };
  const first = api.createSession({ ...options, random: api.mulberry32(42) });
  const second = api.createSession({ ...options, random: api.mulberry32(42) });
  assert.equal(first.length, 12);
  assert.deepEqual(
    first.map((fact) => fact.key),
    second.map((fact) => fact.key),
  );
  assert.equal(new Set(first.map((fact) => fact.key)).size, 12);
});

test("checkAnswer accepts signed integers and rejects malformed input", () => {
  const problem = { answer: -3 };
  assert.equal(api.checkAnswer(problem, " -3 ").correct, true);
  assert.equal(api.checkAnswer(problem, "+3").correct, false);
  assert.equal(api.checkAnswer(problem, "3x").correct, false);
  assert.equal(api.checkAnswer(problem, "").correct, false);
});

test("unknown modes and tiers fall back to valid defaults", () => {
  assert.equal(api.normalizeMode("nope"), "add-sub");
  assert.equal(api.normalizeTier("add-sub", "nope"), "within-10");
  assert.equal(api.normalizeTier("mul-div", "nope"), "tables-10");
});
