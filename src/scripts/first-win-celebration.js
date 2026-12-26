// js/first-win-celebration.js - First win celebration modal
console.log("🎉 FirstWinCelebration loading...");

(function() {
  const STORAGE_KEY = "mathmaster_first_win_v1";

  let dismissTimerId = null;

  function hasSeenFirstWin() {
    try {
      return localStorage.getItem(STORAGE_KEY) === "true";
    } catch (error) {
      console.warn("First-win storage read unavailable:", error?.message || error);
      return false;
    }
  }

  function markFirstWinSeen() {
    try {
      localStorage.setItem(STORAGE_KEY, "true");
    } catch (error) {
      console.warn("First-win storage write unavailable:", error?.message || error);
    }
  }

  function makeEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (typeof text === "string") el.textContent = text;
    return el;
  }

  function createCelebrationModal() {
    const modal = makeEl("div", "first-win-modal modal-overlay");
    modal.id = "first-win-modal";
    modal.style.display = "none";
    modal.setAttribute("aria-hidden", "true");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "first-win-title");

    const content = makeEl("div", "first-win-content modal-content");
    content.setAttribute("role", "document");

    const emoji = makeEl("div", "first-win-emoji", "🎉");
    emoji.setAttribute("aria-hidden", "true");

    const title = makeEl("h2", "", "First Equation Solved!");
    title.id = "first-win-title";

    const message = makeEl(
      "p",
      "first-win-message",
      "You've unlocked your first chain. The symbols are responding.",
    );

    const stats = makeEl("div", "first-win-stats");

    const scoreStat = makeEl("div", "first-win-stat");
    const scoreValue = makeEl("span", "first-win-stat-value", "0");
    scoreValue.id = "first-win-score";
    scoreStat.append(scoreValue, makeEl("span", "first-win-stat-label", "Score"));

    const timeStat = makeEl("div", "first-win-stat");
    const timeValue = makeEl("span", "first-win-stat-value", "0s");
    timeValue.id = "first-win-time";
    timeStat.append(timeValue, makeEl("span", "first-win-stat-label", "Time"));

    stats.append(scoreStat, timeStat);

    const continueBtn = makeEl("button", "first-win-button", "Continue Calibration");
    continueBtn.id = "first-win-continue";
    continueBtn.type = "button";

    content.append(emoji, title, message, stats, continueBtn);
    modal.appendChild(content);
    document.body.appendChild(modal);
    return modal;
  }

  function showFirstWinCelebration(score, timeRemaining) {
    if (hasSeenFirstWin()) return;

    let modal = document.getElementById("first-win-modal");
    if (!modal) {
      modal = createCelebrationModal();
    }

    // Update stats
    const scoreEl = modal.querySelector("#first-win-score");
    const timeEl = modal.querySelector("#first-win-time");
    if (scoreEl) scoreEl.textContent = score.toLocaleString();
    if (timeEl) timeEl.textContent = `${timeRemaining}s`;

    // Show modal
    modal.style.display = "flex";
    modal.setAttribute("aria-hidden", "false");

    // Focus trap
    const continueBtn = modal.querySelector("#first-win-continue");
    if (continueBtn) {
      continueBtn.focus();
    }

    // Haptic + screen shake
    window.HapticFeedback?.HapticEvents?.celebration?.();
    window.ScreenShake?.shakePreset?.("celebration");

    // Confetti effect
    spawnConfetti();

    // Auto-dismiss after 5 seconds or on button click
    let dismissed = false;
    const onBackdropClick = (e) => {
      if (e.target === modal) dismiss();
    };
    function dismiss() {
      if (dismissed) return;
      dismissed = true;
      if (dismissTimerId !== null) {
        clearTimeout(dismissTimerId);
        dismissTimerId = null;
      }
      modal?.removeEventListener("click", onBackdropClick);
      modal.style.display = "none";
      modal.setAttribute("aria-hidden", "true");
      markFirstWinSeen();
      // Return focus to game
      const helpBtn = document.getElementById("help-button");
      if (helpBtn) helpBtn.focus({ preventScroll: true });
    }

    continueBtn?.addEventListener("click", dismiss, { once: true });
    modal?.addEventListener("click", onBackdropClick);

    if (dismissTimerId !== null) {
      clearTimeout(dismissTimerId);
    }
    dismissTimerId = setTimeout(dismiss, 5000);
  }

  function spawnConfetti() {
    const reducedMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ||
      document.body?.classList?.contains("user-reduced-motion");
    if (reducedMotion) return;

    const colors = ["#00ff00", "#00bfff", "#ff00ff", "#ffb347", "#e96bff"];
    const count = 30;

    for (let i = 0; i < count; i++) {
      const confetti = document.createElement("div");
      confetti.className = "first-win-confetti";
      confetti.style.left = `${Math.random() * 100}%`;
      confetti.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
      confetti.style.animationDelay = `${Math.random() * 0.5}s`;
      confetti.style.animationDuration = `${2 + Math.random() * 1.5}s`;
      document.body.appendChild(confetti);

      setTimeout(() => confetti.remove(), 4000);
    }
  }

  // Listen for first problem completion
  document.addEventListener("problemCompleted", (event) => {
    const detail = event?.detail || {};
    // Check if this is the first problem ever completed
    if (!hasSeenFirstWin() && window.PlayerStorage) {
      const profile = window.PlayerStorage.getProfile();
      const totalProblems = profile?.overall?.problemsCompleted || 0;
      if (totalProblems === 1) {
        const score = detail.score || 0;
        const timeRemaining = detail.timeRemaining || 600;
        // Small delay to let problem completion animation finish
        setTimeout(() => showFirstWinCelebration(score, timeRemaining), 1000);
      }
    }
  });

  window.FirstWinCelebration = {
    showFirstWinCelebration,
    hasSeenFirstWin,
    markFirstWinSeen,
  };

  console.log("✅ FirstWinCelebration loaded");
})();