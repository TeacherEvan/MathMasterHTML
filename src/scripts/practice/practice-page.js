// src/scripts/practice/practice-page.js — arithmetic drill UI controller.
(function () {
  "use strict";

  const elements = {};
  const state = {
    mode: "add-sub",
    tier: "within-10",
    count: 10,
    problems: [],
    index: 0,
    correct: 0,
    streak: 0,
    bestStreak: 0,
    results: [],
    startedAt: 0,
    lastAnswerAt: 0,
    active: false,
    advanceTimer: null,
  };

  function byId(id) {
    return document.getElementById(id);
  }

  function cacheElements() {
    Object.assign(elements, {
      setup: byId("practice-setup"),
      drill: byId("practice-drill"),
      recap: byId("practice-recap"),
      question: byId("practice-question"),
      answer: byId("practice-answer"),
      form: byId("practice-answer-form"),
      submit: byId("practice-submit"),
      feedback: byId("practice-feedback"),
      progressLabel: byId("practice-progress-label"),
      scoreLabel: byId("practice-score-label"),
      progressFill: byId("practice-progress-fill"),
      recapGrid: byId("practice-recap-grid"),
      tier: byId("practice-tier"),
      count: byId("practice-count"),
      start: byId("practice-start"),
      retry: byId("practice-retry"),
      modeButtons: Array.from(document.querySelectorAll(".practice-mode-switch [data-mode]")),
    });
  }

  function problemsApi() {
    return window.PracticeProblems;
  }

  function syncTierOptions() {
    const api = problemsApi();
    if (!api || !elements.tier) return;
    const tiers = api.MODES[state.mode].tiers;
    state.tier = api.normalizeTier(state.mode, state.tier);
    elements.tier.textContent = "";
    tiers.forEach((tier) => {
      const option = document.createElement("option");
      option.value = tier;
      option.textContent = api.TIER_LABELS[tier] || tier;
      elements.tier.appendChild(option);
    });
    elements.tier.value = state.tier;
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
  }

  function setFeedback(message, tone) {
    elements.feedback.textContent = message;
    elements.feedback.dataset.tone = tone || "neutral";
  }

  function renderQuestion() {
    const problem = state.problems[state.index];
    if (!problem) return finishDrill();
    state.lastAnswerAt = Date.now();
    state.active = true;
    elements.question.textContent = problem.prompt;
    elements.progressLabel.textContent = `Question ${state.index + 1} of ${state.problems.length}`;
    elements.scoreLabel.textContent = `${state.correct} correct`;
    elements.progressFill.style.transform = `scaleX(${state.index / state.problems.length})`;
    elements.answer.value = "";
    elements.submit.disabled = false;
    setFeedback("", "neutral");
    elements.answer.focus({ preventScroll: true });
  }

  function startDrill() {
    if (state.advanceTimer) {
      clearTimeout(state.advanceTimer);
      state.advanceTimer = null;
    }
    const api = problemsApi();
    if (!api) return;
    state.tier = api.normalizeTier(state.mode, elements.tier.value);
    state.count = Math.max(1, Number(elements.count.value) || 10);
    state.problems = api.createSession({
      mode: state.mode,
      tier: state.tier,
      count: state.count,
    });
    state.index = 0;
    state.correct = 0;
    state.streak = 0;
    state.bestStreak = 0;
    state.results = [];
    state.startedAt = Date.now();
    elements.setup.hidden = true;
    elements.recap.hidden = true;
    elements.drill.hidden = false;
    renderQuestion();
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
    const durationMs = Math.max(0, Date.now() - state.startedAt);
    const questions = state.results.length;
    const accuracy = questions
      ? Math.round((state.correct / questions) * 100)
      : 0;

    window.PlayerStorage?.recordPracticeSession?.({
      mode: state.mode,
      questions,
      correct: state.correct,
      durationMs,
      startedAt: state.startedAt,
      endedAt: Date.now(),
    });

    elements.drill.hidden = true;
    elements.recap.hidden = false;
    elements.recapGrid.textContent = "";
    addRecapItem("Correct", `${state.correct} / ${questions}`);
    addRecapItem("Accuracy", `${accuracy}%`);
    addRecapItem("Best streak", String(state.bestStreak));
    addRecapItem("Duration", `${Math.round(durationMs / 1000)}s`);
    elements.retry.focus({ preventScroll: true });
  }

  function advance() {
    state.advanceTimer = null;
    state.index += 1;
    if (state.index >= state.problems.length) {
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
    const result = api.checkAnswer(problem, rawValue);
    const responseMs = Math.max(0, Date.now() - state.lastAnswerAt);

    window.PlayerStorage?.recordPracticeAnswer?.({
      mode: state.mode,
      fact: problem.key,
      correct: result.correct,
      responseMs,
    });

    if (result.correct) {
      state.correct += 1;
      state.streak += 1;
      state.bestStreak = Math.max(state.bestStreak, state.streak);
      setFeedback(`Correct. ${problem.prompt.replace("= ?", `= ${problem.answer}`)}`, "correct");
    } else {
      state.streak = 0;
      const shown = result.value === null ? "—" : String(result.value);
      setFeedback(`Not quite. You entered ${shown}; answer is ${problem.answer}.`, "incorrect");
    }

    state.results.push({ key: problem.key, correct: result.correct });
    elements.scoreLabel.textContent = `${state.correct} correct`;
    elements.progressFill.style.transform = `scaleX(${(state.index + 1) / state.problems.length})`;
    elements.submit.disabled = true;
    state.active = false;
    state.advanceTimer = setTimeout(advance, 500);
  }

  function init() {
    cacheElements();
    if (!elements.setup || !elements.drill || !elements.question || !problemsApi()) {
      return;
    }
    window.PlayerStorage?.init?.();
    syncTierOptions();
    elements.modeButtons.forEach((button) => {
      button.addEventListener("click", () => selectMode(button.dataset.mode));
    });
    elements.tier.addEventListener("change", () => {
      state.tier = elements.tier.value;
    });
    elements.start.addEventListener("click", startDrill);
    elements.retry.addEventListener("click", startDrill);
    elements.form.addEventListener("submit", handleSubmit);
    window.addEventListener("pagehide", () => {
      if (state.advanceTimer) {
        clearTimeout(state.advanceTimer);
        state.advanceTimer = null;
      }
    });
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
      total: state.problems.length,
      correct: state.correct,
      results: state.results.slice(),
      active: state.active,
    }),
  };
})();
