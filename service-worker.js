/**
 * Service Worker - Production-Grade PWA Support
 * Enables offline gameplay and improves performance
 * Version: 20261024-gameplay-entity-obstruction-3
 */

/** @typedef {{ waitUntil: (promise: PromiseLike<unknown>) => void }} ExtendableWorkerEvent */
/** @typedef {ExtendableWorkerEvent & { request: Request; respondWith: (response: Promise<Response> | Response) => void }} FetchWorkerEvent */
/** @typedef {ExtendableWorkerEvent & { data?: any; ports: MessagePort[] }} MessageWorkerEvent */
/** @typedef {ExtendableWorkerEvent & { tag: string }} SyncWorkerEvent */
/** @typedef {ExtendableWorkerEvent & { data?: { json: () => any } }} PushWorkerEvent */
/** @typedef {ExtendableWorkerEvent & { notification: { close: () => void; data?: { url?: string } } }} NotificationClickWorkerEvent */

const serviceWorkerScope = /** @type {{
  clients: { claim: () => Promise<void>; openWindow: (url: string) => Promise<any> };
  registration: { showNotification: (title: string, options?: NotificationOptions) => Promise<void> };
  skipWaiting: () => Promise<void>;
}} */ (/** @type {unknown} */ (self));

const BUILD_VERSION = "20261226-revamp-1";
const CACHE_PREFIX = "math-master";
const CACHE_NAME = `${CACHE_PREFIX}-static-${BUILD_VERSION}`;
const RUNTIME_CACHE = `${CACHE_PREFIX}-runtime-${BUILD_VERSION}`;
const APP_CACHE_PREFIXES = [`${CACHE_PREFIX}-static-`, `${CACHE_PREFIX}-runtime-`];
const ACTIVE_RUNTIME_PAGES = [
  "/src/pages/index.html",
  "/src/pages/level-select.html",
  "/src/pages/game.html",
  "/src/pages/arithmetic.html",
  "/src/pages/life-stats.html",
  "/src/pages/practice.html",
  "/src/pages/practice-stats.html",
];
const DYNAMIC_GAME_MODULES = [
  "/src/scripts/game-init.js",
  "/src/scripts/game-problem-manager.js",
  "/src/scripts/game-symbol-handler.stolen.js",
  "/src/scripts/game-symbol-handler.core.js",
  "/src/scripts/game-symbol-handler.events.js",
  "/src/scripts/game-symbol-handler.js",
  "/src/scripts/game-state-manager.js",
];

// Install retry tuning
const INSTALL_RETRY_DELAY_MS = 300;
const CRITICAL_INSTALL_RETRIES = 2;
const NON_CRITICAL_INSTALL_RETRIES = 1;

// Core gameplay scripts and runtime pages must be cached reliably for offline
// gameplay. Non-critical assets (screenshots, secondary stylesheets) are
// retried but never allowed to abort Service Worker activation.
const CRITICAL_INSTALL_ASSETS = new Set([
  ...ACTIVE_RUNTIME_PAGES,
  ...DYNAMIC_GAME_MODULES,
  "/src/scripts/game.js",
  "/src/scripts/worm.js",
  "/src/scripts/constants.js",
  "/src/scripts/utils.js",
]);

