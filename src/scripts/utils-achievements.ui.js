// src/scripts/utils-achievements.ui.js - Achievement UI Rendering
// Extracted from utils-achievements.js to separate presentation from logic
console.log("🏆 Achievement UI Loading...");

/**
 * Achievement UI - Handles visual rendering of achievement popups
 * Separated from AchievementSystem logic for single-responsibility
 */
const AchievementUI = {
  /** @type {number|null} */
  _exitTimer: null,
  /** @type {number|null} */
  _removeTimer: null,

  /**
   * Show achievement unlock popup with slide-in/slide-out animation
   * @param {Object} achievement - Achievement object with icon, name, description
   */
  showAchievementPopup(achievement) {
    if (this._exitTimer !== null) {
      clearTimeout(this._exitTimer);
      this._exitTimer = null;
    }
    if (this._removeTimer !== null) {
      clearTimeout(this._removeTimer);
      this._removeTimer = null;
    }

    document
      .querySelectorAll(".achievement-popup")
      .forEach((existingPopup) => existingPopup.remove());

    const popup = document.createElement("div");
    popup.className = "achievement-popup";
    popup.setAttribute("role", "status");
    popup.setAttribute("aria-live", "polite");

    const icon = document.createElement("div");
    icon.className = "achievement-icon";
    icon.textContent = String(achievement?.icon ?? "🏆");

    const info = document.createElement("div");
    info.className = "achievement-info";

    const title = document.createElement("div");
    title.className = "achievement-title";
    title.textContent = "Achievement Unlocked!";

    const name = document.createElement("div");
    name.className = "achievement-name";
    name.textContent = String(achievement?.name ?? "");

    const desc = document.createElement("div");
    desc.className = "achievement-desc";
    desc.textContent = String(achievement?.description ?? "");

    info.append(title, name, desc);
    popup.append(icon, info);

    const panelC = document.getElementById("panel-c");
    const announcementLayer = document.getElementById("panel-c-announcements");
    if (panelC) {
      (announcementLayer || panelC).appendChild(popup);
    } else {
      document.body.appendChild(popup);
    }

    this._exitTimer = window.setTimeout(() => {
      this._exitTimer = null;
      popup.classList.add("is-exiting");
    }, 3000);

    this._removeTimer = window.setTimeout(() => {
      this._removeTimer = null;
      popup.remove();
    }, 8000);
  },
};

// Export globally
window.AchievementUI = AchievementUI;

console.log("🏆 Achievement UI loaded");
