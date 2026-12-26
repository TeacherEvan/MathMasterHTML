// E2E: local practice dashboard, scoreboard integration, exports and reset.
// Run: npx playwright test tests/practice-stats.spec.js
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
      // Registration override is best-effort.
    }
  });
});

async function seedPractice(page) {
  await page.goto("/src/pages/practice.html");
  await page.evaluate((key) => localStorage.removeItem(key), PROFILE_KEY);
  await page.reload();
  await page.evaluate(() => {
    window.PlayerStorage.init();
    window.PlayerStorage.recordPracticeAnswer({
      mode: "mul-div",
      fact: "7×8",
      correct: false,
      responseMs: 5000,
    });
    window.PlayerStorage.recordPracticeAnswer({
      mode: "mul-div",
      fact: "6×7",
      correct: true,
      responseMs: 1200,
    });
    window.PlayerStorage.recordPracticeSession({
      mode: "mul-div",
      questions: 10,
      correct: 8,
      durationMs: 42000,
      startedAt: Date.now() - 42000,
      endedAt: Date.now(),
    });
  });
}

test("renders totals, per-fact mastery (weakest first) and session history", async ({ page }) => {
  await seedPractice(page);
  await page.goto("/src/pages/practice-stats.html");

  await expect(page.locator("#ps-cards .ls-card")).toHaveCount(3);
  await expect(page.locator("#ps-tab-mul-div")).toHaveAttribute("aria-selected", "false");
  await page.click("#ps-tab-mul-div");
  await expect(page.locator("#ps-tab-mul-div")).toHaveAttribute("aria-selected", "true");

  const rows = page.locator("#ps-facts tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.first().locator("td").first()).toHaveText("7×8");
  await expect(page.locator("#ps-sessions .ps-session")).toHaveCount(1);
  await expect(page.locator("#ps-sessions")).toContainText("8/10");
});

test("welcome scoreboard shows local practice summary", async ({ page }) => {
  await seedPractice(page);
  await page.goto("/src/pages/index.html");
  await page.click("#scoreboard-button");

  await expect(page.locator("#scoreboard-practice-stats .scoreboard-level-card")).toHaveCount(2);
  await expect(page.locator("#scoreboard-practice-stats")).toContainText("Multiply / Divide");
  await expect(page.locator("#scoreboard-practice-history .scoreboard-history-item")).toHaveCount(1);
});

test("clear removes practice stats but keeps game scores", async ({ page }) => {
  await seedPractice(page);
  await page.evaluate(() => {
    window.PlayerStorage.recordProblemResult("beginner", 1234);
  });
  await page.goto("/src/pages/practice-stats.html");
  page.on("dialog", (dialog) => dialog.accept());
  await page.click("#ps-clear");

  await expect(page.locator("#ps-facts-empty")).toBeVisible();
  await expect(page.locator("#ps-sessions-empty")).toBeVisible();
  const profile = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), PROFILE_KEY);
  expect(profile.levels.beginner.bestProblemScore).toBe(1234);
  expect(profile.practice.modes["mul-div"].attempts).toBe(0);
});

test("export buttons are available without network access", async ({ page }) => {
  await seedPractice(page);
  await page.goto("/src/pages/practice-stats.html");
  await expect(page.locator("#ps-export-json")).toBeVisible();
  await expect(page.locator("#ps-export-csv")).toBeVisible();
});
