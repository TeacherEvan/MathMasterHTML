// E2E: arithmetic practice drill, feedback, and local persistence.
// Run: npx playwright test tests/practice-page.spec.js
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
  await page.goto("/src/pages/practice.html");
  await page.evaluate((key) => localStorage.removeItem(key), PROFILE_KEY);
  await page.reload();
});

function answerFor(question) {
  const match = /^(\d+)\s*([+\-−×÷])\s*(\d+)\s*=\s*\?$/.exec(question.trim());
  if (!match) throw new Error(`Unrecognized question: ${question}`);
  const left = Number(match[1]);
  const right = Number(match[3]);
  if (match[2] === "+") return left + right;
  if (match[2] === "−" || match[2] === "-") return left - right;
  if (match[2] === "×") return left * right;
  return left / right;
}

test("starts a drill, grades an answer and stores the result locally", async ({ page }) => {
  await expect(page.locator('[data-testid="practice-question"]')).toBeHidden();
  await page.click('[data-testid="practice-start"]');
  await expect(page.locator('[data-testid="practice-question"]')).toBeVisible();
  await expect(page.locator('[data-testid="practice-progress"]')).toHaveText("Question 1 of 10");

  const progressBox = await page.locator("#practice-progress-fill").boundingBox();
  expect(progressBox?.height ?? 0).toBeGreaterThanOrEqual(6);

  const question = await page.locator('[data-testid="practice-question"]').textContent();
  await page.fill('[data-testid="practice-answer"]', String(answerFor(question)));
  await page.click("#practice-submit");

  await expect(page.locator('[data-testid="practice-feedback"]')).toHaveAttribute("data-tone", "correct");
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), PROFILE_KEY);
  expect(stored.version).toBe(5);
  expect(stored.practice.modes["add-sub"].attempts).toBe(1);
  expect(stored.practice.modes["add-sub"].correct).toBe(1);
  expect(Object.keys(stored.practice.modes["add-sub"].facts).length).toBe(1);
});

test("incorrect answers show the correct answer and reset the streak", async ({ page }) => {
  await page.click("#practice-mode-mul-div");
  await page.selectOption("#practice-tier", "tables-10");
  await page.click('[data-testid="practice-start"]');

  const question = await page.locator('[data-testid="practice-question"]').textContent();
  await page.fill('[data-testid="practice-answer"]', String(answerFor(question) + 1));
  await page.click("#practice-submit");

  await expect(page.locator('[data-testid="practice-feedback"]')).toHaveAttribute("data-tone", "incorrect");
  await expect(page.locator('[data-testid="practice-feedback"]')).toContainText("answer is");
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), PROFILE_KEY);
  expect(stored.practice.modes["mul-div"].attempts).toBe(1);
  expect(stored.practice.modes["mul-div"].correct).toBe(0);
  expect(stored.practice.modes["mul-div"].currentStreak).toBe(0);
});

test("finishes a session with a recap and persists it across reload", async ({ page }) => {
  test.setTimeout(60000);
  await page.selectOption("#practice-count", "10");
  await page.click('[data-testid="practice-start"]');

  for (let index = 0; index < 10; index += 1) {
    const question = await page.locator('[data-testid="practice-question"]').textContent();
    await page.fill('[data-testid="practice-answer"]', String(answerFor(question)));
    await page.click("#practice-submit");
    await expect(page.locator('[data-testid="practice-feedback"]')).toHaveAttribute("data-tone", "correct");
    if (index < 9) {
      await expect(page.locator('[data-testid="practice-progress"]')).toHaveText(`Question ${index + 2} of 10`);
    }
  }

  await expect(page.locator('[data-testid="practice-recap"]')).toBeVisible();
  await expect(page.locator('[data-testid="practice-recap"]')).toContainText("10 / 10");
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), PROFILE_KEY);
  expect(stored.practice.sessions.length).toBe(1);
  expect(stored.practice.sessions[0].questions).toBe(10);
  expect(stored.practice.sessions[0].correct).toBe(10);

  await page.reload();
  await page.goto("/src/pages/practice-stats.html");
  await expect(page.locator("#ps-cards .ls-card")).toHaveCount(3);
});

test("falls back to non-adaptive session when practice-progression.js fails to load", async ({ page }) => {
  await page.route("**/practice-progression.js*", (route) =>
    route.fulfill({ status: 200, contentType: "application/javascript", body: "" }),
  );
  await page.reload();
  await page.click('[data-testid="practice-start"]');

  await expect(page.locator('[data-testid="practice-recap"]')).toBeHidden();
  await expect(page.locator('[data-testid="practice-question"]')).toBeVisible();
  await expect(page.locator('[data-testid="practice-progress"]')).toHaveText("Question 1 of 10");

  const q = await page.locator('[data-testid="practice-question"]').textContent();
  await page.fill('[data-testid="practice-answer"]', String(answerFor(q)));
  await page.click("#practice-submit");
  await expect(page.locator('[data-testid="practice-feedback"]')).toHaveAttribute("data-tone", "correct");
  await expect(page.locator('[data-testid="practice-progress"]')).toHaveText("Question 2 of 10");
});