// Assets to cache immediately on install
const STATIC_ASSETS = [
  "/",
  "/index.html",
  "/level-select.html",
  "/game.html",
  "/arithmetic.html",
  "/life-stats.html",
  "/practice.html",
  "/practice-stats.html",
  "/manifest.json",
  "/src/pages/index.html",
  "/src/pages/level-select.html",
  "/src/pages/game.html",
  "/src/pages/arithmetic.html",
  "/src/pages/life-stats.html",
  "/src/pages/practice.html",
  "/src/pages/practice-stats.html",
  "/src/styles/css/index.css",
  "/src/styles/css/level-select.css",
  "/src/styles/css/game.css",
  "/src/styles/css/game-animations.css",
  "/src/styles/css/game-responsive.css",
  "/src/styles/css/game-modals.css",
  `/src/styles/css/game.css?v=${BUILD_VERSION}`,
  `/src/styles/css/game-responsive.css?v=${BUILD_VERSION}`,
  `/src/styles/css/game-modals.preload.css?v=${BUILD_VERSION}`,
  `/src/styles/css/lock-responsive.css?v=${BUILD_VERSION}`,
  "/src/styles/css/console.css",
  "/src/styles/css/worm-base.css",
  "/src/styles/css/worm-effects.css",
  "/src/styles/css/lock-responsive.css",
  "/src/styles/css/modern-ux-enhancements.css",
  "/src/styles/css/cosmic-console.css",
  "/src/styles/css/star-wars.theme.tokens.css",
  "/src/styles/css/star-wars.theme.surfaces.css",
  "/src/styles/css/star-wars.theme.controls.css",
  "/src/styles/css/star-wars.theme.motion.css",
  "/src/styles/css/star-wars.theme.signature.css",
  "/src/styles/css/arithmetic.css",
  "/src/styles/css/mode-select.css",
  "/src/styles/css/practice.css",
  "/src/styles/css/practice-stats.css",
  "/src/styles/life-stats.css",
  "/src/scripts/service-worker-register.js",
  "/src/scripts/arithmetic-engine.js",
  "/src/scripts/arithmetic-page.js",
  "/src/scripts/index-page.matrix.js",
  "/src/scripts/index-page.effects.js",
  "/src/scripts/index-page.ripple.js",
  "/src/scripts/index-page.core.js",
  "/src/scripts/index-page.js",
  "/src/scripts/index-page.scoreboard.render.js",
  "/src/scripts/index-page.scoreboard.js",
  "/src/scripts/utils-sanitizer.js",
  "/src/scripts/player-storage.helpers.js",
  "/src/scripts/player-storage.js",
  "/src/scripts/level-select-page.effects.js",
  "/src/scripts/level-select-page.interactions.js",
  "/src/scripts/level-select-page.progress.js",
  "/src/scripts/level-select-page.js",
  "/src/scripts/practice/practice-problems.js",
  "/src/scripts/practice/practice-progression.js",
  "/src/scripts/practice/practice-page.js",
  "/src/scripts/practice/practice-stats-page.js",
  "/src/scripts/algebra-progression.js",
  "/src/scripts/game-page.js",
  "/src/scripts/utils.js",
  "/src/scripts/constants.js",
  "/src/scripts/ux-enhancements.js",
  "/src/scripts/lazy-component-loader.js",
  "/src/scripts/display-manager.js",
  `/src/scripts/display-manager.js?v=${BUILD_VERSION}`,
  `/src/scripts/display-manager.mobile.js?v=${BUILD_VERSION}`,
  "/src/scripts/performance-monitor.js",
  "/src/scripts/3rdDISPLAY.js",
  "/src/scripts/symbol-rain-placement-adapter.js",
  "/src/scripts/symbol-rain-teardown.js",
  "/src/scripts/symbol-rain-spawner.js",
  "/src/scripts/symbol-rain-controller.js",
  `/src/scripts/symbol-rain-placement-adapter.js?v=${BUILD_VERSION}`,
  `/src/scripts/symbol-rain-teardown.js?v=${BUILD_VERSION}`,
  `/src/scripts/symbol-rain-spawner.js?v=${BUILD_VERSION}`,
  `/src/scripts/symbol-rain-controller.js?v=${BUILD_VERSION}`,
  `/src/scripts/symbol-rain.helpers.js?v=${BUILD_VERSION}`,
  `/src/scripts/symbol-rain.helpers.utils.js?v=${BUILD_VERSION}`,
  `/src/scripts/symbol-rain.helpers.spatial.js?v=${BUILD_VERSION}`,
  `/src/scripts/symbol-rain.helpers.face-reveal.js?v=${BUILD_VERSION}`,
  `/src/scripts/symbol-rain.helpers.pool.js?v=${BUILD_VERSION}`,
  `/src/scripts/symbol-rain.helpers.spawn.js?v=${BUILD_VERSION}`,
  `/src/scripts/symbol-rain.helpers.interactions.js?v=${BUILD_VERSION}`,
  `/src/scripts/symbol-rain.config.js?v=${BUILD_VERSION}`,
  `/src/scripts/symbol-rain.animation.js?v=${BUILD_VERSION}`,
  `/src/scripts/symbol-rain.interactions.js?v=${BUILD_VERSION}`,
  `/src/scripts/symbol-rain.placement.js?v=${BUILD_VERSION}`,
  `/src/scripts/3rdDISPLAY.js?v=${BUILD_VERSION}`,
  "/src/scripts/problem-loader.js",
  "/src/scripts/symbol-validator.js",
  "/src/scripts/worm-factory.js",
  "/src/scripts/worm-movement.js",
  "/src/scripts/worm-spawn-manager.js",
  "/src/scripts/worm-powerups.js",
  "/src/scripts/worm.js",
  "/src/scripts/lock-responsive.js",
  "/src/scripts/lock-manager.js",
  "/src/scripts/console-manager.js",
  "/src/scripts/game.js",
  "/src/scripts/game-onboarding.storage.js",
  "/src/scripts/game-onboarding.bootstrap.js",
  "/src/scripts/evan-helper.presenter.js",
  "/src/scripts/evan-helper.pulse.js",
  "/src/scripts/game-tutorial-level.js",
  "/src/scripts/game-onboarding.controller.js",
  "/src/scripts/evan-helper.controller.targets.js",
  "/src/scripts/evan-helper.controller.runtime.js",
  "/src/scripts/evan-helper.controller.js",
  "/src/scripts/game-background-warmup.js",
  "/src/scripts/build-version.js",
  "/src/scripts/install-prompt.js",
  `/src/scripts/startup-preload.js?v=${BUILD_VERSION}`,
  `/src/scripts/game-page.js?v=${BUILD_VERSION}`,
  `/src/scripts/service-worker-register.js?v=${BUILD_VERSION}`,
];

