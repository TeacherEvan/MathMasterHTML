// src/scripts/practice/practice-problems.js
// Pure, local arithmetic-fact generator for the practice drills.
// No DOM, storage, or network access: safe to unit-test in Node.

(function () {
  "use strict";

  const MODES = Object.freeze({
    "add-sub": {
      label: "Add / Subtract",
      shortLabel: "+ / −",
      tiers: ["within-10", "within-20", "integers"],
    },
    "mul-div": {
      label: "Multiply / Divide",
      shortLabel: "× / ÷",
      tiers: ["tables-10", "tables-12"],
    },
  });

  const TIER_LABELS = Object.freeze({
    "within-10": "Within 10",
    "within-20": "Within 20",
    integers: "Integers",
    "tables-10": "Times tables 1–10",
    "tables-12": "Times tables 1–12",
  });

  function mulberry32(seed) {
    let value = seed >>> 0;
    return function random() {
      value = (value + 0x6d2b79f5) >>> 0;
      let result = value;
      result = Math.imul(result ^ (result >>> 15), result | 1);
      result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
      return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pickInt(random, min, max) {
    return min + Math.floor(random() * (max - min + 1));
  }

  function shuffle(items, random) {
    const shuffled = items.slice();
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(random() * (index + 1));
      const temp = shuffled[index];
      shuffled[index] = shuffled[swapIndex];
      shuffled[swapIndex] = temp;
    }
    return shuffled;
  }

  function normalizeMode(mode) {
    return Object.hasOwn(MODES, mode) ? mode : "add-sub";
  }

  function normalizeTier(mode, tier) {
    const validTiers = MODES[normalizeMode(mode)].tiers;
    return validTiers.includes(tier) ? tier : validTiers[0];
  }

  /**
   * Build the full fact deck for a mode and tier. Fact keys are the exact
   * strings persisted in per-fact mastery stats (e.g. "7+8", "56÷8").
   */
  function buildDeck(mode, tier, random = Math.random) {
    const safeMode = normalizeMode(mode);
    const safeTier = normalizeTier(safeMode, tier);
    const facts = [];
    const seen = new Set();

    function addFact(op, left, right, answer) {
      const key = `${left}${op}${right}`;
      if (seen.has(key)) return;
      seen.add(key);
      facts.push({
        key,
        op,
        mode: safeMode,
        tier: safeTier,
        prompt: `${left} ${op} ${right} = ?`,
        answer,
      });
    }

    if (safeMode === "add-sub") {
      const max = safeTier === "within-10" ? 10 : safeTier === "within-20" ? 20 : 20;
      for (let left = 1; left <= max; left += 1) {
        for (let right = 1; right <= max; right += 1) {
          if (left + right <= max) addFact("+", left, right, left + right);
          if (left - right >= 0 || safeTier === "integers") {
            addFact("−", left, right, left - right);
          }
        }
      }
    } else {
      const max = safeTier === "tables-10" ? 10 : 12;
      const minFactor = safeTier === "tables-10" ? 1 : 2;
      for (let left = minFactor; left <= max; left += 1) {
        for (let right = minFactor; right <= max; right += 1) {
          addFact("×", left, right, left * right);
          addFact("÷", left * right, right, left);
        }
      }
    }

    return shuffle(facts, random);
  }

  function createSession(options = {}) {
    const safeMode = normalizeMode(options.mode);
    const safeTier = normalizeTier(safeMode, options.tier);
    const count = Math.min(100, Math.max(1, Math.floor(Number(options.count) || 10)));
    const random = typeof options.random === "function" ? options.random : Math.random;
    const deck = buildDeck(safeMode, safeTier, random);
    if (deck.length === 0) return [];

    const problems = [];
    while (problems.length < count) {
      const batch = shuffle(deck, random);
      for (const problem of batch) {
        if (problems.length >= count) break;
        problems.push({ ...problem });
      }
    }
    return problems;
  }

  function checkAnswer(problem, rawValue) {
    const text = String(rawValue ?? "").trim();
    if (!/^[+-]?\d+$/.test(text)) return { correct: false, value: null };
    const value = Number(text);
    return { correct: value === Number(problem?.answer), value };
  }

  function getModeLabel(mode) {
    return MODES[normalizeMode(mode)].label;
  }

  const api = {
    MODES,
    TIER_LABELS,
    mulberry32,
    normalizeMode,
    normalizeTier,
    buildDeck,
    createSession,
    checkAnswer,
    getModeLabel,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    window.PracticeProblems = api;
  }
})();
