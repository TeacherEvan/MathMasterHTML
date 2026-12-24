// js/game.js - Game module loader (refactored into smaller modules)
console.log("🎮 Game module loader loading...");

// Load game modules in dependency order
const gameModules = [
  "/src/scripts/game-init.js",
  "/src/scripts/game-problem-manager.js",
  "/src/scripts/game-symbol-handler.stolen.js",
  "/src/scripts/game-symbol-handler.core.js",
  "/src/scripts/game-symbol-handler.events.js",
  "/src/scripts/game-symbol-handler.js",
  "/src/scripts/game-state-manager.js",
];
const GAME_MODULE_VERSION = "20260422-local-freshness-evan-audio-1";

let loadedModules = 0;
const startupPreloadMessageEl = document.getElementById("startup-preload-message");

function dispatchModuleLoadFailure(error) {
  if (!window.GameEvents?.PRELOAD_FAILED) {
    return;
  }

  document.dispatchEvent(
    new CustomEvent(window.GameEvents.PRELOAD_FAILED, {
      detail: {
        source: "game-module-loader",
        message: error?.message || "Failed to load gameplay shell.",
      },
    }),
  );
}

function showModuleLoadFailure(error) {
  if (document.getElementById("game-module-load-error")) {
    return;
  }

  const errorOverlay = document.createElement("div");
  errorOverlay.id = "game-module-load-error";
  errorOverlay.style.cssText = `
    position: fixed;
    inset: 0;
    z-index: 10001;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.92);
    color: #ffffff;
    padding: 24px;
    text-align: center;
    font-family: 'Orbitron', monospace;
  `;
  // Built with DOM APIs (repo SECURITY.md: no innerHTML for structure).
  const card = document.createElement("div");
  card.style.cssText = "max-width: 480px; border: 1px solid rgba(255, 255, 255, 0.2); border-radius: 16px; padding: 24px; background: rgba(20, 20, 20, 0.96); box-shadow: 0 18px 48px rgba(0, 0, 0, 0.45);";
  const heading = document.createElement("h2");
  heading.style.cssText = "margin: 0 0 12px; font-size: 1.75rem;";
  heading.textContent = "Game Loading Error";
  card.appendChild(heading);
  const blurb = document.createElement("p");
  blurb.style.cssText = "margin: 0 0 16px; line-height: 1.5;";
  blurb.textContent = "The gameplay shell could not finish loading. Refresh the page or return to level select.";
  card.appendChild(blurb);
  const detail = document.createElement("p");
  detail.id = "game-module-load-error-detail";
  detail.style.cssText = "margin: 0 0 20px; font-size: 0.85rem; opacity: 0.75;";
  card.appendChild(detail);
  const actions = document.createElement("div");
  actions.style.cssText = "display: flex; gap: 12px; justify-content: center; flex-wrap: wrap;";
  const refreshBtn = document.createElement("button");
  refreshBtn.id = "game-module-load-error-refresh";
  refreshBtn.type = "button";
  refreshBtn.style.cssText = "min-width: 144px; min-height: 44px; border: 1px solid rgba(255, 255, 255, 0.25); border-radius: 999px; background: #14a914; color: #041104; font: inherit; cursor: pointer; padding: 10px 18px;";
  refreshBtn.textContent = "Refresh";
  actions.appendChild(refreshBtn);
  const levelLink = document.createElement("a");
  levelLink.href = "level-select.html";
  levelLink.style.cssText = "display: inline-flex; align-items: center; justify-content: center; min-width: 144px; min-height: 44px; border: 1px solid rgba(255, 255, 255, 0.25); border-radius: 999px; color: #ffffff; text-decoration: none; padding: 10px 18px;";
  levelLink.textContent = "Level Select";
  actions.appendChild(levelLink);
  card.appendChild(actions);
  errorOverlay.appendChild(card);

  const errorDetail = errorOverlay.querySelector("#game-module-load-error-detail");
  if (errorDetail) {
    errorDetail.textContent =
      error?.message || "Unknown module load failure.";
  }

  errorOverlay
    .querySelector("#game-module-load-error-refresh")
    ?.addEventListener("click", () => {
      window.location.reload();
    });

  (document.body || document.documentElement)?.appendChild(errorOverlay);
}

function setStartupPreloadMessage(message) {
  if (typeof message !== "string") {
    return;
  }

  const handledByPreload = window.StartupPreload?.setMessage?.(message, {
    priority: "status",
  });
  if (handledByPreload !== false) {
    return;
  }

  if (startupPreloadMessageEl) {
    startupPreloadMessageEl.textContent = message;
  }
}

function getModuleLabel(src) {
  const parts = src.split("/");
  return parts[parts.length - 1] || src;
}

/**
 * Dynamically load a game module script.
 * @param {string} src - Script URL
 * @returns {Promise<void>}
 */
function loadModule(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const separator = src.includes("?") ? "&" : "?";
    script.src = `${src}${separator}v=${GAME_MODULE_VERSION}`;
    script.onload = () => {
      loadedModules++;
      console.log(`✅ Loaded ${src} (${loadedModules}/${gameModules.length})`);
      resolve();
    };
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

async function loadGameModules() {
  try {
    setStartupPreloadMessage("Loading gameplay shell...");
    for (const module of gameModules) {
      setStartupPreloadMessage(
        "Loading gameplay shell " +
          (loadedModules + 1) +
          "/" +
          gameModules.length +
          " - " +
          getModuleLabel(module),
      );
      await loadModule(module);
    }
    setStartupPreloadMessage("Gameplay shell loaded. Preparing briefing...");
    console.log("✅ All game modules loaded successfully");
  } catch (error) {
    setStartupPreloadMessage("Gameplay shell failed to load.");
    console.error("❌ Failed to load game modules:", error);
    window.GameRuntimeCoordinator?.setInputLock?.("game-module-loader", true);
    dispatchModuleLoadFailure(error);
    showModuleLoadFailure(error);
  }
}

// Start loading modules
loadGameModules();