// Assets to cache on first use (lazy cache)
const LAZY_CACHE_PATTERNS = [
  /\/src\/assets\/problems\/Assets\/.+\.json$/,
  /\/lock-components\/.+\.html$/,
  /\/(src\/assets\/images\/Images|Images)\/.+\.(jpg|png|gif|svg)$/,
];

function isMathMasterCacheName(cacheName) {
  return APP_CACHE_PREFIXES.some((prefix) => cacheName.startsWith(prefix));
}

function normalizeCacheAssetPath(assetPath) {
  if (typeof assetPath !== "string" || assetPath.length === 0) {
    return null;
  }

  try {
    const url = new URL(assetPath, location.origin);
    if (url.origin !== location.origin) {
      return null;
    }

    url.searchParams.delete("v");
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Caches a single asset with retry logic so an individual failing non-critical
 * asset (e.g. a screenshot) cannot abort Service Worker installation. Never
 * throws: returns { assetPath, success, attempts, error? }.
 *
 * @param {Cache} cache
 * @param {string} assetPath
 * @param {number} maxRetries
 * @returns {Promise<{ assetPath: string; success: boolean; attempts: number; error?: Error }>}
 */
async function cacheAssetWithRetry(cache, assetPath, maxRetries) {
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      await cache.add(assetPath);
      return { assetPath, success: true, attempts: attempt + 1 };
    } catch (error) {
      lastError = error;
      if (attempt < maxRetries) {
        await sleep(INSTALL_RETRY_DELAY_MS * (attempt + 1));
      }
    }
  }
  return { assetPath, success: false, attempts: maxRetries + 1, error: lastError };
}

function isCriticalInstallAsset(assetPath) {
  return CRITICAL_INSTALL_ASSETS.has(assetPath);
}

function extractAssetReferences(html) {
  const assets = [];
  const assetPattern = /\b(?:src|href)=["']([^"']+)["']/g;
  for (const match of html.matchAll(assetPattern)) {
    const normalizedPath = normalizeCacheAssetPath(match[1]);
    if (!normalizedPath) {
      continue;
    }

    if (/\.(?:css|js|json|html)$/i.test(normalizedPath)) {
      assets.push(normalizedPath);
    }
  }

  return assets;
}

async function collectActiveRuntimeAssets() {
  const pageAssetLists = await Promise.all(
    ACTIVE_RUNTIME_PAGES.map(async (pagePath) => {
      try {
        const response = await fetch(pagePath);
        if (!response?.ok) {
          return [];
        }

        const html = await response.text();
        return extractAssetReferences(html);
      } catch {
        return [];
      }
    }),
  );

  return pageAssetLists.flat();
}

async function getInstallAssets() {
  const discoveredAssets = await collectActiveRuntimeAssets();
  return [
    ...new Set(
      [...STATIC_ASSETS, ...ACTIVE_RUNTIME_PAGES, ...DYNAMIC_GAME_MODULES, ...discoveredAssets]
        .map((assetPath) => normalizeCacheAssetPath(assetPath))
        .filter(Boolean),
    ),
  ];
}

