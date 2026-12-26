// Unit tests: pure Algebra route progression and readiness cues.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PATH = resolve(__dirname, "../../../../scripts/algebra-progression.js");

function loadApi() {
  const context = vm.createContext({ console, Math, module: { exports: {} }, window: {} });
  vm.runInContext(readFileSync(PATH, "utf8"), context, { filename: PATH });
  return context.module.exports;
}

const api = loadApi();

test("beginner progression moves from initial cue to Mixed Ops ready at 5 solves", () => {
  const fresh = api.getRouteProgression("beginner", null);
  assert.equal(fresh.problemsCompleted, 0);
  assert.equal(fresh.nextRouteReady, false);
  assert.equal(fresh.remainingForNextRoute, 5);
  assert.match(fresh.cueText, /solve 5 more/i);

  const ready = api.getRouteProgression("beginner", { levels: { beginner: { problemsCompleted: 5 } } });
  assert.equal(ready.nextRouteReady, true);
  assert.match(ready.cueText, /Mixed Ops ready/i);
});

test("master progression handles mastery and malformed profiles safely", () => {
  const mastered = api.getRouteProgression("master", { levels: { master: { problemsCompleted: 50 } } });
  assert.match(mastered.statusText, /Mastered/);
  assert.match(mastered.cueText, /All Algebra routes mastered/);

  const badProfile = api.getRouteProgression("warrior", { levels: { warrior: { problemsCompleted: "oops" } } });
  assert.equal(badProfile.problemsCompleted, 0);
  assert.equal(badProfile.nextLevelKey, "master");
});

test("getAllRoutesProgression recommends the next incomplete readiness track", () => {
  const allFresh = api.getAllRoutesProgression({});
  assert.equal(allFresh.recommendedRoute, "beginner");

  const afterBeginner = api.getAllRoutesProgression({ levels: { beginner: { problemsCompleted: 5 } } });
  assert.equal(afterBeginner.recommendedRoute, "warrior");

  const afterWarrior = api.getAllRoutesProgression({
    levels: {
      beginner: { problemsCompleted: 6 },
      warrior: { problemsCompleted: 5 },
    },
  });
  assert.equal(afterWarrior.recommendedRoute, "master");
});
