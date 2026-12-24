function dispatchPreload(progress, message) {
  if (window.GameEvents?.PRELOAD_PROGRESS) {
    document.dispatchEvent(
      new CustomEvent(window.GameEvents.PRELOAD_PROGRESS, {
        detail: { progress, message },
      }),
    );
  }
}

function getAppUpdateEventName() {
  return window.GameEvents?.APP_UPDATE_AVAILABLE || "appUpdateAvailable";
}

function dispatchAppUpdateAvailable(registration, source = "updatefound") {
  const detail = {
    source,
    scope: registration?.scope || null,
    buildVersion: window.MathMasterBuildVersion || null,
    hasController: Boolean(navigator.serviceWorker?.controller),
  };

  window.MathMasterAppUpdate = {
    available: true,
    ...detail,
  };

  document.dispatchEvent(
    new CustomEvent(getAppUpdateEventName(), {
      detail,
    }),
  );
}

const APP_CACHE_PREFIXES = ["math-master-static-", "math-master-runtime-"];
const LOCAL_BUILD_VERSION_STORAGE_KEY = "mathmaster_build_version_v1";
const APP_STORAGE_PREFIX = "mathmaster_";

function isMathMasterCacheName(cacheName) {
  return APP_CACHE_PREFIXES.some((prefix) => cacheName.startsWith(prefix));
}

async function clearMathMasterCaches() {
  if (!window.caches?.keys || !window.caches?.delete) {
    return false;
  }

  const cacheNames = await window.caches.keys().catch(() => []);
  const deletions = await Promise.all(
    cacheNames.map((cacheName) => {
      if (!isMathMasterCacheName(cacheName)) {
        return false;
      }

      return window.caches.delete(cacheName).catch(() => false);
    }),
  );

  return deletions.some(Boolean);
}

function isPrivateNetworkHost(hostname) {
  return (
    /^10\./.test(hostname) ||
    /^192\.168\./.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname)
  );
}

function isLocalDevelopmentHost() {
  const hostname = window.location?.hostname || "";
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "0.0.0.0" ||
    hostname === "::1" ||
    hostname.endsWith(".local") ||
    isPrivateNetworkHost(hostname)
  );
}

