// js/game-symbol-handler.core.js - Core symbol handling logic
console.log("🔤 Game symbol handler core loading...");

(function() {
  if (!window.GameInit || !window.GameProblemManager) {
    console.error("❌ GameInit or GameProblemManager not loaded");
    return;
  }

  const { solutionContainer } = window.GameInit;
  const {
    getCachedStepSymbols,
    invalidateStepCache,
    checkProblemCompletion,
  } = window.GameProblemManager;
  const GameEvents = window.GameEvents || {
    FIRST_LINE_SOLVED: "first-line-solved",
    PROBLEM_LINE_COMPLETED: "problemLineCompleted",
    PURPLE_WORM_TRIGGERED: "purpleWormTriggered",
    SYMBOL_REVEALED: "symbolRevealed",
  };
  const DEFAULT_LINE_COMPLETION_SOURCE = "symbolClick";

  let totalCorrectAnswers = 0;
  let consecutiveWrongAnswers = 0;
  const PURPLE_WORM_THRESHOLD = 3;
  const feedbackTimers = {
    glow: null,
    screenEffect: null,
    screenEffectClass: null,
    incorrect: null,
  };

  function getFeedbackTiming() {
    const timing = window.GameConstants?.FEEDBACK_TIMING;
    return {
      glowMs: Number(timing?.GLOW_MS) || 300,
      screenEffectMs: Number(timing?.SCREEN_EFFECT_MS) || 500,
      incorrectFlashMs: Number(timing?.INCORRECT_FLASH_MS) || 400,
    };
  }

  function clearFeedbackTimers() {
    if (feedbackTimers.glow !== null) {
      clearTimeout(feedbackTimers.glow);
      feedbackTimers.glow = null;
    }
    if (feedbackTimers.screenEffect !== null) {
      clearTimeout(feedbackTimers.screenEffect);
      feedbackTimers.screenEffect = null;
    }
    if (feedbackTimers.incorrect !== null) {
      clearTimeout(feedbackTimers.incorrect);
      feedbackTimers.incorrect = null;
    }
    document.body?.classList?.remove("feedback-glow", "incorrect-flash");
    if (feedbackTimers.screenEffectClass) {
      document.body?.classList?.remove(feedbackTimers.screenEffectClass);
      feedbackTimers.screenEffectClass = null;
    }
    document.body?.style?.removeProperty?.("--feedback-glow-alpha");
  }

  function notifySymbolRevealed(targetSymbol, span) {
    document.dispatchEvent(
      new CustomEvent(GameEvents.SYMBOL_REVEALED, {
        detail: { symbol: targetSymbol, element: span },
      }),
    );
  }

  function getCurrentProblem() {
    return window.GameProblemManager?.currentProblem || null;
  }

  function getCurrentStepIndex() {
    return window.GameProblemManager?.currentSolutionStepIndex ?? 0;
  }

  function setCurrentStepIndex(value) {
    if (window.GameProblemManager) {
      window.GameProblemManager.currentSolutionStepIndex = value;
    }
  }

  function resolveLineCompletionSource(explicitSource) {
    if (typeof explicitSource === "string" && explicitSource.trim()) {
      return explicitSource.trim();
    }

    return window.GameTutorialLevel?.isH2PLevel?.()
      ? "tutorial"
      : DEFAULT_LINE_COMPLETION_SOURCE;
  }

  function handleCorrectAnswer(clickedSymbol, source) {
    const currentSolutionStepIndex = getCurrentStepIndex();
    totalCorrectAnswers++;

    consecutiveWrongAnswers = 0;

    // Haptic feedback for correct answer
    window.HapticFeedback?.HapticEvents?.correctAnswer?.();

    let comboFeedback = {
      multiplier: 1.0,
      level: "normal",
      screenEffect: null,
    };
    if (window.ComboSystem) {
      comboFeedback = window.ComboSystem.hit();
    }

    // Haptic feedback for combo milestones
    if (comboFeedback.level !== "normal") {
      window.HapticFeedback?.HapticEvents?.comboMilestone?.(
        comboFeedback.level === "legendary" ? 4 :
        comboFeedback.level === "amazing" ? 3 :
        comboFeedback.level === "great" ? 2 : 1
      );
    }

    if (totalCorrectAnswers === 1) {
      document.dispatchEvent(new Event(GameEvents.FIRST_LINE_SOLVED));
    }

    const timing = getFeedbackTiming();
    const intensity = Math.min(0.3 * comboFeedback.multiplier, 0.5);
    document.body.style?.setProperty?.("--feedback-glow-alpha", String(intensity));
    document.body.classList.add("feedback-glow");

    if (feedbackTimers.glow !== null) {
      clearTimeout(feedbackTimers.glow);
    }
    feedbackTimers.glow = setTimeout(() => {
      feedbackTimers.glow = null;
      document.body.classList.remove("feedback-glow");
      document.body.style?.removeProperty?.("--feedback-glow-alpha");
    }, timing.glowMs);

    if (comboFeedback.screenEffect) {
      if (feedbackTimers.screenEffect !== null) {
        clearTimeout(feedbackTimers.screenEffect);
      }
      if (
        feedbackTimers.screenEffectClass &&
        feedbackTimers.screenEffectClass !== comboFeedback.screenEffect
      ) {
        document.body.classList.remove(feedbackTimers.screenEffectClass);
      }
      feedbackTimers.screenEffectClass = comboFeedback.screenEffect;
      document.body.classList.add(comboFeedback.screenEffect);
      feedbackTimers.screenEffect = setTimeout(() => {
        feedbackTimers.screenEffect = null;
        if (feedbackTimers.screenEffectClass) {
          document.body.classList.remove(feedbackTimers.screenEffectClass);
          feedbackTimers.screenEffectClass = null;
        }
      }, timing.screenEffectMs);
    }

    window.GameSymbolHelpers?.revealSpecificSymbol({
      targetSymbol: clickedSymbol,
      stepIndex: currentSolutionStepIndex,
      getCachedStepSymbols,
      invalidateStepCache,
      normalizeSymbol,
      onSymbolRevealed: notifySymbolRevealed,
    });
    checkLineCompletion(resolveLineCompletionSource(source));
  }

  function handleIncorrectAnswer() {
    if (window.ComboSystem) {
      window.ComboSystem.break();
    }

    // Haptic feedback for wrong answer and combo break
    window.HapticFeedback?.HapticEvents?.wrongAnswer?.();
    window.HapticFeedback?.HapticEvents?.comboBreak?.();

    consecutiveWrongAnswers++;

    if (consecutiveWrongAnswers >= PURPLE_WORM_THRESHOLD) {
      document.dispatchEvent(
        new CustomEvent(GameEvents.PURPLE_WORM_TRIGGERED, {
          detail: { wrongAnswerCount: consecutiveWrongAnswers },
        }),
      );
      consecutiveWrongAnswers = 0;
    }

    const timing = getFeedbackTiming();
    if (feedbackTimers.incorrect !== null) {
      clearTimeout(feedbackTimers.incorrect);
    }
    document.body.classList.add("incorrect-flash");
    feedbackTimers.incorrect = setTimeout(() => {
      feedbackTimers.incorrect = null;
      document.body.classList.remove("incorrect-flash");
    }, timing.incorrectFlashMs);
  }

  function checkLineCompletion(source = DEFAULT_LINE_COMPLETION_SOURCE) {
    const currentProblem = getCurrentProblem();
    const currentSolutionStepIndex = getCurrentStepIndex();

    if (!currentProblem || !Array.isArray(currentProblem.steps)) {
      return;
    }

    const currentStepHiddenSymbols = solutionContainer.querySelectorAll(
      `[data-step-index="${currentSolutionStepIndex}"].hidden-symbol`,
    );

    if (currentStepHiddenSymbols.length === 0) {
      window.GameEffects?.createDramaticLineCompletion(
        currentSolutionStepIndex,
        solutionContainer,
      );

      // Haptic feedback for line completion
      window.HapticFeedback?.HapticEvents?.lockProgress?.();

      document.dispatchEvent(
        new CustomEvent(GameEvents.PROBLEM_LINE_COMPLETED, {
          detail: {
            lineNumber: currentSolutionStepIndex + 1,
            lineText: currentProblem.steps[currentSolutionStepIndex],
            totalLines: currentProblem.steps.length,
            source: resolveLineCompletionSource(source),
            isLastStep:
              currentSolutionStepIndex >= currentProblem.steps.length - 1,
          },
        }),
      );

      if (currentSolutionStepIndex < currentProblem.steps.length - 1) {
        setCurrentStepIndex(currentSolutionStepIndex + 1);
        invalidateStepCache();
      } else {
        checkProblemCompletion();
      }
    }
  }

  function revealHelpSymbol() {
    const currentSolutionStepIndex = getCurrentStepIndex();
    const availableSymbols = window.GameSymbolHelpers?.getNextSymbol({
      stepIndex: currentSolutionStepIndex,
      getCachedStepSymbols,
    });
    let symbolToReveal = null;

    if (availableSymbols && availableSymbols.length > 0) {
      symbolToReveal =
        availableSymbols[Math.floor(Math.random() * availableSymbols.length)];
    } else {
      const fallbackSymbol = solutionContainer?.querySelector(".hidden-symbol");
      if (fallbackSymbol) {
        symbolToReveal =
          window.GameSymbolHelpers?.getSymbolValue?.(fallbackSymbol) ||
          fallbackSymbol.dataset.expected ||
          fallbackSymbol.textContent;
      }
    }

    if (symbolToReveal) {
      window.GameSymbolHelpers?.revealSpecificSymbol({
        targetSymbol: symbolToReveal,
        stepIndex: currentSolutionStepIndex,
        getCachedStepSymbols,
        invalidateStepCache,
        normalizeSymbol,
        onSymbolRevealed: notifySymbolRevealed,
      });
      checkLineCompletion(resolveLineCompletionSource("tutorial"));
      return true;
    }

    return false;
  }

  window.addEventListener?.("pagehide", clearFeedbackTimers);

  window.GameSymbolHandlerCore = {
    handleCorrectAnswer,
    handleIncorrectAnswer,
    checkLineCompletion,
    revealHelpSymbol,
    clearFeedbackTimers,
    getCurrentStepIndex,
    get totalCorrectAnswers() {
      return totalCorrectAnswers;
    },
    get consecutiveWrongAnswers() {
      return consecutiveWrongAnswers;
    },
    PURPLE_WORM_THRESHOLD,
  };

  console.log("✅ Game symbol handler core loaded");
})();