// ============================================
// INSTALL EVENT - Cache static assets
// ============================================
self.addEventListener("install", (event) => {
  console.log("[ServiceWorker] Installing...");

  const installEvent = /** @type {ExtendableWorkerEvent} */ (/** @type {unknown} */ (event));

  installEvent.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        console.log("[ServiceWorker] Caching static assets");
        const installAssets = await getInstallAssets();

        // Resilient batch installer: each asset is cached individually with
        // retries (Promise.allSettled keeps the install going even if some
        // assets fail). Core gameplay scripts get more retries; non-critical
        // assets (screenshots, secondary stylesheets) are logged as warnings
        // and never abort activation.
        const installTasks = installAssets.map((assetPath) =>
          cacheAssetWithRetry(
            cache,
            assetPath,
            isCriticalInstallAsset(assetPath) ? CRITICAL_INSTALL_RETRIES : NON_CRITICAL_INSTALL_RETRIES,
          ),
        );

        const results = await Promise.allSettled(installTasks);

        const failed = [];
        for (let i = 0; i < results.length; i += 1) {
          const result = results[i];
          if (result.status === "fulfilled") {
            if (result.value && !result.value.success) {
              failed.push(result.value);
            }
          } else {
            failed.push({
              assetPath: installAssets[i] || "unknown",
              success: false,
              attempts: 1,
              error:
                result.reason instanceof Error
                  ? result.reason
                  : new Error(String(result.reason)),
            });
          }
        }

        const criticalFailed = failed.filter((f) => isCriticalInstallAsset(f.assetPath));
        const nonCriticalFailed = failed.filter(
          (f) => !isCriticalInstallAsset(f.assetPath),
        );

        if (criticalFailed.length > 0) {
          console.error(
            `[ServiceWorker] ${criticalFailed.length} CRITICAL asset(s) failed to cache after retries:`,
          );
          criticalFailed.forEach((f) => {
            console.error(
              `   ${f.assetPath} (${f.attempts} attempts): ${f.error?.message ?? String(f.error)}`,
            );
          });
          throw new Error(
            `[ServiceWorker] Critical assets failed to cache: ${criticalFailed.map((f) => f.assetPath).join(", ")}`,
          );
        }
        if (nonCriticalFailed.length > 0) {
          console.warn(
            `[ServiceWorker] ${nonCriticalFailed.length} non-critical asset(s) failed to cache after retries (install continues):`,
          );
          nonCriticalFailed.forEach((f) => {
            console.warn(`   ${f.assetPath} (${f.attempts} attempts)`);
          });
        }

        if (failed.length === 0) {
          console.log("[ServiceWorker] All static assets cached");
        }
      })
      .then(() => {
        console.log("[ServiceWorker] Install complete - waiting for activation");
      })
      .catch((error) => {
        console.error("[ServiceWorker] Install failed:", error);
        throw error;
      }),
  );
});

// ============================================
// ACTIVATE EVENT - Clean old caches
// ============================================
self.addEventListener("activate", (event) => {
  console.log("[ServiceWorker] Activating...");

  const activateEvent = /** @type {ExtendableWorkerEvent} */ (/** @type {unknown} */ (event));

  activateEvent.waitUntil(
    caches
      .keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((cacheName) => {
            if (
              isMathMasterCacheName(cacheName) &&
              cacheName !== CACHE_NAME &&
              cacheName !== RUNTIME_CACHE
            ) {
              console.log("[ServiceWorker] Deleting old cache:", cacheName);
              return caches.delete(cacheName);
            }

            return Promise.resolve(false);
          }),
        );
      })
      .then(() => {
        console.log("[ServiceWorker] Claiming clients");
        return serviceWorkerScope.clients.claim(); // Take control immediately
      }),
  );
});

// ============================================
// FETCH EVENT - Serve from cache, fallback to network
// ============================================
self.addEventListener("fetch", (event) => {
  const fetchEvent = /** @type {FetchWorkerEvent} */ (/** @type {unknown} */ (event));
  const { request } = fetchEvent;
  const url = new URL(request.url);

  // Skip non-GET requests
  if (request.method !== "GET") {
    return;
  }

  // Skip cross-origin requests (like Google Fonts)
  if (url.origin !== location.origin) {
    return;
  }

  if (request.destination === "document") {
    fetchEvent.respondWith(
      networkFirst(request)
        .catch(() => cacheFirst(request))
        .catch(() => fallbackResponse(request)),
    );
    return;
  }

  if (isFreshnessCriticalRequest(request, url)) {
    fetchEvent.respondWith(
      networkFirst(request)
        .catch(() => staleWhileRevalidate(request))
        .catch(() => fallbackResponse(request)),
    );
    return;
  }

  fetchEvent.respondWith(
    staleWhileRevalidate(request)
      .catch(() => cacheFirst(request))
      .catch(() => fallbackResponse(request)),
  );
});

