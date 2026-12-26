// E2E: practice reachability links + visible algebra difficulty progression cues.
import { expect, test } from "@playwright/test";

const PROFILE_KEY = "mathmaster_player_profile_v1";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!("serviceWorker" in navigator)) return;
    try {
      navigator.serviceWorker.register = async () => ({
        waiting: null,
        installing: null,
        active: null,
        update: async () => {},
        addEventListener: () => {},
      });
    } catch {
      // Best-effort override.
    }
  });
});

test("landing page and level select both link to Practice drills", async ({ page }) => {
  await page.goto("/src/pages/index.html");
  await expect(page.locator("#practice-menu-button")).toBeVisible();
  await page.click("#practice-menu-button");
  await expect(page).toHaveURL(/\/src\/pages\/practice\.html/);

  await page.goto("/src/pages/level-select.html");
  await expect(page.locator("#level-select-practice-link")).toBeVisible();
  await page.click("#level-select-practice-link");
  await expect(page).toHaveURL(/\/src\/pages\/practice\.html/);
});

test("level select displays visible algebra progression cues and updates readiness", async ({ page }) => {
  await page.addInitScript((storageKey) => {
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        version: 5,
        name: "Pilot",
        levels: {
          beginner: { problemsCompleted: 5, totalScore: 5000, bestProblemScore: 1500 },
        },
      }),
    );
  }, PROFILE_KEY);

  await page.goto("/src/pages/level-select.html");
  const beginnerCue = page.locator('.level-card[data-level="beginner"] [data-testid="algebra-progression-cue"]');
  await expect(beginnerCue).toBeVisible();
  await expect(beginnerCue).toContainText("Mixed Ops ready");
});

test("in-game intermission modal surfaces algebra progression and next-route cue", async ({ page }) => {
  await page.addInitScript((storageKey) => {
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        version: 5,
        name: "Pilot",
        levels: {
          beginner: { problemsCompleted: 5, totalScore: 5000, bestProblemScore: 1500 },
        },
      }),
    );
  }, PROFILE_KEY);

  await page.goto("/src/pages/game.html?level=beginner&preload=off");
  await page.waitForFunction(() => Boolean(window.consoleManager && window.AlgebraProgression));
  await page.evaluate(() => {
    window.consoleManager.showSymbolSelectionModal();
  });

  await expect(page.locator('[data-testid="game-progression-cue"]')).toBeVisible();
  await expect(page.locator('[data-testid="game-progression-cue"]')).toContainText("Mixed Ops ready");
  await expect(page.locator('[data-testid="game-next-route-link"]')).toBeVisible();
});
