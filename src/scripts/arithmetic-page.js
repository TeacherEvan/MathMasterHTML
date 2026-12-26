// src/scripts/arithmetic-page.js - DOM controller for the early-learner arithmetic mode
(function () {
  "use strict";

  const Engine = window.ArithmeticEngine;
  if (!Engine) {
    console.error("ArithmeticEngine is not loaded; arithmetic mode cannot start.");
    return;
  }

  const STORAGE_KEY = Engine.STORAGE_KEY;
  const ADVANCE_DELAY_MS = 800;
  const PRAISE_LINES = [
    "Yes! You got it. 🎉",
    "Correct! Keep going. ⭐",
    "That's right! Great thinking. 💫",
    "Nice work! You make it look easy. ✨",
  ];

  const elements = {
    missions: document.getElementById("arith-missions"),
    play: document.getElementById("arith-play"),
    summary: document.getElementById("arith-summary"),
    opGrid: document.getElementById("arith-operation-grid"),
    playOp: document.getElementById("arith-play-op"),
    playStage: document.getElementById("arith-play-stage"),
    prompt: document.getElementById("arith-prompt"),
    choices: document.getElementById("arith-choices"),
    feedback: document.getElementById("arith-feedback"),
    progressDots: document.getElementById("arith-progress-dots"),
    progressText: document.getElementById("arith-progress-text"),
    summaryEmoji: document.getElementById("arith-summary-emoji"),
    summaryTitle: document.getElementById("arith-summary-title"),
    summaryStars: document.getElementById("arith-summary-stars"),
    summaryText: document.getElementById("arith-summary-text"),
    nextStage: document.getElementById("arith-next-stage"),
    replay: document.getElementById("arith-replay"),
    quit: document.getElementById("arith-quit"),
    backToMissions: document.getElementById("arith-summary-missions"),
    announcer: document.getElementById("arith-announcer"),
  };

  const state = {
    screen: "missions",
    operation: null,
    stage: null,
    session: null,
    index: 0,
    firstTryCorrect: 0,
    questionFirstTry: true,
    answeredCorrect: false,
    advanceTimer: null,
    shakeTimer: null,
    praiseIndex: 0,
    lastResult: null,
    lastFeedback: null,
  };

  // ---------------------------------------------------------------------------
  // Progress persistence (corrupted or blocked storage falls back to defaults)
  // ---------------------------------------------------------------------------
  function createDefaultProgress() {
    return { version: 1, operations: {} };
  }

  function loadProgress() {
    let raw;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      console.warn("Arithmetic progress storage is unavailable:", error?.message || error);
      return createDefaultProgress();
    }

    if (!raw) {
      return createDefaultProgress();
    }

    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || typeof parsed.operations !== "object") {
        return createDefaultProgress();
      }
      return parsed;
    } catch (error) {
      console.warn("Arithmetic progress was unreadable; starting fresh.", error?.message || error);
      return createDefaultProgress();
    }
  }

  let progress = loadProgress();

  function saveProgress() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch (error) {
      console.warn("Arithmetic progress could not be saved:", error?.message || error);
    }
  }

  function getOperationRecord(operation, stageNumber) {
    const operationProgress = progress.operations?.[operation];
    const record = operationProgress?.[String(stageNumber)];
    return record && typeof record === "object" ? record : null;
  }

  function isStageUnlocked(operation, stageNumber) {
    if (stageNumber === 1) {
      return true;
    }
    return getOperationRecord(operation, stageNumber)?.unlocked === true;
  }

  function recordSessionResult(operation, stageNumber, stars, total) {
    progress.operations = progress.operations || {};
    progress.operations[operation] = progress.operations[operation] || {};

    const key = String(stageNumber);
    const previous = progress.operations[operation][key] || { unlocked: true };
    const passed = stars >= Engine.PASS_THRESHOLD;

    progress.operations[operation][key] = {
      unlocked: true,
      best: Math.max(Number(previous.best) || 0, stars),
      attempts: (Number(previous.attempts) || 0) + 1,
      total,
      lastPlayedAt: new Date().toISOString(),
    };

    if (passed && stageNumber < Engine.STAGE_COUNT) {
      const nextKey = String(stageNumber + 1);
      const nextPrevious = progress.operations[operation][nextKey] || {};
      progress.operations[operation][nextKey] = {
        ...nextPrevious,
        unlocked: true,
        best: Number(nextPrevious.best) || 0,
      };
    }

    saveProgress();
  }

  // ---------------------------------------------------------------------------
  // DOM helpers
  // ---------------------------------------------------------------------------
  function makeElement(tag, className, text) {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (typeof text === "string") {
      node.textContent = text;
    }
    return node;
  }

  function announce(message) {
    if (elements.announcer) {
      elements.announcer.textContent = message;
    }
  }

  function clearTimers() {
    clearTimeout(state.advanceTimer);
    clearTimeout(state.shakeTimer);
    state.advanceTimer = null;
    state.shakeTimer = null;
  }

  function showScreen(screenName) {
    state.screen = screenName;
    elements.missions.hidden = screenName !== "missions";
    elements.play.hidden = screenName !== "play";
    elements.summary.hidden = screenName !== "summary";
    document.body.dataset.arithScreen = screenName;
  }

  // ---------------------------------------------------------------------------
  // Mission select
  // ---------------------------------------------------------------------------
  function renderMissions() {
    elements.opGrid.replaceChildren();

    Engine.OPERATIONS.forEach((operation) => {
      const card = makeElement("article", `arith-op-card arith-op-card--${operation.key}`);
      card.setAttribute("data-testid", `arithmetic-operation-${operation.key}`);

      const header = makeElement("header", "arith-op-header");
      const badge = makeElement("span", "arith-op-badge", operation.symbol);
      badge.setAttribute("aria-hidden", "true");
      const headingWrap = makeElement("div", "arith-op-heading");
      headingWrap.appendChild(makeElement("h2", "arith-op-name", operation.label));
      headingWrap.appendChild(makeElement("p", "arith-op-blurb", operation.blurb));
      header.append(badge, headingWrap);

      const stageList = makeElement("div", "arith-stage-list");
      stageList.setAttribute("role", "group");
      stageList.setAttribute("aria-label", `${operation.label} stages`);

      Engine.getStages(operation.key).forEach((stage) => {
        const unlocked = isStageUnlocked(operation.key, stage.number);
        const record = getOperationRecord(operation.key, stage.number);
        const button = makeElement(
          "button",
          `arith-stage-button${unlocked ? "" : " is-locked"}`,
        );
        button.type = "button";
        button.setAttribute("data-testid", `arithmetic-stage-${operation.key}-${stage.number}`);
        button.dataset.operation = operation.key;
        button.dataset.stage = String(stage.number);
        button.disabled = !unlocked;
        button.setAttribute(
          "aria-label",
          `Stage ${stage.number}: ${stage.name} — ${stage.blurb}${unlocked ? "" : " (locked, pass the earlier stage to unlock)"}`,
        );

        const topRow = makeElement("span", "arith-stage-top");
        topRow.appendChild(makeElement("span", "arith-stage-number", `Stage ${stage.number}`));
        const status = unlocked
          ? record?.best
            ? `⭐ ${record.best}/8`
            : "Start"
          : "🔒";
        topRow.appendChild(makeElement("span", "arith-stage-status", status));

        button.append(topRow, makeElement("span", "arith-stage-name", stage.name));
        button.appendChild(makeElement("span", "arith-stage-blurb", stage.blurb));

        button.addEventListener("click", () => {
          if (!button.disabled) {
            startSession(operation.key, stage.number);
          }
        });

        stageList.appendChild(button);
      });

      card.append(header, stageList);
      elements.opGrid.appendChild(card);
    });
  }

  // ---------------------------------------------------------------------------
  // Play
  // ---------------------------------------------------------------------------
  function startSession(operation, stageNumber) {
    clearTimers();
    const session = Engine.createSession(operation, stageNumber);
    const operationMeta = Engine.getOperation(operation);
    const stageMeta = Engine.getStage(operation, stageNumber);

    state.operation = operation;
    state.stage = stageNumber;
    state.session = session;
    state.index = 0;
    state.firstTryCorrect = 0;
    state.questionFirstTry = true;
    state.answeredCorrect = false;
    state.lastResult = null;
    state.lastFeedback = null;

    elements.playOp.textContent = `${operationMeta.symbol} ${operationMeta.label}`;
    elements.playStage.textContent = `Stage ${stageMeta.number} · ${stageMeta.name}`;

    showScreen("play");
    renderProgress();
    renderQuestion();
  }

  function renderProgress() {
    const total = state.session.total;
    elements.progressDots.replaceChildren();

    for (let i = 0; i < total; i++) {
      const dot = makeElement("span", "arith-dot");
      if (i < state.index) {
        dot.classList.add("is-done");
        dot.textContent = "⭐";
      } else if (i === state.index) {
        dot.classList.add("is-current");
      }
      dot.setAttribute("aria-hidden", "true");
      elements.progressDots.appendChild(dot);
    }

    elements.progressText.textContent = `Question ${Math.min(state.index + 1, total)} of ${total}`;
  }

  function currentQuestion() {
    return state.session?.questions?.[state.index] || null;
  }

  function renderQuestion() {
    const question = currentQuestion();
    if (!question) {
      return;
    }

    state.answeredCorrect = false;
    state.questionFirstTry = true;

    elements.prompt.textContent = `${question.prompt} = ?`;
    elements.choices.replaceChildren();
    elements.feedback.textContent = "";
    elements.feedback.dataset.state = "";

    question.choices.forEach((choice, choiceIndex) => {
      const button = makeElement("button", "arith-choice", String(choice));
      button.type = "button";
      button.setAttribute("data-testid", "arithmetic-choice");
      button.dataset.answer = String(choice);
      button.dataset.choiceIndex = String(choiceIndex);
      button.setAttribute("aria-label", `Answer ${choice}`);
      button.addEventListener("click", () => handleChoice(choice, button));
      elements.choices.appendChild(button);
    });

    renderProgress();
    announce(`What is ${question.prompt}?`);
  }

  function handleChoice(choice, button) {
    const question = currentQuestion();
    if (!question || state.answeredCorrect) {
      return;
    }

    if (choice === question.answer) {
      state.answeredCorrect = true;
      if (state.questionFirstTry) {
        state.firstTryCorrect++;
      }

      button.classList.add("is-correct");
      Array.from(elements.choices.children).forEach((child) => {
        child.disabled = true;
      });

      const praise = PRAISE_LINES[state.praiseIndex % PRAISE_LINES.length];
      state.praiseIndex++;
      elements.feedback.textContent = `${praise} ${question.prompt} = ${question.answer}.`;
      elements.feedback.dataset.state = "correct";
      state.lastFeedback = {
        state: "correct",
        text: elements.feedback.textContent,
        prompt: question.prompt,
        answer: question.answer,
      };
      announce(`Correct! ${question.prompt} equals ${question.answer}.`);

      if (typeof window.navigator?.vibrate === "function") {
        window.navigator.vibrate(12);
      }

      clearTimeout(state.advanceTimer);
      state.advanceTimer = setTimeout(() => {
        state.index++;
        if (state.index >= state.session.total) {
          finishSession();
        } else {
          renderQuestion();
        }
      }, ADVANCE_DELAY_MS);
      return;
    }

    state.questionFirstTry = false;
    button.classList.add("is-wrong");
    button.disabled = true;
    elements.feedback.textContent = "Not yet — try again! You can do it. 💪";
    elements.feedback.dataset.state = "wrong";
    state.lastFeedback = {
      state: "wrong",
      text: elements.feedback.textContent,
      prompt: question.prompt,
      answer: question.answer,
    };
    announce("Not quite. Try another answer.");

    const card = elements.prompt.closest(".arith-card");
    if (card) {
      card.classList.remove("is-shaking");
      void card.offsetWidth;
      card.classList.add("is-shaking");
      clearTimeout(state.shakeTimer);
      state.shakeTimer = setTimeout(() => card.classList.remove("is-shaking"), 420);
    }
  }

  // ---------------------------------------------------------------------------
  // Summary
  // ---------------------------------------------------------------------------
  function finishSession() {
    const operationMeta = Engine.getOperation(state.operation);
    const stageMeta = Engine.getStage(state.operation, state.stage);
    const total = state.session.total;
    const stars = state.firstTryCorrect;
    const passed = stars >= Engine.PASS_THRESHOLD;
    const finalStage = state.stage >= Engine.STAGE_COUNT;

    recordSessionResult(state.operation, state.stage, stars, total);
    state.lastResult = { stars, total, passed };

    elements.summaryEmoji.textContent = stars === total ? "🌟" : passed ? "🎉" : "💛";
    elements.summaryTitle.textContent =
      stars === total ? "Perfect mission!" : passed ? "Stage complete!" : "Good effort!";

    elements.summaryStars.replaceChildren();
    elements.summaryStars.setAttribute("aria-label", `${stars} of ${total} stars earned`);
    for (let i = 0; i < total; i++) {
      const star = makeElement("span", `arith-star${i < stars ? " is-earned" : ""}`, i < stars ? "⭐" : "☆");
      star.setAttribute("aria-hidden", "true");
      elements.summaryStars.appendChild(star);
    }

    let message = `${operationMeta.label} · Stage ${stageMeta.number} (${stageMeta.name}). You got ${stars} of ${total} right on the first try.`;
    if (passed && !finalStage) {
      message += ` Stage ${state.stage + 1} is unlocked!`;
    } else if (passed && finalStage) {
      message += " You finished the whole track. Amazing!";
    } else {
      message += " Try again — every round makes you stronger.";
    }
    elements.summaryText.textContent = message;

    elements.nextStage.hidden = !(passed && !finalStage);
    elements.nextStage.textContent = `Stage ${state.stage + 1} →`;

    showScreen("summary");
    announce(
      passed
        ? `Stage complete. ${stars} of ${total} right on the first try.`
        : `Good effort. ${stars} of ${total} right on the first try. Try again.`,
    );
    (elements.nextStage.hidden ? elements.replay : elements.nextStage).focus({ preventScroll: true });
  }

  function returnToMissions() {
    clearTimers();
    state.answeredCorrect = false;
    state.session = null;
    renderMissions();
    showScreen("missions");
    announce("Choose an arithmetic mission.");
  }

  // ---------------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------------
  function handleKeydown(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    if (event.key === "Escape") {
      if (state.screen === "play" || state.screen === "summary") {
        event.preventDefault();
        returnToMissions();
      }
      return;
    }

    if (state.screen !== "play" || !/^[1-9]$/.test(event.key)) {
      return;
    }

    const choiceButtons = Array.from(elements.choices.children).filter((button) => !button.disabled);
    const target = choiceButtons[Number(event.key) - 1];
    if (target) {
      event.preventDefault();
      target.click();
    }
  }

  function bindEvents() {
    elements.quit.addEventListener("click", returnToMissions);
    elements.backToMissions.addEventListener("click", returnToMissions);
    elements.replay.addEventListener("click", () => {
      if (state.operation !== null && state.stage !== null) {
        startSession(state.operation, state.stage);
      }
    });
    elements.nextStage.addEventListener("click", () => {
      if (state.operation !== null && state.stage !== null && state.stage < Engine.STAGE_COUNT) {
        startSession(state.operation, state.stage + 1);
      }
    });
    document.addEventListener("keydown", handleKeydown);
    window.addEventListener("pagehide", clearTimers);
  }

  function applyDeepLink() {
    const params = new URLSearchParams(window.location.search);
    const operation = params.get("operation");
    const stageNumber = Number(params.get("stage"));

    if (!operation || !Engine.getOperation(operation)) {
      return;
    }
    if (!Number.isInteger(stageNumber) || !Engine.getStage(operation, stageNumber)) {
      return;
    }
    if (!isStageUnlocked(operation, stageNumber)) {
      return;
    }
    startSession(operation, stageNumber);
  }

  function getState() {
    const question = currentQuestion();
    return {
      screen: state.screen,
      operation: state.operation,
      stage: state.stage,
      index: state.index,
      total: state.session?.total ?? 0,
      stars: state.firstTryCorrect,
      question: question ? { ...question } : null,
      lastResult: state.lastResult ? { ...state.lastResult } : null,
      lastFeedback: state.lastFeedback ? { ...state.lastFeedback } : null,
    };
  }

  function init() {
    bindEvents();
    renderMissions();
    showScreen("missions");
    applyDeepLink();
  }

  window.ArithmeticPage = {
    getState,
    startSession,
    returnToMissions,
    // Test/debug hooks
    _resetProgress: () => {
      progress = createDefaultProgress();
      saveProgress();
      renderMissions();
    },
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
