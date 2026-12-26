// src/scripts/utils-combo.ui.js - Combo Display UI Rendering
// Extracted from utils-combo.js to separate presentation from combo logic
console.log("🔗 Combo UI Loading...");

/**
 * Combo UI - Handles visual rendering of combo counter and feedback
 * Delegates display updates from ComboSystem
 */
const ComboUI = {
  /** @type {HTMLElement|null} */
  _displayElement: null,
  /** @type {number|null} */
  _pulseTimer: null,

  /**
   * Update combo display with current state
   * @param {number} combo - Current combo count
   * @param {Object} feedback - Feedback object with color, message
   */
  updateDisplay(combo, feedback) {
    // Create display if doesn't exist
    if (!this._displayElement) {
      this._createDisplay();
    }

    if (this._pulseTimer !== null) {
      clearTimeout(this._pulseTimer);
      this._pulseTimer = null;
    }

    if (combo > 0) {
      const countEl = document.createElement("div");
      countEl.className = "combo-count";
      countEl.style.color = feedback?.color || "#00ff00";
      countEl.textContent = `${combo}x`;

      const children = [countEl];
      if (feedback?.message) {
        const messageEl = document.createElement("div");
        messageEl.className = "combo-message";
        messageEl.textContent = String(feedback.message);
        children.push(messageEl);
      }

      this._displayElement.replaceChildren(...children);
      this._displayElement.style.display = "block";
      this._displayElement.style.transform = "translateX(-50%) scale(1.2)";
      this._pulseTimer = setTimeout(() => {
        this._pulseTimer = null;
        if (this._displayElement) {
          this._displayElement.style.transform = "translateX(-50%) scale(1)";
        }
      }, 100);
    } else {
      this._displayElement.style.display = "none";
      this._displayElement.style.transform = "translateX(-50%) scale(1)";
    }
  },

  /**
   * Create combo display DOM element
   * @private
   */
  _createDisplay() {
    const display = document.createElement("div");
    display.id = "combo-display";
    display.style.cssText = `
            position: fixed;
            top: 80px;
            left: 50%;
            transform: translateX(-50%);
            font-family: 'Orbitron', monospace;
            font-size: 2em;
            font-weight: bold;
            text-align: center;
            z-index: 10002;
            pointer-events: none;
            transition: transform 0.1s ease-out;
            text-shadow: 0 0 20px currentColor;
            display: none;
        `;
    document.body.appendChild(display);
    this._displayElement = display;
  },
};

// Export globally
window.ComboUI = ComboUI;

console.log("🔗 Combo UI loaded");