function isFreshnessCriticalRequest(request, url) {
  if (
    request.destination === "script" ||
    request.destination === "style" ||
    request.destination === "audio"
  ) {
    return true;
  }

  return /\.(js|css|ogg|mp3|wav)$/i.test(url.pathname);
}

// ============================================
// CACHING STRATEGIES
// ============================================

/**
 * Cache First Strategy - Try cache, fallback to network
 * Best for static assets that rarely change
 */
async function cacheFirst(request) {
  const cached = await matchCachedAsset(request);

  if (cached) {
    console.log("[ServiceWorker] Serving from cache:", request.url);
    return cached;
  }

  throw new Error("Not in cache");
}

/**
 * Network First Strategy - Try network, fallback to cache
 * Best for dynamic content that needs to be fresh
 */
async function networkFirst(request) {
  try {
    const response = await fetch(request);

    // Cache successful responses
    if (response && response.status === 200) {
      const cache = await caches.open(RUNTIME_CACHE);
      const url = new URL(request.url);

      // Check if this URL matches lazy cache patterns
      let shouldCache = false;
      for (const pattern of LAZY_CACHE_PATTERNS) {
        if (pattern.test(request.url)) {
          shouldCache = true;
          break;
        }
      }

      if (shouldCache || isFreshnessCriticalRequest(request, url)) {
        console.log("[ServiceWorker] Caching new resource:", request.url);
        cache.put(request, response.clone());
      }
    }

    return response;
  } catch (error) {
    console.log("[ServiceWorker] Network failed, trying cache:", request.url);

    const cached = await matchCachedAsset(request);

    if (cached) {
      return cached;
    }

    throw error;
  }
}

/**
 * Stale-While-Revalidate Strategy - Return cache, update in background
 * Best for static assets where speed matters
 */
