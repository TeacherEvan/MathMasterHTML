// js/player-storage.js - Local player name + level score persistence
console.log("💾 PlayerStorage loading...");

(function() {
  const STORAGE_KEY = "mathmaster_player_profile_v1";
  const helpers = window.PlayerStorageHelpers;

  if (!helpers) {
    console.error("❌ PlayerStorage helpers not loaded");
    return;
  }

  const {
    PROFILE_VERSION,
    RECENT_HISTORY_LIMIT,
    createEmptyLevelStats,
    createDefaultProfile,
    normalizePlayerName,
    normalizeLevelStats,
    normalizeRecentHistory,
    buildOverallSummary,
    migrateProfile,
    PRACTICE_MODES,
    createEmptyFactStats,
    createDefaultPracticeStats,
    normalizePracticeStats,
    normalizePracticeSession,
    buildPracticeSummary,
    sanitizeFactKey,
    normalizeDuration,
  } = helpers;

  function safeParse(json) {
    if (!json) return null;
    try {
      return JSON.parse(json);
    } catch {
      return null;
    }
  }


  const PlayerStorage = {
    STORAGE_KEY,
    PROFILE_VERSION,

    init() {
      try {
        const rawProfile = safeParse(localStorage.getItem(STORAGE_KEY));
        if (!rawProfile) {
          this._write(createDefaultProfile());
          return;
        }

        const migratedProfile = migrateProfile(rawProfile);
        if (JSON.stringify(rawProfile) !== JSON.stringify(migratedProfile)) {
          this._write(migratedProfile);
        }
      } catch (error) {
        console.warn("⚠️ Failed to initialize player profile:", error);
      }
    },

    ensurePlayerName() {
      const profile = this._read() || createDefaultProfile();
      const storedName = normalizePlayerName(profile.name);
      if (storedName) {
        return storedName;
      }

      profile.name = "Player";
      profile.updatedAt = Date.now();
      this._write(profile);
      console.log('💾 No player name stored - using default name "Player"');
      return profile.name;
    },

    setPlayerName(name) {
      const profile = this._read() || createDefaultProfile();
      const normalizedName = normalizePlayerName(name) || "Player";

      profile.name = normalizedName;
      profile.updatedAt = Date.now();
      this._write(profile);

      return normalizedName;
    },

    getProfile() {
      return this._read();
    },

    getLevelStats(levelKey) {
      const profile = this._read() || createDefaultProfile();
      return profile.levels[levelKey]
        ? normalizeLevelStats(profile.levels[levelKey])
        : createEmptyLevelStats();
    },

    getScoreboardSummary(levelKey) {
      const profile = this._read() || createDefaultProfile();
      return {
        profile,
        level: this.getLevelStats(levelKey),
        recentHistory: normalizeRecentHistory(profile.recentHistory),
        overall:
          profile.overall && typeof profile.overall === "object"
            ? profile.overall
            : buildOverallSummary(profile.levels || {}),
      };
    },

    recordProblemResult(levelKey, problemScore) {
      const profile = this._read() || createDefaultProfile();
      const safeScore = Math.max(0, Number(problemScore) || 0);
      const level = profile.levels[levelKey]
        ? normalizeLevelStats(profile.levels[levelKey])
        : createEmptyLevelStats();

      level.totalScore += safeScore;
      level.lastProblemScore = safeScore;
      level.bestProblemScore = Math.max(level.bestProblemScore, safeScore);
      level.problemsCompleted += 1;
      level.lastPlayed = Date.now();

      profile.levels[levelKey] = level;
      profile.recentHistory = [
        {
          levelKey,
          score: safeScore,
          completedAt: level.lastPlayed,
        },
        ...normalizeRecentHistory(profile.recentHistory),
      ].slice(0, RECENT_HISTORY_LIMIT);
      profile.overall = buildOverallSummary(profile.levels);
      profile.updatedAt = Date.now();
      this._write(profile);

      return level;
    },

    recordStreak() {
      const profile = this._read() || createDefaultProfile();
      const today = new Date().toISOString().split("T")[0];
      const MS_PER_DAY = 24 * 60 * 60 * 1000;

      function isYesterday(dateStr) {
        const d1 = new Date(dateStr);
        const d2 = new Date(today);
        const diff = Math.floor((d2 - d1) / MS_PER_DAY);
        return diff === 1;
      }

      let newCount = 1;
      const lastPlayed = profile.streak?.lastPlayed;
      if (lastPlayed) {
        if (lastPlayed === today) {
          return profile.streak.count;
        } else if (isYesterday(lastPlayed)) {
          newCount = (profile.streak.count || 0) + 1;
        } else {
          newCount = 1;
        }
      }

      profile.streak = { count: newCount, lastPlayed: today };
      profile.updatedAt = Date.now();
      this._write(profile);
      return newCount;
    },

    getStreak() {
      const profile = this._read() || createDefaultProfile();
      return profile.streak || { count: 0, lastPlayed: null };
    },

    getDailyChallenge() {
      const profile = this._read() || createDefaultProfile();
      return profile.dailyChallenge || { date: null, completed: false, completedScore: 0 };
    },

    setDailyChallengeCompleted(score) {
      const profile = this._read() || createDefaultProfile();
      const today = new Date().toISOString().split("T")[0];
      profile.dailyChallenge = {
        date: today,
        completed: true,
        completedScore: Math.max(0, Number(score) || 0),
      };
      profile.updatedAt = Date.now();
      this._write(profile);
    },

    isDailyChallengeAvailable() {
      const profile = this._read() || createDefaultProfile();
      const today = new Date().toISOString().split("T")[0];
      const dc = profile.dailyChallenge;
      return !dc.completed || dc.date !== today;
    },

    getPracticeStats(mode) {
      const profile = this._read() || createDefaultProfile();
      const practice = normalizePracticeStats(profile.practice);
      if (mode && PRACTICE_MODES.includes(mode)) {
        return {
          ...practice.modes[mode],
          facts: { ...practice.modes[mode].facts },
          tiers: { ...practice.modes[mode].tiers },
        };
      }
      return practice;
    },

    getPracticeSummary() {
      const profile = this._read() || createDefaultProfile();
      return buildPracticeSummary(profile.practice);
    },

    recordPracticeAnswer(options = {}) {
      const mode = PRACTICE_MODES.includes(options.mode) ? options.mode : null;
      if (!mode) return null;

      const profile = this._read() || createDefaultProfile();
      const practice = normalizePracticeStats(profile.practice);
      const stats = practice.modes[mode];
      const factKey = sanitizeFactKey(options.fact);
      const isCorrect = Boolean(options.correct);
      const responseMs = normalizeDuration(options.responseMs);
      const tier = typeof options.tier === "string" ? options.tier : null;
      const xpEarned = Math.max(0, Math.floor(Number(options.xpEarned) || 0));
      const now = Date.now();

      stats.attempts += 1;
      if (isCorrect) {
        stats.correct += 1;
        stats.currentStreak += 1;
        stats.bestStreak = Math.max(stats.bestStreak, stats.currentStreak);
      } else {
        stats.currentStreak = 0;
      }
      stats.lastPlayed = now;
      if (xpEarned > 0) {
        practice.xp = Math.max(0, Number(practice.xp) || 0) + xpEarned;
      }

      if (tier && stats.tiers && Object.hasOwn(stats.tiers, tier)) {
        const tierEntry = stats.tiers[tier];
        tierEntry.attempts += 1;
        if (isCorrect) tierEntry.correct += 1;
      }

      if (factKey) {
        const fact = stats.facts[factKey] || createEmptyFactStats();
        const previousCount = fact.attempts;
        fact.attempts += 1;
        if (isCorrect) fact.correct += 1;
        fact.lastSeen = now;
        fact.avgMs = Math.round(
          (fact.avgMs * previousCount + responseMs) / fact.attempts,
        );
        stats.facts[factKey] = fact;
      }

      profile.practice = practice;
      profile.updatedAt = now;
      this._write(profile);
      return this.getPracticeSummary().modes[mode];
    },

    recordPracticeSession(session = {}) {
      const profile = this._read() || createDefaultProfile();
      const practice = normalizePracticeStats(profile.practice);
      const now = Date.now();
      const normalized = normalizePracticeSession({
        ...session,
        startedAt: session.startedAt || now,
        endedAt: session.endedAt || now,
      });
      if (!normalized) return null;

      const modeStats = practice.modes[normalized.mode];
      if (normalized.tier && modeStats?.tiers && Object.hasOwn(modeStats.tiers, normalized.tier)) {
        const tierEntry = modeStats.tiers[normalized.tier];
        const sessionAccuracy = normalized.questions > 0
          ? Math.round((normalized.correct / normalized.questions) * 100)
          : 0;
        if (
          sessionAccuracy > tierEntry.bestSessionAccuracy ||
          (sessionAccuracy === tierEntry.bestSessionAccuracy &&
            normalized.questions > tierEntry.bestSessionQuestions)
        ) {
          tierEntry.bestSessionAccuracy = sessionAccuracy;
          tierEntry.bestSessionQuestions = normalized.questions;
        }
      }

      if (
        typeof session.unlockedTier === "string" &&
        modeStats?.tiers &&
        Object.hasOwn(modeStats.tiers, session.unlockedTier)
      ) {
        modeStats.tiers[session.unlockedTier].unlocked = true;
      }

      if (Array.isArray(session.newAchievements) && session.newAchievements.length > 0) {
        const existing = new Set(practice.achievements || []);
        session.newAchievements.forEach((id) => {
          if (typeof id === "string" && id.trim()) existing.add(id.trim());
        });
        practice.achievements = Array.from(existing);
      }

      practice.sessions = [normalized, ...practice.sessions].slice(
        0,
        helpers.MAX_PRACTICE_SESSIONS,
      );
      profile.practice = practice;
      profile.updatedAt = now;
      this._write(profile);
      return normalized;
    },

    resetPracticeStats() {
      const profile = this._read() || createDefaultProfile();
      profile.practice = createDefaultPracticeStats();
      profile.updatedAt = Date.now();
      this._write(profile);
      return this.getPracticeSummary();
    },

    resetProfile() {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch (error) {
        console.warn("⚠️ Failed to reset player profile from storage:", error);
        return;
      }
      this.init();
    },

    _read() {
      try {
        const storedProfile = safeParse(localStorage.getItem(STORAGE_KEY));
        if (!storedProfile) {
          return null;
        }
        return migrateProfile(storedProfile);
      } catch (error) {
        console.warn("⚠️ Failed to read player profile from storage:", error);
        return null;
      }
    },

    _write(profile) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
      } catch (error) {
        console.warn("⚠️ Failed to write player profile to storage:", error);
      }
    },
  };

  window.PlayerStorage = PlayerStorage;
  console.log("✅ PlayerStorage loaded");
})();
