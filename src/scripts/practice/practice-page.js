// src/scripts/practice/practice-page.js — interactive arithmetic drill UI controller.
(function () {
  "use strict";

  const elements = {};
  const state = {
    mode: "add-sub",
    tier: "within-10",
    count: 10,
    deck: [],
    problems: [],
    recentKeys: new Set(),
    adaptive: null,
    index: 0,
    correct: 0,
    streak: 0,
    bestStreak: 0,
    sessionXp: 0,
    startRankLevel: 1,
    results: [],
    startedAt: 0,
    lastAnswerAt: 0,
    active: false,
    pendingNextTier: null,
    advanceTimer: null,
    toastTimers: new Set(),
  };

  function byId(id) {
    return document.getElementById(id);
  }

  function cacheElements() {
    Object.assign(elements, {
      setup: byId("practice-setup"),
      drill: byId("practice-drill"),
      recap: byId("practice-recap"),
      rankBar: byId("practice-rank-bar"),
      rankTitle: byId("practice-rank-title"),
      rankXp: byId("practice-rank-xp"),
      rankFill: byId("practice-rank-fill"),
      tierLadder: byId("practice-tier-ladder"),
      question: byId("practice-question"),
      answer: byId("practice-answer"),
      form: byId("practice-answer-form"),
      submit: byId("practice-submit"),
      feedback: byId("practice-feedback"),
      adaptiveNote: byId("practice-adaptive-note"),
      combo: byId("practice-combo"),
      adaptiveBadge: byId("practice-adaptive-badge"),
      sessionXp: byId("practice-session-xp"),
      progressLabel: byId("practice-progress-label"),
      scoreLabel: byId("practice-score-label"),
      progressFill: byId("practice-progress-fill"),
      recapTitle: byId("practice-recap-title"),
      recapGrid: byId("practice-recap-grid"),
      unlockBanner: byId("practice-unlock-celebration"),
      unlockTitle: byId("practice-unlock-title"),
      unlockCopy: byId("practice-unlock-copy"),
      tryNextTier: byId("practice-try-next-tier"),
      nextGoalHeadline: byId("practice-next-goal-headline"),
      nextGoalDetail: byId("practice-next-goal-detail"),
      toastRegion: byId("practice-toast-region"),
      tier: byId("practice-tier"),
      count: byId("practice-count"),
      start: byId("practice-start"),
      retry: byId("practice-retry"),
      changeSetup: byId("practice-change-setup"),
      modeButtons: Array.from(document.querySelectorAll(".practice-mode-switch [data-mode]")),
    });
  }

  function problemsApi() {
    return window.PracticeProblems;
  }

  function progressionApi() {
    return window.PracticeProgression;
  }

  function getModeTierMap(mode) {
    const summary = window.PlayerStorage?.getPracticeSummary?.();
    return summary?.modes?.[mode]?.tiers || {};
  }

  function getStoredPracticeXp() {
    return Number(window.PlayerStorage?.getPracticeSummary?.()?.xp) || 0;
  }

  function getStoredAchievements() {
    const list = window.PlayerStorage?.getPracticeSummary?.()?.achievements;
    return Array.isArray(list) ? list : [];
  }

  function playCue(methodName, ...args) {
    const audio = window.CyberpunkInteractionAudio;
    if (audio && typeof audio[methodName] === "function") {
      try {
        audio[methodName](...args);
      } catch {
        // Audio is best-effort only.
      }
    }
  }

  function showToast(icon, title, detail, tone = "info") {
    if (!elements.toastRegion) return;
    const toast = document.createElement("div");
    toast.className = `practice-toast practice-toast--${tone}`;
    toast.setAttribute("data-testid", "practice-toast");
    toast.setAttribute("role", "status");

    const iconEl = document.createElement("span");
    iconEl.className = "practice-toast-icon";
    iconEl.textContent = icon;
    iconEl.setAttribute("aria-hidden", "true");

    const copy = document.createElement("div");
    copy.className = "practice-toast-copy";
    const strong = document.createElement("strong");
    strong.textContent = title;
    copy.appendChild(strong);
    if (detail) {
      const sub = document.createElement("span");
      sub.textContent = detail;
      copy.appendChild(sub);
    }

    toast.append(iconEl, copy);
    elements.toastRegion.appendChild(toast);

    const timerId = window.setTimeout(() => {
      state.toastTimers.delete(timerId);
      toast.remove();
    }, 3200);
    state.toastTimers.add(timerId);
  }

  function renderRankBar() {
    const prog = progressionApi();
    if (!prog || !elements.rankTitle || !elements.rankXp || !elements.rankFill) return;
    const xp = getStoredPracticeXp();
    const badges = getStoredAchievements().length;
    const info = prog.getRankInfo(xp);
    elements.rankTitle.textContent = `Lv. ${info.level} · ${info.rank}`;
    elements.rankXp.textContent = info.isMaxRank
      ? `${info.xp} XP · Max rank · ${badges} badge${badges === 1 ? "" : "s"}`
      : `${info.xp} XP · ${info.xpToNextRank} to Lv. ${info.level + 1} · ${badges} badge${badges === 1 ? "" : "s"}`;
    elements.rankFill.style.transform = `scaleX(${info.progressPct / 100})`;
  }

  function renderTierLadder() {
    const api = problemsApi();
    const prog = progressionApi();
    if (!api || !elements.tierLadder) return;

    const tiers = api.MODES[state.mode].tiers;
    const tierMap = getModeTierMap(state.mode);
    elements.tierLadder.replaceChildren();

    tiers.forEach((tier, index) => {
      const unlocked = prog ? prog.isTierUnlocked(state.mode, tier, tierMap) : true;
      const mastery = prog ? prog.getTierMastery(state.mode, tier, tierMap) : null;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `practice-tier-chip${tier === state.tier ? " is-active" : ""}${unlocked ? "" : " is-locked"}`;
      btn.dataset.tier = tier;
      btn.disabled = !unlocked;
      btn.setAttribute("aria-pressed", String(tier === state.tier));
      btn.setAttribute("data-testid", `practice-tier-${tier}`);

      const title = document.createElement("span");
      title.className = "practice-tier-chip-title";
      title.textContent = `${unlocked ? (mastery?.mastered ? "★ " : "") : "🔒 "}${api.TIER_LABELS[tier] || tier}`;

      const meta = document.createElement("span");
      meta.className = "practice-tier-chip-meta";
      if (!unlocked) {
        const prevLabel = api.TIER_LABELS[tiers[index - 1]] || "previous tier";
        meta.textContent = `80% on ${prevLabel}`;
      } else if (mastery && mastery.attempts > 0) {
        meta.textContent = `${mastery.accuracy}% · ${mastery.attempts} tries`;
      } else {
        meta.textContent = "Ready";
      }

      btn.append(title, meta);
      btn.addEventListener("click", () => {
        if (!unlocked) return;
        state.tier = tier;
        syncTierOptions();
        playCue("playUiButton");
      });
      elements.tierLadder.appendChild(btn);
    });
  }

  function syncTierOptions() {
    const api = problemsApi();
    const prog = progressionApi();
    if (!api || !elements.tier) return;
    const tiers = api.MODES[state.mode].tiers;
    const tierMap = getModeTierMap(state.mode);
    state.tier = api.normalizeTier(state.mode, state.tier);
    if (prog && !prog.isTierUnlocked(state.mode, state.tier, tierMap)) {
      state.tier = tiers[0];
    }

    elements.tier.textContent = "";
    tiers.forEach((tier, index) => {
      const unlocked = prog ? prog.isTierUnlocked(state.mode, tier, tierMap) : true;
      const option = document.createElement("option");
      option.value = tier;
      option.disabled = !unlocked;
      const baseLabel = api.TIER_LABELS[tier] || tier;
      if (unlocked) {
        option.textContent = baseLabel;
      } else {
        const prevLabel = api.TIER_LABELS[tiers[index - 1]] || "previous";
        option.textContent = `${baseLabel} (locked — 80% on ${prevLabel})`;
      }
      elements.tier.appendChild(option);
    });
    elements.tier.value = state.tier;
    renderTierLadder();
  }

  function selectMode(mode) {
    const api = problemsApi();
    if (!api || !api.MODES[mode]) return;
    state.mode = mode;
    elements.modeButtons.forEach((button) => {
      const isActive = button.dataset.mode === mode;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-pressed", String(isActive));
    });
    syncTierOptions();
    playCue("playUiButton");
  }

  function setFeedback(message, tone) {
    elements.feedback.textContent = message;
    elements.feedback.dataset.tone = tone || "neutral";
  }

  function clearAdaptiveNote() {
    if (!elements.adaptiveNote) return;
    elements.adaptiveNote.hidden = true;
    elements.adaptiveNote.textContent = "";
    delete elements.adaptiveNote.dataset.shift;
  }

  function updateDrillHud() {
    const prog = progressionApi();
    if (elements.combo) {
      const combo = prog ? prog.getComboInfo(state.streak) : { streak: state.streak, multiplier: 1, label: "" };
      elements.combo.textContent =
        combo.label
          ? `Streak ${combo.streak} · ${combo.multiplier}x ${combo.label}`
          : `Streak ${combo.streak}`;
      elements.combo.dataset.level = combo.level || "normal";
    }
    if (elements.adaptiveBadge && prog) {
      const bandLabel = prog.BAND_LABELS[state.adaptive?.band ?? 1] || "Core";
      elements.adaptiveBadge.textContent = `Pace: ${bandLabel}`;
      elements.adaptiveBadge.dataset.band = String(state.adaptive?.band ?? 1);
    }
    if (elements.sessionXp) {
      elements.sessionXp.textContent = `+${state.sessionXp} XP`;
    }
  }

  function pickCurrentProblem() {
    const prog = progressionApi();
    if (prog && state.deck.length > 0 && state.adaptive) {
      const problem = prog.pickNextAdaptiveProblem(state.deck, state.adaptive, state.recentKeys);
      if (problem) {
        state.recentKeys.add(problem.key);
        if (state.recentKeys.size > Math.max(8, Math.floor(state.deck.length * 0.7))) {
          const oldest = state.recentKeys.values().next().value;
          if (oldest) state.recentKeys.delete(oldest);
        }
        return problem;
      }
    }
    return state.problems[state.index] || null;
  }

  function triggerPulseClass(el, className) {
    if (!el) return;
    el.classList.remove("is-correct-pop", "is-wrong-shake");
    void el.offsetWidth;
    el.classList.add(className);
  }

  function renderQuestion() {
    if (state.index >= state.count) return finishDrill();
    const problem = pickCurrentProblem();
    if (!problem) return finishDrill();
    state.problems[state.index] = problem;
    state.lastAnswerAt = Date.now();
    state.active = true;
    elements.question.textContent = problem.prompt;
    elements.question.classList.remove("is-correct-pop", "is-wrong-shake");
    elements.progressLabel.textContent = `Question ${state.index + 1} of ${state.count}`;
    elements.scoreLabel.textContent = `${state.correct} correct`;
    elements.progressFill.style.transform = `scaleX(${state.index / state.count})`;
    elements.answer.value = "";
    elements.submit.disabled = false;
    setFeedback("", "neutral");
    if (!state.adaptive?.lastShift) {
      clearAdaptiveNote();
    }
    updateDrillHud();
    elements.answer.focus({ preventScroll: true });
  }

  function startDrill(overrideTier) {
    if (state.advanceTimer) {
      clearTimeout(state.advanceTimer);
      state.advanceTimer = null;
    }
    const api = problemsApi();
    const prog = progressionApi();
    if (!api) return;

    const chosenTier = typeof overrideTier === "string" ? overrideTier : elements.tier.value;
    state.tier = api.normalizeTier(state.mode, chosenTier);
    const tierMap = getModeTierMap(state.mode);
    if (prog && !prog.isTierUnlocked(state.mode, state.tier, tierMap)) {
      state.tier = api.MODES[state.mode].tiers[0];
    }

    if (elements.answer) {
      const answerInputMode = state.tier === "integers" ? "text" : "numeric";
      elements.answer.inputMode = answerInputMode;
      elements.answer.setAttribute?.("inputmode", answerInputMode);
    }

    state.count = Math.max(1, Number(elements.count.value) || 10);
    state.deck = api.buildDeck(state.mode, state.tier);
    state.problems = prog
      ? new Array(state.count)
      : api.createSession({ mode: state.mode, tier: state.tier, count: state.count });
    state.recentKeys = new Set();
    state.adaptive = prog ? prog.createAdaptiveState(state.mode, state.tier) : null;
    state.index = 0;
    state.correct = 0;
    state.streak = 0;
    state.bestStreak = 0;
    state.sessionXp = 0;
    state.startRankLevel = prog ? prog.getRankInfo(getStoredPracticeXp()).level : 1;
    state.results = [];
    state.startedAt = Date.now();
    state.pendingNextTier = null;

    clearAdaptiveNote();

    elements.setup.hidden = true;
    elements.recap.hidden = true;
    elements.drill.hidden = false;
    playCue("playStartButton");
    renderQuestion();
  }

  function showSetup() {
    if (state.advanceTimer) {
      clearTimeout(state.advanceTimer);
      state.advanceTimer = null;
    }
    state.active = false;
    renderRankBar();
    syncTierOptions();
    elements.drill.hidden = true;
    elements.recap.hidden = true;
    elements.setup.hidden = false;
    elements.start.focus({ preventScroll: true });
  }

  function addRecapItem(label, value) {
    const row = document.createElement("div");
    const term = document.createElement("dt");
    const detail = document.createElement("dd");
    term.textContent = label;
    detail.textContent = value;
    row.append(term, detail);
    elements.recapGrid.appendChild(row);
  }

  function finishDrill() {
    state.active = false;
    const prog = progressionApi();
    const api = problemsApi();
    const durationMs = Math.max(0, Date.now() - state.startedAt);
    const questions = state.results.length;
    const accuracy = questions ? Math.round((state.correct / questions) * 100) : 0;

    const priorTierMap = getModeTierMap(state.mode);
    const unlockResult = prog
      ? prog.evaluateSessionUnlock(state.mode, state.tier, state.correct, questions, priorTierMap)
      : { unlockedTier: null, accuracy };
    const totalXp = getStoredPracticeXp();
    const rankInfo = prog ? prog.getRankInfo(totalXp) : { level: 1, rank: "Initiate", isMaxRank: false, xpToNextRank: 100 };
    const rankedUp = rankInfo.level > state.startRankLevel;

    const ownedAchievements = getStoredAchievements();
    const newlyUnlocked = prog
      ? prog.evaluateAchievements(
          {
            sessionCompleted: true,
            bestStreak: state.bestStreak,
            sessionQuestions: questions,
            sessionCorrect: state.correct,
            unlockedTier: unlockResult.unlockedTier,
            rankLevel: rankInfo.level,
          },
          ownedAchievements,
        )
      : [];

    window.PlayerStorage?.recordPracticeSession?.({
      mode: state.mode,
      tier: state.tier,
      questions,
      correct: state.correct,
      xpEarned: state.sessionXp,
      durationMs,
      startedAt: state.startedAt,
      endedAt: Date.now(),
      unlockedTier: unlockResult.unlockedTier,
      newAchievements: newlyUnlocked.map((item) => item.id),
    });

    if (unlockResult.unlockedTier) {
      playCue("playRowCompleteCue", 2);
      showToast(
        "🔓",
        `Unlocked ${api?.TIER_LABELS[unlockResult.unlockedTier] || unlockResult.unlockedTier}!`,
        "Ready to launch from your recap or tier ladder.",
        "unlock",
      );
    } else if (rankedUp) {
      playCue("playLineCompleted", 2);
    }
    newlyUnlocked.forEach((ach) => {
      showToast(ach.icon, ach.name, ach.description, "achievement");
    });

    if (elements.unlockBanner && elements.unlockTitle && elements.unlockCopy && elements.tryNextTier) {
      if (unlockResult.unlockedTier) {
        const nextLabel = api?.TIER_LABELS[unlockResult.unlockedTier] || unlockResult.unlockedTier;
        state.pendingNextTier = unlockResult.unlockedTier;
        elements.unlockBanner.hidden = false;
        elements.unlockTitle.textContent = `🎉 New tier unlocked: ${nextLabel}`;
        elements.unlockCopy.textContent = `You scored ${accuracy}% on ${api?.TIER_LABELS[state.tier] || state.tier}.`;
        elements.tryNextTier.hidden = false;
        elements.tryNextTier.textContent = `Try ${nextLabel} →`;
      } else if (rankedUp) {
        state.pendingNextTier = null;
        elements.unlockBanner.hidden = false;
        elements.unlockTitle.textContent = `🏅 Rank up: Lv. ${rankInfo.level} ${rankInfo.rank}`;
        elements.unlockCopy.textContent = `You earned +${state.sessionXp} XP this drill.`;
        elements.tryNextTier.hidden = true;
      } else {
        state.pendingNextTier = null;
        elements.unlockBanner.hidden = true;
        elements.tryNextTier.hidden = true;
      }
    }

    if (elements.recapTitle) {
      elements.recapTitle.textContent =
        accuracy === 100 ? "Flawless run!" : accuracy >= 80 ? "Strong work!" : "Good warm-up.";
    }

    elements.drill.hidden = true;
    elements.recap.hidden = false;
    elements.recapGrid.textContent = "";
    addRecapItem("Correct", `${state.correct} / ${questions}`);
    addRecapItem("Accuracy", `${accuracy}%`);
    addRecapItem("Best streak", String(state.bestStreak));
    addRecapItem("XP earned", `+${state.sessionXp}`);
    addRecapItem("Rank", `Lv. ${rankInfo.level} ${rankInfo.rank}`);
    addRecapItem("Duration", `${Math.round(durationMs / 1000)}s`);

    if (prog && elements.nextGoalHeadline && elements.nextGoalDetail) {
      const updatedTierMap = getModeTierMap(state.mode);
      const cue = prog.buildNextGoalCue({
        mode: state.mode,
        tier: state.tier,
        sessionCorrect: state.correct,
        sessionQuestions: questions,
        tierMap: updatedTierMap,
        unlockedNextTier: unlockResult.unlockedTier,
        rankInfo,
      });
      elements.nextGoalHeadline.textContent = cue.headline;
      elements.nextGoalDetail.textContent = cue.detail;
    }

    renderRankBar();
    syncTierOptions();
    (state.pendingNextTier && elements.tryNextTier ? elements.tryNextTier : elements.retry).focus({
      preventScroll: true,
    });
  }

  function advance() {
    state.advanceTimer = null;
    state.index += 1;
    if (state.index >= state.count) {
      finishDrill();
    } else {
      renderQuestion();
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (!state.active || state.advanceTimer) return;

    const problem = state.problems[state.index];
    if (!problem) return;
    const rawValue = String(elements.answer.value ?? "").trim();
    if (!rawValue) {
      setFeedback("Enter a number to check your answer.", "neutral");
      elements.answer.focus({ preventScroll: true });
      return;
    }

    const api = problemsApi();
    const prog = progressionApi();
    const result = api.checkAnswer(problem, rawValue);
    const responseMs = Math.max(0, Date.now() - state.lastAnswerAt);
    const tierIndex = prog ? prog.getTierIndex(state.mode, state.tier) : 0;

    let xpEarned;
    if (result.correct) {
      state.correct += 1;
      state.streak += 1;
      state.bestStreak = Math.max(state.bestStreak, state.streak);
      xpEarned = prog
        ? prog.calculateAnswerXp({
            correct: true,
            streak: state.streak,
            tierIndex,
            responseMs,
          })
        : 10;
      setFeedback(
        `Correct! +${xpEarned} XP · ${problem.prompt.replace("= ?", `= ${problem.answer}`)}`,
        "correct",
      );
      triggerPulseClass(elements.question, "is-correct-pop");
      playCue("playSymbolReveal");
      if (state.streak === 5 || state.streak === 10) {
        showToast("🔥", `${state.streak} streak!`, "Bonus XP active.", "combo");
      }
    } else {
      state.streak = 0;
      xpEarned = prog ? prog.calculateAnswerXp({ correct: false }) : 2;
      const shown = result.value === null ? "—" : String(result.value);
      setFeedback(
        `Not quite. You entered ${shown}; answer is ${problem.answer}.`,
        "incorrect",
      );
      triggerPulseClass(elements.question, "is-wrong-shake");
    }

    state.sessionXp += xpEarned;

    if (prog && state.adaptive) {
      state.adaptive = prog.stepAdaptiveState(state.adaptive, { correct: result.correct });
      if (state.adaptive.lastShift && elements.adaptiveNote) {
        elements.adaptiveNote.textContent = state.adaptive.shiftMessage;
        elements.adaptiveNote.dataset.shift = state.adaptive.lastShift;
        elements.adaptiveNote.hidden = false;
      } else {
        clearAdaptiveNote();
      }
    }

    window.PlayerStorage?.recordPracticeAnswer?.({
      mode: state.mode,
      tier: state.tier,
      fact: problem.key,
      correct: result.correct,
      responseMs,
      xpEarned,
    });

    state.results.push({ key: problem.key, correct: result.correct, xpEarned });
    elements.scoreLabel.textContent = `${state.correct} correct`;
    elements.progressFill.style.transform = `scaleX(${(state.index + 1) / state.count})`;
    elements.submit.disabled = true;
    updateDrillHud();
    state.active = false;
    state.advanceTimer = setTimeout(advance, 500);
  }

  function cleanupTimers() {
    if (state.advanceTimer) {
      clearTimeout(state.advanceTimer);
      state.advanceTimer = null;
    }
    state.toastTimers.forEach((id) => clearTimeout(id));
    state.toastTimers.clear();
  }

  function init() {
    cacheElements();
    if (!elements.setup || !elements.drill || !elements.question || !problemsApi()) {
      return;
    }
    window.PlayerStorage?.init?.();
    renderRankBar();
    syncTierOptions();
    elements.modeButtons.forEach((button) => {
      button.addEventListener("click", () => selectMode(button.dataset.mode));
    });
    elements.tier.addEventListener("change", () => {
      state.tier = elements.tier.value;
      renderTierLadder();
    });
    elements.start.addEventListener("click", () => startDrill());
    elements.retry.addEventListener("click", () => startDrill());
    elements.changeSetup?.addEventListener("click", showSetup);
    elements.tryNextTier?.addEventListener("click", () => {
      if (state.pendingNextTier) {
        startDrill(state.pendingNextTier);
      }
    });
    elements.form.addEventListener("submit", handleSubmit);
    window.addEventListener("pagehide", cleanupTimers);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  window.PracticePage = {
    getState: () => ({
      mode: state.mode,
      tier: state.tier,
      index: state.index,
      total: state.count,
      correct: state.correct,
      streak: state.streak,
      bestStreak: state.bestStreak,
      sessionXp: state.sessionXp,
      adaptiveBand: state.adaptive?.band ?? 1,
      results: state.results.slice(),
      active: state.active,
    }),
  };
})();