async function staleWhileRevalidate(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await matchCachedAsset(request);

  const networkPromise = fetch(request)
    .then((response) => {
      if (response && response.status === 200) {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    networkPromise.catch(() => null);
    return cached;
  }

  const networkResponse = await networkPromise;
  if (networkResponse) return networkResponse;
  throw new Error("Network failed and no cache available");
}

async function matchCachedAsset(request) {
  const runtimeCache = await caches.open(RUNTIME_CACHE);
  const runtimeCached = await runtimeCache.match(request);
  if (runtimeCached) {
    return runtimeCached;
  }

  const staticCache = await caches.open(CACHE_NAME);
  const staticCached = await staticCache.match(request);
  if (staticCached) {
    return staticCached;
  }

  const normalizedPath = normalizeCacheAssetPath(request.url);
  if (!normalizedPath || normalizedPath === request.url) {
    return null;
  }

  return (await runtimeCache.match(normalizedPath)) || staticCache.match(normalizedPath);
}

/**
 * Fallback Response - Return offline page or error
 */
function fallbackResponse(request) {
  console.log("[ServiceWorker] All strategies failed for:", request.url);

  // Return a basic offline response
  if (request.destination === "document") {
    return new Response(
      `<!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>Offline - Math Master</title>
                <style>
                    body {
                        margin: 0;
                        padding: 0;
                        font-family: 'Orbitron', monospace;
                        background: #000;
                        color: #00ff00;
                        display: flex;
                        justify-content: center;
                        align-items: center;
                        height: 100vh;
                        text-align: center;
                    }
                    .offline-container {
                        padding: 40px;
                    }
                    h1 {
                        font-size: 3rem;
                        margin-bottom: 20px;
                        text-shadow: 0 0 20px #00ff00;
                    }
                    p {
                        font-size: 1.2rem;
                        margin-bottom: 30px;
                    }
                    button {
                        padding: 15px 30px;
                        font-family: 'Orbitron', monospace;
                        font-size: 1rem;
                        background: linear-gradient(145deg, rgba(0, 50, 0, 0.8), rgba(0, 20, 0, 0.9));
                        border: 2px solid #00ff00;
                        color: #00ff00;
                        cursor: pointer;
                        border-radius: 8px;
                        transition: box-shadow 0.3s ease, transform 0.3s ease;
                    }
                    button:hover {
                        box-shadow: 0 0 20px rgba(0, 255, 0, 0.5);
                        transform: scale(1.05);
                    }
                </style>
            </head>
            <body>
                <div class="offline-container">
                    <h1>You're Offline</h1>
                    <p>Math Master requires an internet connection for this page.</p>
                    <button onclick="location.reload()">Try Again</button>
                </div>
            </body>
            </html>`,
      {
        headers: {
          "Content-Type": "text/html",
          "Cache-Control": "no-store",
        },
      },
    );
  }

  return new Response("Offline", {
    status: 503,
    statusText: "Service Unavailable",
  });
}

// ============================================
// MESSAGE EVENT - Handle commands from app
// ============================================
self.addEventListener("message", (event) => {
  const messageEvent = /** @type {MessageWorkerEvent} */ (/** @type {unknown} */ (event));

  console.log("[ServiceWorker] Message received:", messageEvent.data);

  if (messageEvent.data && messageEvent.data.type === "SKIP_WAITING") {
    serviceWorkerScope.skipWaiting();
  }

  if (messageEvent.data && messageEvent.data.type === "CLEAR_CACHE") {
    messageEvent.waitUntil(
      caches
        .keys()
        .then((cacheNames) => {
          return Promise.all(
            cacheNames.map((cacheName) => {
              if (!isMathMasterCacheName(cacheName)) {
                return Promise.resolve(false);
              }

              return caches.delete(cacheName);
            }),
          );
        })
        .then(() => {
          console.log("[ServiceWorker] Math Master caches cleared");
          messageEvent.ports[0]?.postMessage({ success: true });
        }),
    );
  }
});

// ============================================
// BACKGROUND SYNC - Retry failed requests
// ============================================
self.addEventListener("sync", (event) => {
  const syncEvent = /** @type {SyncWorkerEvent} */ (/** @type {unknown} */ (event));

  console.log("[ServiceWorker] Background sync:", syncEvent.tag);

  if (syncEvent.tag === "sync-gameplay-data") {
    syncEvent.waitUntil(syncGameplayData());
  }
});

async function syncGameplayData() {
  // Gameplay data sync will be implemented when backend API is available
  // Planned features:
  // - Sync progress across devices
  // - Save high scores to cloud
  // - Track problem completion stats
  console.log(
    "[ServiceWorker] Gameplay data sync queued for backend integration",
  );
}

function readPushPayload(pushEvent) {
  if (!pushEvent.data?.json) {
    return {};
  }

  try {
    const payload = pushEvent.data.json();
    return payload && typeof payload === "object" ? payload : {};
  } catch {
    return {};
  }
}

function getNotificationTargetUrl(notificationData) {
  try {
    const candidateUrl =
      typeof notificationData?.url === "string" && notificationData.url
        ? notificationData.url
        : "/";
    const targetUrl = new URL(candidateUrl, location.origin);
    if (targetUrl.origin !== location.origin) {
      return "/";
    }

    return `${targetUrl.pathname}${targetUrl.search}${targetUrl.hash}`;
  } catch {
    return "/";
  }
}

// ============================================
// PUSH NOTIFICATIONS - Future enhancement
// ============================================
self.addEventListener("push", (event) => {
  console.log("[ServiceWorker] Push notification received");

  const pushEvent = /** @type {PushWorkerEvent} */ (/** @type {unknown} */ (event));

  const data = readPushPayload(pushEvent);
  const title = data.title || "Math Master";
  const options = {
    body: data.body || "You have a new notification",
    icon: "/src/assets/images/icon-192.png",
    badge: "/src/assets/images/badge-72.png",
    vibrate: [200, 100, 200],
    data: data.data || {},
  };

  pushEvent.waitUntil(serviceWorkerScope.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  const notificationEvent = /** @type {NotificationClickWorkerEvent} */ (/** @type {unknown} */ (event));

  console.log("[ServiceWorker] Notification clicked");
  notificationEvent.notification.close();

  notificationEvent.waitUntil(
    serviceWorkerScope.clients.openWindow(
      getNotificationTargetUrl(notificationEvent.notification.data),
    ),
  );
});

console.log("[ServiceWorker] Service Worker loaded");