function readStoredBuildVersion() {
  try {
    return window.localStorage?.getItem(LOCAL_BUILD_VERSION_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

function writeStoredBuildVersion(buildVersion) {
  if (!buildVersion) {
    return;
  }

  try {
    window.localStorage?.setItem(LOCAL_BUILD_VERSION_STORAGE_KEY, buildVersion);
  } catch {
    // Ignore storage failures and continue with runtime boot.
  }
}

const PRESERVED_USER_STORAGE_KEYS = new Set([
  "mathmaster_player_profile_v1",
  "mathmaster_user_settings_v1",
  "mathmaster_life_stats_v1",
  "mathmaster_daily_challenge_v1",
  "mathmaster_streak_v1",
]);

function clearMathMasterStorage(storage, preserveUserData = true) {
  if (!storage) {
    return;
  }

  try {
    for (let index = storage.length - 1; index >= 0; index -= 1) {
      const key = storage.key(index);
      if (
        key &&
        key.startsWith(APP_STORAGE_PREFIX) &&
        (!preserveUserData || !PRESERVED_USER_STORAGE_KEYS.has(key))
      ) {
        storage.removeItem(key);
      }
    }
  } catch {
    // Ignore blocked storage access.
  }
}

async function unregisterAllServiceWorkers() {
  if (!("serviceWorker" in navigator)) {
    return false;
  }

  const registrations =
    (await navigator.serviceWorker.getRegistrations?.().catch(() => null)) ||
    [await navigator.serviceWorker.getRegistration?.().catch(() => null)].filter(Boolean);

  const results = await Promise.all(
    registrations.map((registration) => registration?.unregister?.().catch(() => false)),
  );

  return results.some(Boolean);
}

async function prepareRuntimeForCurrentBuild() {
  const currentBuildVersion = window.MathMasterBuildVersion || null;
  const previousBuildVersion = readStoredBuildVersion();

  if (!currentBuildVersion) {
    return;
  }

  if (
    isLocalDevelopmentHost() &&
    previousBuildVersion &&
    previousBuildVersion !== currentBuildVersion
  ) {
    await Promise.all([
      clearMathMasterCaches(),
      unregisterAllServiceWorkers(),
    ]);
    clearMathMasterStorage(window.localStorage);
    clearMathMasterStorage(window.sessionStorage);
  }

  writeStoredBuildVersion(currentBuildVersion);
}

const swDebugMode = new URLSearchParams(window.location.search).get(
  "swDebug",
);
let serviceWorkerRegistrationStarted = false;
let serviceWorkerRetryScheduled = false;
let lastServiceWorkerFailure = null;

function getServiceWorkerSupportState() {
  const protocol = window.location?.protocol || "";
  const isHttpLikeProtocol = protocol === "https:" || protocol === "http:";
  const isSupported = "serviceWorker" in navigator;
  const isSecure = window.isSecureContext !== false;
  const isPrerendering = document.prerendering === true;
  const isVisible = document.visibilityState !== "hidden";

  return {
    protocol,
    isSupported,
    isSecure,
    isHttpLikeProtocol,
    isPrerendering,
    isVisible,
    canRegisterNow:
      isSupported && isSecure && isHttpLikeProtocol && !isPrerendering && isVisible,
  };
}

function updateLastServiceWorkerFailure(reason, error = null) {
  lastServiceWorkerFailure = {
    reason,
    name: error?.name || null,
    message: error?.message || null,
    protocol: window.location?.protocol || null,
    readyState: document.readyState,
    visibilityState: document.visibilityState,
  };
}

function finalizeWithoutServiceWorker(reason, error = null) {
  updateLastServiceWorkerFailure(reason, error);
  dispatchPreload(60, "Service worker skipped.");
  if (window.GameEvents?.PRELOAD_FAILED) {
    document.dispatchEvent(new CustomEvent(window.GameEvents.PRELOAD_FAILED));
  }
}

function queueServiceWorkerRetry(reason = "deferred") {
  if (serviceWorkerRetryScheduled || serviceWorkerRegistrationStarted) {
    return;
  }

  serviceWorkerRetryScheduled = true;
  updateLastServiceWorkerFailure(reason);

  const retry = () => {
    if (serviceWorkerRegistrationStarted) {
      return;
    }

    const supportState = getServiceWorkerSupportState();
    if (!supportState.canRegisterNow) {
      return;
    }

    serviceWorkerRetryScheduled = false;
    window.removeEventListener("pageshow", retry);
    document.removeEventListener("visibilitychange", retry);
    document.removeEventListener("prerenderingchange", retry);
    startServiceWorkerRegistration();
  };

  window.addEventListener("pageshow", retry, { once: true });
  document.addEventListener("visibilitychange", retry);
  document.addEventListener("prerenderingchange", retry, { once: true });
}

function isRefreshUpdateDiagnosticEnabled() {
  return swDebugMode === "refresh-update" || swDebugMode === "reset";
}

async function getDiagnosticState() {
  const supportState = getServiceWorkerSupportState();
  const registration =
    "serviceWorker" in navigator
      ? await navigator.serviceWorker.getRegistration().catch(() => null)
      : null;
  const cacheNames =
    typeof window.caches?.keys === "function"
      ? await window.caches.keys().catch(() => [])
      : [];

  return {
    enabled: isRefreshUpdateDiagnosticEnabled(),
    mode: swDebugMode,
    supportState,
    controlled: Boolean(navigator.serviceWorker?.controller),
    active: Boolean(registration?.active),
    waiting: Boolean(registration?.waiting),
    installing: Boolean(registration?.installing),
    cacheNames,
    lastFailure: lastServiceWorkerFailure,
  };
}

function ensureRefreshUpdateDiagnosticButton() {
  if (!isRefreshUpdateDiagnosticEnabled() || !document.body) {
    return;
  }

  if (document.getElementById("sw-refresh-update-debug")) {
    return;
  }

  const button = document.createElement("button");
  button.id = "sw-refresh-update-debug";
  button.className = "sw-refresh-update-debug";
  button.type = "button";
  button.textContent = "Refresh Update";
  button.setAttribute(
    "aria-label",
    "Refresh to the latest application version",
  );

  button.addEventListener("click", async () => {
    button.disabled = true;
    button.textContent = "Refreshing...";

    try {
      await window.refreshToUpdate?.();
    } catch (error) {
      console.error("❌ Refresh-to-update diagnostic failed:", error);
      button.disabled = false;
      button.textContent = "Retry Update";
    }
  });

  document.body.appendChild(button);
}

window._SWDiagnostic = {
  enabled: isRefreshUpdateDiagnosticEnabled(),
  getState: getDiagnosticState,
};

window.refreshToUpdate = async function () {
  if (typeof window.clearServiceWorkerCache === "function") {
    await window.clearServiceWorkerCache({ silent: true });
  }

  const registration =
    "serviceWorker" in navigator
      ? await navigator.serviceWorker.getRegistration().catch(() => null)
      : null;

  if (registration) {
    await registration.update().catch(() => {});

    if (registration.waiting && navigator.serviceWorker.controller) {
      activateWaitingWorker(registration);
      return;
    }
  }

  window.location.reload();
};

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    () => {
      ensureRefreshUpdateDiagnosticButton();
    },
    { once: true },
  );
} else {
  ensureRefreshUpdateDiagnosticButton();
}

function startServiceWorkerRegistration() {
  if (serviceWorkerRegistrationStarted) {
    return;
  }

  const supportState = getServiceWorkerSupportState();
  if (!supportState.canRegisterNow) {
    if (!supportState.isSupported || !supportState.isSecure || !supportState.isHttpLikeProtocol) {
      finalizeWithoutServiceWorker("unsupported-context");
      return;
    }

    queueServiceWorkerRetry("document-not-active");
    return;
  }

  serviceWorkerRegistrationStarted = true;
  registerServiceWorker();
}

let runtimeShellBootstrapStarted = false;

async function bootstrapRuntimeShell() {
  if (runtimeShellBootstrapStarted) {
    return;
  }

  runtimeShellBootstrapStarted = true;
  await prepareRuntimeForCurrentBuild();
  startServiceWorkerRegistration();
}

if ("serviceWorker" in navigator) {
  dispatchPreload(15, "Booting runtime shell...");

  if (document.readyState === "complete") {
    bootstrapRuntimeShell();
  } else {
    window.addEventListener("load", bootstrapRuntimeShell, {
      once: true,
    });
  }
} else {
  prepareRuntimeForCurrentBuild();
  dispatchPreload(60, "Service worker skipped.");
  if (window.GameEvents?.PRELOAD_READY) {
    document.dispatchEvent(new CustomEvent(window.GameEvents.PRELOAD_READY));
  }
}

async function registerServiceWorker() {
  try {
    dispatchPreload(35, "Registering service worker...");
    const registration = await navigator.serviceWorker.register(
      "/service-worker.js",
      {
        scope: "/",
      },
    );

    console.log(
      "✅ Service Worker registered successfully:",
      registration.scope,
    );

    if (registration.waiting && navigator.serviceWorker.controller) {
      console.log("📦 Waiting service worker available");
      dispatchAppUpdateAvailable(registration, "waiting");
    }

    dispatchPreload(60, "Game assets cached.");

    registration.addEventListener("updatefound", () => {
      const newWorker = registration.installing;
      console.log("🔄 Service Worker update found");

      newWorker.addEventListener("statechange", () => {
        if (
          newWorker.state === "installed" &&
          navigator.serviceWorker.controller
        ) {
          console.log("📦 New version available");
          dispatchAppUpdateAvailable(registration, "installed");
        }
      });
    });

    // Periodic update check — runs for page lifetime; store handle for introspection.
    window._swUpdateInterval = setInterval(
      () => {
        registration.update();
      },
      60 * 60 * 1000,
    );
    // Hourly polling must not outlive the page (bfcache / SPA re-init leak).
    const clearSwInterval = () => {
      if (window._swUpdateInterval) {
        clearInterval(window._swUpdateInterval);
        window._swUpdateInterval = null;
      }
    };
    window.addEventListener("pagehide", clearSwInterval, { once: true });
    window.addEventListener("beforeunload", clearSwInterval, { once: true });

    dispatchPreload(100, "Ready to play.");
    if (window.GameEvents?.PRELOAD_READY) {
      document.dispatchEvent(new CustomEvent(window.GameEvents.PRELOAD_READY));
    }
  } catch (error) {
    if (error?.name === "InvalidStateError") {
      console.warn("⚠️ Service worker registration skipped in invalid document state", error);
      serviceWorkerRegistrationStarted = false;

      const supportState = getServiceWorkerSupportState();
      if (supportState.isSupported && supportState.isSecure && supportState.isHttpLikeProtocol) {
        queueServiceWorkerRetry("invalid-document-state");
        finalizeWithoutServiceWorker("invalid-document-state", error);
        return;
      }
    }

    console.error("❌ Service Worker registration failed:", error);
    finalizeWithoutServiceWorker("registration-failed", error);
  }
}

function activateWaitingWorker(registration) {
  const waitingWorker = registration.waiting || registration.installing;
  if (!waitingWorker) {
    window.location.reload();
    return;
  }

  let hasReloaded = false;
  navigator.serviceWorker.addEventListener(
    "controllerchange",
    () => {
      if (hasReloaded) {
        return;
      }

      hasReloaded = true;
      window.location.reload();
    },
    { once: true },
  );

  waitingWorker.postMessage({ type: "SKIP_WAITING" });
}

window.clearServiceWorkerCache = async function ({ silent = false } = {}) {
  const cacheCleared = await clearMathMasterCaches();

  if ("serviceWorker" in navigator) {
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration && registration.active) {
      const messageChannel = new MessageChannel();

      const result = new Promise((resolve) => {
        const timeoutId = window.setTimeout(() => {
          messageChannel.port1.close();
          resolve(false);
        }, 3000);

        messageChannel.port1.onmessage = (event) => {
          window.clearTimeout(timeoutId);
          messageChannel.port1.close();
          resolve(Boolean(event.data.success));
        };
      });

      registration.active.postMessage(
        {
          type: "CLEAR_CACHE",
        },
        [messageChannel.port2],
      );

      const success = (await result) || cacheCleared;
      if (success) {
        console.log("✅ Service Worker cache cleared");
        if (!silent && window.UXEnhancements && window.UXEnhancements.toast) {
          window.UXEnhancements.toast.success("Cache cleared successfully!");
        } else if (!silent) {
          alert("Cache cleared successfully! The page will now reload.");
          window.location.reload();
        }
      }

      return success;
    }
  }

  return cacheCleared;
};

console.log("📱 Service Worker registration script loaded");
