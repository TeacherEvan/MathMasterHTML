// js/player-storage.helpers.js - Player profile migration + defaults
console.log("💾 PlayerStorage helpers loading...");

(function() {
  const PROFILE_VERSION = 5;
  const LEVEL_KEYS = ["beginner", "warrior", "master"];
  const PRACTICE_MODES = ["add-sub", "mul-div"];
  const PRACTICE_TIERS_BY_MODE = {
    "add-sub": ["within-10", "within-20", "integers"],
    "mul-div": ["tables-10", "tables-12"],
  };
  const MAX_PRACTICE_ACHIEVEMENTS = 32;
  const RECENT_HISTORY_LIMIT = 25;
  const MAX_PLAYER_NAME_LENGTH = 18;
  const MAX_PRACTICE_FACTS_PER_MODE = 650;
  const MAX_PRACTICE_SESSIONS = 25;
  const MAX_RESPONSE_MS = 10 * 60 * 1000;

  function createEmptyLevelStats() {
    return {
      totalScore: 0,
      bestProblemScore: 0,
      lastProblemScore: 0,
      problemsCompleted: 0,
      lastPlayed: null,
    };
  }

  function createEmptyFactStats() {
    return { attempts: 0, correct: 0, lastSeen: null, avgMs: 0 };
  }

  function createEmptyTierStats(unlocked = false) {
    return {
      attempts: 0,
      correct: 0,
      bestSessionAccuracy: 0,
      bestSessionQuestions: 0,
      unlocked: Boolean(unlocked),
    };
  }

  function createDefaultTiersForMode(mode) {
    const tierIds = PRACTICE_TIERS_BY_MODE[mode] || [];
    const tiers = {};
    tierIds.forEach((tierId, index) => {
      tiers[tierId] = createEmptyTierStats(index === 0);
    });
    return tiers;
  }

  function createEmptyPracticeModeStats(mode = "add-sub") {
    return {
      attempts: 0,
      correct: 0,
      currentStreak: 0,
      bestStreak: 0,
      lastPlayed: null,
      facts: {},
      tiers: createDefaultTiersForMode(mode),
    };
  }

  function createDefaultPracticeStats() {
    return {
      xp: 0,
      achievements: [],
      modes: {
        "add-sub": createEmptyPracticeModeStats("add-sub"),
        "mul-div": createEmptyPracticeModeStats("mul-div"),
      },
      sessions: [],
    };
  }

  function createDefaultProfile() {
    return {
      version: PROFILE_VERSION,
      name: null,
      levels: {},
      recentHistory: [],
      overall: {
        totalScore: 0,
        problemsCompleted: 0,
        lastPlayed: null,
      },
      streak: {
        count: 0,
        lastPlayed: null,
      },
      dailyChallenge: {
        date: null,
        completed: false,
        completedScore: 0,
      },
      practice: createDefaultPracticeStats(),
      updatedAt: Date.now(),
    };
  }

  function sanitizeFactKey(value) {
    if (typeof value !== "string") return "";
    return value
      .replace(/\u2212/g, "-")
      .replace(/[^0-9+\-×÷=]/g, "")
      .slice(0, 16);
  }

  function normalizeCount(value) {
    return Math.max(0, Number(value) || 0);
  }

  function normalizeTimestamp(value) {
    return typeof value === "number" && Number.isFinite(value) && value > 0
      ? value
      : null;
  }

  function normalizeDuration(value) {
    const ms = Number(value);
    return Number.isFinite(ms) && ms > 0
      ? Math.min(Math.round(ms), MAX_RESPONSE_MS)
      : 0;
  }

  function normalizeFactStats(value) {
    const source = value && typeof value === "object" ? value : {};
    return {
      attempts: normalizeCount(source.attempts),
      correct: normalizeCount(source.correct),
      lastSeen: normalizeTimestamp(source.lastSeen),
      avgMs: normalizeDuration(source.avgMs),
    };
  }

  function normalizeTierStats(value, unlockedByDefault = false) {
    const source = value && typeof value === "object" ? value : {};
    return {
      attempts: normalizeCount(source.attempts),
      correct: Math.min(normalizeCount(source.correct), normalizeCount(source.attempts)),
      bestSessionAccuracy: Math.min(100, normalizeCount(source.bestSessionAccuracy)),
      bestSessionQuestions: normalizeCount(source.bestSessionQuestions),
      unlocked: unlockedByDefault ? true : Boolean(source.unlocked),
    };
  }

  function normalizePracticeModeStats(value, mode = "add-sub") {
    const source = value && typeof value === "object" ? value : {};
    const rawFacts = source.facts && typeof source.facts === "object" ? source.facts : {};
    const facts = {};
    Object.keys(rawFacts)
      .map((key) => ({
        key,
        factKey: sanitizeFactKey(key),
        entry: normalizeFactStats(rawFacts[key]),
      }))
      .filter((item) => item.factKey)
      .sort((a, b) => (b.entry.lastSeen || 0) - (a.entry.lastSeen || 0))
      .slice(0, MAX_PRACTICE_FACTS_PER_MODE)
      .forEach((item) => {
        facts[item.factKey] = item.entry;
      });

    const rawTiers = source.tiers && typeof source.tiers === "object" ? source.tiers : {};
    const tierIds = PRACTICE_TIERS_BY_MODE[mode] || [];
    const tiers = {};
    tierIds.forEach((tierId, index) => {
      tiers[tierId] = normalizeTierStats(rawTiers[tierId], index === 0);
    });

    return {
      ...createEmptyPracticeModeStats(mode),
      attempts: normalizeCount(source.attempts),
      correct: normalizeCount(source.correct),
      currentStreak: normalizeCount(source.currentStreak),
      bestStreak: normalizeCount(source.bestStreak),
      lastPlayed: normalizeTimestamp(source.lastPlayed),
      facts,
      tiers,
    };
  }

  function normalizePracticeSession(value) {
    const source = value && typeof value === "object" ? value : null;
    if (!source || !PRACTICE_MODES.includes(source.mode)) return null;
    const questions = normalizeCount(source.questions);
    const startedAt = normalizeTimestamp(source.startedAt);
    const endedAt = normalizeTimestamp(source.endedAt);
    if (!questions || !startedAt || !endedAt) return null;

    return {
      mode: source.mode,
      tier: typeof source.tier === "string" ? source.tier.slice(0, 24) : null,
      questions,
      correct: Math.min(normalizeCount(source.correct), questions),
      xpEarned: normalizeCount(source.xpEarned),
      durationMs: normalizeDuration(source.durationMs),
      startedAt,
      endedAt,
    };
  }

  function normalizeAchievements(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      if (typeof raw !== "string") continue;
      const id = raw.trim().slice(0, 40);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
      if (out.length >= MAX_PRACTICE_ACHIEVEMENTS) break;
    }
    return out;
  }

  function normalizePracticeStats(value) {
    const source = value && typeof value === "object" ? value : {};
    const rawModes = source.modes && typeof source.modes === "object" ? source.modes : {};
    const modes = {};
    PRACTICE_MODES.forEach((mode) => {
      modes[mode] = normalizePracticeModeStats(rawModes[mode], mode);
    });

    const sessions = Array.isArray(source.sessions)
      ? source.sessions
          .map((entry) => normalizePracticeSession(entry))
          .filter(Boolean)
          .sort((a, b) => b.endedAt - a.endedAt)
          .slice(0, MAX_PRACTICE_SESSIONS)
      : [];

    return {
      xp: normalizeCount(source.xp),
      achievements: normalizeAchievements(source.achievements),
      modes,
      sessions,
    };
  }

  function buildPracticeSummary(practice) {
    const stats = normalizePracticeStats(practice);
    const modes = {};
    let totalAttempts = 0;
    let totalCorrect = 0;

    PRACTICE_MODES.forEach((mode) => {
      const modeStats = stats.modes[mode];
      const tiers = {};
      const unlockedTiers = [];
      Object.entries(modeStats.tiers || {}).forEach(([tierId, tierEntry]) => {
        tiers[tierId] = { ...tierEntry };
        if (tierEntry.unlocked) unlockedTiers.push(tierId);
      });
      modes[mode] = {
        attempts: modeStats.attempts,
        correct: modeStats.correct,
        accuracy: modeStats.attempts
          ? Math.round((modeStats.correct / modeStats.attempts) * 100)
          : 0,
        bestStreak: modeStats.bestStreak,
        currentStreak: modeStats.currentStreak,
        lastPlayed: modeStats.lastPlayed,
        factCount: Object.keys(modeStats.facts).length,
        tiers,
        unlockedTiers,
      };
      totalAttempts += modeStats.attempts;
      totalCorrect += modeStats.correct;
    });

    return {
      xp: stats.xp,
      achievements: stats.achievements.slice(),
      modes,
      overall: {
        attempts: totalAttempts,
        correct: totalCorrect,
        accuracy: totalAttempts
          ? Math.round((totalCorrect / totalAttempts) * 100)
          : 0,
        sessions: stats.sessions.length,
        xp: stats.xp,
      },
      sessions: stats.sessions,
    };
  }

  function normalizePlayerName(value) {
    if (typeof value !== "string") {
      return "";
    }

    return value.replace(/\s+/g, " ").trim().slice(0, MAX_PLAYER_NAME_LENGTH);
  }

  function normalizeRecentHistoryEntry(entry) {
    const safeEntry = entry && typeof entry === "object" ? entry : {};
    const levelKey =
      typeof safeEntry.levelKey === "string" && safeEntry.levelKey.trim().length > 0
        ? safeEntry.levelKey.trim()
        : null;
    const completedAt =
      typeof safeEntry.completedAt === "number" && safeEntry.completedAt > 0
        ? safeEntry.completedAt
        : null;

    if (!levelKey || completedAt === null) {
      return null;
    }

    return {
      levelKey,
      score: Math.max(0, Number(safeEntry.score) || 0),
      completedAt,
    };
  }

  function normalizeRecentHistory(historyEntries) {
    if (!Array.isArray(historyEntries)) {
      return [];
    }

    return historyEntries
      .map((entry) => normalizeRecentHistoryEntry(entry))
      .filter(Boolean)
      .sort((a, b) => b.completedAt - a.completedAt)
      .slice(0, RECENT_HISTORY_LIMIT);
  }

  function normalizeLevelStats(levelStats) {
    const safeStats =
      levelStats && typeof levelStats === "object" ? levelStats : {};

    return {
      ...createEmptyLevelStats(),
      totalScore: Math.max(0, Number(safeStats.totalScore) || 0),
      bestProblemScore: Math.max(0, Number(safeStats.bestProblemScore) || 0),
      lastProblemScore: Math.max(0, Number(safeStats.lastProblemScore) || 0),
      problemsCompleted: Math.max(0, Number(safeStats.problemsCompleted) || 0),
      lastPlayed:
        typeof safeStats.lastPlayed === "number" ? safeStats.lastPlayed : null,
    };
  }

  function buildOverallSummary(levels) {
    return Object.values(levels).reduce(
      (summary, levelStats) => {
        summary.totalScore += Math.max(0, Number(levelStats.totalScore) || 0);
        summary.problemsCompleted += Math.max(
          0,
          Number(levelStats.problemsCompleted) || 0,
        );
        const lastPlayed =
          typeof levelStats.lastPlayed === "number" ? levelStats.lastPlayed : 0;
        if (lastPlayed > (summary.lastPlayed || 0)) {
          summary.lastPlayed = lastPlayed;
        }
        return summary;
      },
      {
        totalScore: 0,
        problemsCompleted: 0,
        lastPlayed: null,
      },
    );
  }

  function migrateProfile(profile) {
    const nextProfile = createDefaultProfile();
    const sourceProfile = profile && typeof profile === "object" ? profile : {};
    const sourceLevels =
      sourceProfile.levels && typeof sourceProfile.levels === "object"
        ? sourceProfile.levels
        : {};

    nextProfile.name = normalizePlayerName(sourceProfile.name) || null;

    LEVEL_KEYS.forEach((levelKey) => {
      if (sourceLevels[levelKey]) {
        nextProfile.levels[levelKey] = normalizeLevelStats(sourceLevels[levelKey]);
      }
    });

    Object.keys(sourceLevels).forEach((levelKey) => {
      if (!nextProfile.levels[levelKey]) {
        nextProfile.levels[levelKey] = normalizeLevelStats(sourceLevels[levelKey]);
      }
    });

    nextProfile.recentHistory = normalizeRecentHistory(sourceProfile.recentHistory);
    nextProfile.overall = buildOverallSummary(nextProfile.levels);

    // Migrate streak data
    if (sourceProfile.streak && typeof sourceProfile.streak === "object") {
      nextProfile.streak = {
        count: Math.max(0, Number(sourceProfile.streak.count) || 0),
        lastPlayed:
          typeof sourceProfile.streak.lastPlayed === "string"
            ? sourceProfile.streak.lastPlayed
            : null,
      };
    }

    // Migrate daily challenge data
    if (sourceProfile.dailyChallenge && typeof sourceProfile.dailyChallenge === "object") {
      nextProfile.dailyChallenge = {
        date:
          typeof sourceProfile.dailyChallenge.date === "string"
            ? sourceProfile.dailyChallenge.date
            : null,
        completed:
          typeof sourceProfile.dailyChallenge.completed === "boolean"
            ? sourceProfile.dailyChallenge.completed
            : false,
        completedScore:
          typeof sourceProfile.dailyChallenge.completedScore === "number"
            ? Math.max(0, sourceProfile.dailyChallenge.completedScore)
            : 0,
      };
    }

    // Practice stats are new in v5. Older profiles get empty, valid defaults
    // without losing their existing scores, streak, or challenge history.
    nextProfile.practice = normalizePracticeStats(sourceProfile.practice);

    nextProfile.updatedAt =
      typeof sourceProfile.updatedAt === "number"
        ? sourceProfile.updatedAt
        : Date.now();

    return nextProfile;
  }

  window.PlayerStorageHelpers = {
    PROFILE_VERSION,
    RECENT_HISTORY_LIMIT,
    MAX_PLAYER_NAME_LENGTH,
    MAX_PRACTICE_FACTS_PER_MODE,
    MAX_PRACTICE_SESSIONS,
    PRACTICE_MODES,
    PRACTICE_TIERS_BY_MODE,
    createEmptyLevelStats,
    createEmptyFactStats,
    createEmptyTierStats,
    createEmptyPracticeModeStats,
    createDefaultPracticeStats,
    createDefaultProfile,
    normalizePlayerName,
    normalizeLevelStats,
    normalizeRecentHistory,
    buildOverallSummary,
    normalizeFactStats,
    normalizePracticeModeStats,
    normalizePracticeSession,
    normalizePracticeStats,
    buildPracticeSummary,
    sanitizeFactKey,
    normalizeDuration,
    migrateProfile,
  };

  console.log("✅ PlayerStorage helpers loaded");
})();
