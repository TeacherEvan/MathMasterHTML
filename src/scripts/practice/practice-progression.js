// src/scripts/practice/practice-progression.js
// Pure progression logic for arithmetic practice drills:
// progressive tier unlocking, XP/level/rank, combo tiers, adaptive difficulty,
// achievements, and next-goal cues. No DOM, storage, or network access.

(function () {
  "use strict";

  const MODE_TIERS = Object.freeze({
    "add-sub": Object.freeze(["within-10", "within-20", "integers"]),
    "mul-div": Object.freeze(["tables-10", "tables-12"]),
  });

  const TIER_LABELS = Object.freeze({
    "within-10": "Within 10",
    "within-20": "Within 20",
    integers: "Integers",
    "tables-10": "Times tables 1–10",
    "tables-12": "Times tables 1–12",
  });

  const MASTERY_ACCURACY_PCT = 80;
  const MASTERY_MIN_ATTEMPTS = 8;

  const RANK_LADDER = Object.freeze([
    Object.freeze({ level: 1, rank: "Initiate", minXp: 0 }),
    Object.freeze({ level: 2, rank: "Padawan", minXp: 100 }),
    Object.freeze({ level: 3, rank: "Cadet", minXp: 250 }),
    Object.freeze({ level: 4, rank: "Navigator", minXp: 450 }),
    Object.freeze({ level: 5, rank: "Vanguard", minXp: 750 }),
    Object.freeze({ level: 6, rank: "Knight", minXp: 1150 }),
    Object.freeze({ level: 7, rank: "Master", minXp: 1650 }),
    Object.freeze({ level: 8, rank: "Grand Master", minXp: 2300 }),
  ]);

  const BAND_LABELS = Object.freeze(["Warm-up", "Core", "Challenge"]);

  const COMBO_TIERS = Object.freeze([
    Object.freeze({ minStreak: 12, multiplier: 2.0, level: "legendary", label: "LEGENDARY" }),
    Object.freeze({ minStreak: 8, multiplier: 1.75, level: "amazing", label: "AMAZING" }),
    Object.freeze({ minStreak: 5, multiplier: 1.5, level: "great", label: "GREAT" }),
    Object.freeze({ minStreak: 3, multiplier: 1.25, level: "good", label: "GOOD" }),
  ]);

  const PRACTICE_ACHIEVEMENTS = Object.freeze([
    Object.freeze({
      id: "first_drill",
      icon: "🎯",
      name: "First Drill",
      description: "Complete your first practice drill.",
    }),
    Object.freeze({
      id: "streak_5",
      icon: "🔥",
      name: "Hot Streak",
      description: "Hit 5 correct answers in a row.",
    }),
    Object.freeze({
      id: "streak_10",
      icon: "⚡",
      name: "Unstoppable",
      description: "Hit 10 correct answers in a row.",
    }),
    Object.freeze({
      id: "perfect_session",
      icon: "🌟",
      name: "Perfect Drill",
      description: "Score 100% on a drill of 10 or more questions.",
    }),
    Object.freeze({
      id: "tier_unlocker",
      icon: "🔓",
      name: "Tier Unlocked",
      description: "Unlock a harder practice tier through mastery.",
    }),
    Object.freeze({
      id: "rank_up",
      icon: "🏅",
      name: "Rank Up",
      description: "Advance to Level 2 (Padawan) or higher.",
    }),
  ]);

  function getModeTiers(mode) {
    return Object.hasOwn(MODE_TIERS, mode) ? MODE_TIERS[mode].slice() : MODE_TIERS["add-sub"].slice();
  }

  function getTierIndex(mode, tier) {
    const tiers = getModeTiers(mode);
    const index = tiers.indexOf(tier);
    return index === -1 ? 0 : index;
  }

  function getTierLabel(tier) {
    return TIER_LABELS[tier] || tier;
  }

  function createEmptyTierRecord(unlocked = false) {
    return {
      attempts: 0,
      correct: 0,
      bestSessionAccuracy: 0,
      bestSessionQuestions: 0,
      unlocked: Boolean(unlocked),
    };
  }

  function isTierUnlocked(mode, tier, tierMap = {}) {
    const tiers = getModeTiers(mode);
    const index = tiers.indexOf(tier);
    if (index <= 0) return true;
    const record = tierMap && typeof tierMap === "object" ? tierMap[tier] : null;
    return record?.unlocked === true;
  }

  function getTierMastery(mode, tier, tierMap = {}) {
    const record = (tierMap && typeof tierMap === "object" && tierMap[tier]) || createEmptyTierRecord();
    const attempts = Math.max(0, Number(record.attempts) || 0);
    const correct = Math.max(0, Number(record.correct) || 0);
    const accuracy = attempts > 0 ? Math.round((correct / attempts) * 100) : 0;
    const bestSessionAccuracy = Math.max(0, Number(record.bestSessionAccuracy) || 0);
    const bestSessionQuestions = Math.max(0, Number(record.bestSessionQuestions) || 0);
    const masteredByTotals = attempts >= MASTERY_MIN_ATTEMPTS && accuracy >= MASTERY_ACCURACY_PCT;
    const masteredBySession = bestSessionQuestions >= MASTERY_MIN_ATTEMPTS && bestSessionAccuracy >= MASTERY_ACCURACY_PCT;
    const tiers = getModeTiers(mode);
    const index = tiers.indexOf(tier);
    const nextTier = index >= 0 && index < tiers.length - 1 ? tiers[index + 1] : null;

    return {
      tier,
      attempts,
      correct,
      accuracy,
      bestSessionAccuracy,
      bestSessionQuestions,
      unlocked: isTierUnlocked(mode, tier, tierMap),
      mastered: masteredByTotals || masteredBySession,
      nextTier,
      attemptsNeeded: Math.max(0, MASTERY_MIN_ATTEMPTS - attempts),
      accuracyTarget: MASTERY_ACCURACY_PCT,
    };
  }

  function evaluateSessionUnlock(mode, tier, sessionCorrect, sessionQuestions, tierMap = {}) {
    const tiers = getModeTiers(mode);
    const index = tiers.indexOf(tier);
    if (index < 0 || index >= tiers.length - 1) {
      return { unlockedTier: null, accuracy: sessionQuestions ? Math.round((sessionCorrect / sessionQuestions) * 100) : 0 };
    }

    const nextTier = tiers[index + 1];
    const alreadyUnlocked = isTierUnlocked(mode, nextTier, tierMap);
    const safeQuestions = Math.max(0, Number(sessionQuestions) || 0);
    const safeCorrect = Math.min(safeQuestions, Math.max(0, Number(sessionCorrect) || 0));
    const accuracy = safeQuestions > 0 ? Math.round((safeCorrect / safeQuestions) * 100) : 0;

    if (alreadyUnlocked) {
      return { unlockedTier: null, accuracy };
    }

    const prior = (tierMap && typeof tierMap === "object" && tierMap[tier]) || createEmptyTierRecord(index === 0);
    const combinedAttempts = Math.max(0, Number(prior.attempts) || 0);
    const combinedCorrect = Math.max(0, Number(prior.correct) || 0);
    const combinedAccuracy = combinedAttempts > 0 ? Math.round((combinedCorrect / combinedAttempts) * 100) : 0;

    const passedSession = safeQuestions >= MASTERY_MIN_ATTEMPTS && accuracy >= MASTERY_ACCURACY_PCT;
    const passedOverall = combinedAttempts >= MASTERY_MIN_ATTEMPTS && combinedAccuracy >= MASTERY_ACCURACY_PCT;

    return {
      unlockedTier: passedSession || passedOverall ? nextTier : null,
      accuracy,
    };
  }

  function calculateAnswerXp({ correct = false, streak = 0, tierIndex = 0, responseMs = 0 } = {}) {
    if (!correct) return 2;
    const safeTierIndex = Math.max(0, Math.min(4, Math.floor(Number(tierIndex) || 0)));
    const rawStreak = Math.max(0, Math.floor(Number(streak) || 0));
    const safeStreak = Math.min(10, rawStreak);
    const safeMs = Number(responseMs);
    const speedBonus = Number.isFinite(safeMs) && safeMs > 0 && safeMs <= 3000 ? 4 : 0;
    const baseXp = 10 + safeTierIndex * 4 + safeStreak * 2 + speedBonus;
    return Math.round(baseXp * getComboInfo(rawStreak).multiplier);
  }

  function getRankInfo(totalXp = 0) {
    const xp = Math.max(0, Math.floor(Number(totalXp) || 0));
    let current = RANK_LADDER[0];
    let next = null;

    for (let i = 0; i < RANK_LADDER.length; i += 1) {
      if (xp >= RANK_LADDER[i].minXp) {
        current = RANK_LADDER[i];
        next = RANK_LADDER[i + 1] || null;
      } else {
        break;
      }
    }

    if (!next) {
      return {
        xp,
        level: current.level,
        rank: current.rank,
        currentLevelXp: current.minXp,
        nextLevelXp: current.minXp,
        progressPct: 100,
        xpToNextRank: 0,
        isMaxRank: true,
      };
    }

    const span = Math.max(1, next.minXp - current.minXp);
    const into = Math.max(0, xp - current.minXp);
    return {
      xp,
      level: current.level,
      rank: current.rank,
      currentLevelXp: current.minXp,
      nextLevelXp: next.minXp,
      progressPct: Math.min(100, Math.round((into / span) * 100)),
      xpToNextRank: Math.max(0, next.minXp - xp),
      isMaxRank: false,
    };
  }

  function getComboInfo(streak = 0) {
    const count = Math.max(0, Math.floor(Number(streak) || 0));
    for (const tier of COMBO_TIERS) {
      if (count >= tier.minStreak) {
        return { streak: count, multiplier: tier.multiplier, level: tier.level, label: tier.label };
      }
    }
    return { streak: count, multiplier: 1.0, level: "normal", label: "" };
  }

  function scoreFactDifficulty(fact, tier) {
    if (!fact || typeof fact.key !== "string") return 1;
    const match = /^(\d+)([+\-−×÷])(\d+)$/.exec(fact.key);
    if (!match) return 1;
    const left = Number(match[1]);
    const op = match[2];
    const right = Number(match[3]);
    const answer = Number(fact.answer);
    const effectiveTier = tier || fact.tier || "";

    if (op === "+" || op === "−" || op === "-") {
      if (answer < 0) return 2;
      const maxVal = Math.max(left, right, Math.abs(answer));
      if (effectiveTier === "within-10") {
        if (maxVal <= 4) return 0;
        if (maxVal <= 7) return 1;
        return 2;
      }
      if (maxVal <= 6) return 0;
      if (maxVal <= 12) return 1;
      return 2;
    }

    const maxFactor = op === "÷" ? Math.max(right, Math.abs(answer)) : Math.max(left, right);
    if (maxFactor <= 4) return 0;
    if (maxFactor <= 7) return 1;
    return 2;
  }

  function createAdaptiveState(mode = "add-sub", tier = "within-10") {
    return {
      mode,
      tier,
      band: 1,
      consecutiveCorrect: 0,
      consecutiveWrong: 0,
      lastShift: null,
      shiftMessage: "",
    };
  }

  function stepAdaptiveState(state, { correct = false } = {}) {
    const next = {
      mode: state?.mode || "add-sub",
      tier: state?.tier || "within-10",
      band: Math.max(0, Math.min(2, Number.isInteger(state?.band) ? state.band : 1)),
      consecutiveCorrect: Math.max(0, Number(state?.consecutiveCorrect) || 0),
      consecutiveWrong: Math.max(0, Number(state?.consecutiveWrong) || 0),
      lastShift: null,
      shiftMessage: "",
    };

    if (correct) {
      next.consecutiveCorrect += 1;
      next.consecutiveWrong = 0;
      if (next.consecutiveCorrect >= 3) {
        if (next.band < 2) {
          next.band += 1;
          next.lastShift = "up";
          next.shiftMessage = "Streak boost — stepping up difficulty!";
        }
        next.consecutiveCorrect = 0;
      }
    } else {
      next.consecutiveWrong += 1;
      next.consecutiveCorrect = 0;
      if (next.consecutiveWrong >= 2) {
        if (next.band > 0) {
          next.band -= 1;
          next.lastShift = "down";
          next.shiftMessage = "Stepping down to rebuild rhythm";
        }
        next.consecutiveWrong = 0;
      }
    }

    return next;
  }

  function pickNextAdaptiveProblem(deck, adaptiveState, recentKeys = new Set(), random = Math.random) {
    if (!Array.isArray(deck) || deck.length === 0) return null;
    const targetBand = Math.max(0, Math.min(2, Number.isInteger(adaptiveState?.band) ? adaptiveState.band : 1));
    const recent = recentKeys instanceof Set ? recentKeys : new Set(Array.isArray(recentKeys) ? recentKeys : []);
    const rng = typeof random === "function" ? random : Math.random;

    const bandOrder = [targetBand];
    if (targetBand === 1) bandOrder.push(0, 2);
    else if (targetBand === 0) bandOrder.push(1, 2);
    else bandOrder.push(1, 0);

    for (const band of bandOrder) {
      const freshInBand = deck.filter(
        (fact) => scoreFactDifficulty(fact, adaptiveState?.tier) === band && !recent.has(fact.key),
      );
      if (freshInBand.length > 0) {
        return { ...freshInBand[Math.floor(rng() * freshInBand.length)] };
      }
    }

    const anyFresh = deck.filter((fact) => !recent.has(fact.key));
    const pool = anyFresh.length > 0 ? anyFresh : deck;
    return { ...pool[Math.floor(rng() * pool.length)] };
  }

  function evaluateAchievements(context = {}, unlockedIds = []) {
    const owned = new Set(Array.isArray(unlockedIds) ? unlockedIds : []);
    const newlyUnlocked = [];
    const check = (id, condition) => {
      if (!condition || owned.has(id)) return;
      const def = PRACTICE_ACHIEVEMENTS.find((item) => item.id === id);
      if (def) {
        owned.add(id);
        newlyUnlocked.push(def);
      }
    };

    const bestStreak = Math.max(0, Number(context.bestStreak) || 0);
    const sessionQuestions = Math.max(0, Number(context.sessionQuestions) || 0);
    const sessionCorrect = Math.max(0, Number(context.sessionCorrect) || 0);
    const totalLevel = Math.max(1, Number(context.rankLevel) || 1);

    check("first_drill", Boolean(context.sessionCompleted));
    check("streak_5", bestStreak >= 5);
    check("streak_10", bestStreak >= 10);
    check("perfect_session", Boolean(context.sessionCompleted) && sessionQuestions >= 10 && sessionCorrect === sessionQuestions);
    check("tier_unlocker", Boolean(context.unlockedTier));
    check("rank_up", totalLevel >= 2);

    return newlyUnlocked;
  }

  function buildNextGoalCue({
    mode = "add-sub",
    tier = "within-10",
    sessionCorrect = 0,
    sessionQuestions = 0,
    tierMap = {},
    unlockedNextTier = null,
    rankInfo = null,
  } = {}) {
    if (unlockedNextTier) {
      return {
        headline: `Unlocked ${getTierLabel(unlockedNextTier)}!`,
        detail: `You mastered ${getTierLabel(tier)}. Jump up a tier to keep building XP.`,
        ctaTier: unlockedNextTier,
        ctaLabel: `Try ${getTierLabel(unlockedNextTier)} →`,
      };
    }

    const mastery = getTierMastery(mode, tier, tierMap);
    const accuracy = sessionQuestions > 0 ? Math.round((sessionCorrect / sessionQuestions) * 100) : 0;

    if (mastery.nextTier && !isTierUnlocked(mode, mastery.nextTier, tierMap)) {
      const nextLabel = getTierLabel(mastery.nextTier);
      return {
        headline: `Next goal: Unlock ${nextLabel}`,
        detail: `Score ${MASTERY_ACCURACY_PCT}%+ on an ${MASTERY_MIN_ATTEMPTS}+ question drill in ${getTierLabel(tier)} (last run: ${accuracy}%).`,
        ctaTier: null,
        ctaLabel: "",
      };
    }

    if (rankInfo && !rankInfo.isMaxRank) {
      return {
        headline: `Next goal: ${rankInfo.xpToNextRank} XP to Level ${rankInfo.level + 1}`,
        detail: `Keep your streak alive to earn bonus XP and climb the rank ladder.`,
        ctaTier: null,
        ctaLabel: "",
      };
    }

    return {
      headline: "Next goal: Keep your mastery sharp",
      detail: `Replay ${getTierLabel(tier)} for a 100% streak or switch operations.`,
      ctaTier: null,
      ctaLabel: "",
    };
  }

  const api = {
    MODE_TIERS,
    TIER_LABELS,
    BAND_LABELS,
    MASTERY_ACCURACY_PCT,
    MASTERY_MIN_ATTEMPTS,
    RANK_LADDER,
    COMBO_TIERS,
    PRACTICE_ACHIEVEMENTS,
    getModeTiers,
    getTierIndex,
    getTierLabel,
    createEmptyTierRecord,
    isTierUnlocked,
    getTierMastery,
    evaluateSessionUnlock,
    calculateAnswerXp,
    getRankInfo,
    getComboInfo,
    scoreFactDifficulty,
    createAdaptiveState,
    stepAdaptiveState,
    pickNextAdaptiveProblem,
    evaluateAchievements,
    buildNextGoalCue,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (typeof window !== "undefined") {
    window.PracticeProgression = api;
  }
})();
