// E2E: progressive tier unlocking, XP/rank, adaptive pace, celebrations, and reduced motion.
import { expect, test } from "@playwright/test";

const PROFILE_KEY = "mathmaster_player_profile_v1";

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
  await page.goto("/src/pages/practice.html");
  await page.evaluate((key) => localStorage.removeItem(key), PROFILE_KEY);
  await page.reload();
});

test("starts with Within 10 unlocked and harder tiers locked", async ({ page }) => {
  await expect(page.locator('[data-testid="practice-tier-within-10"]')).toBeEnabled();
  await expect(page.locator('[data-testid="practice-tier-within-20"]')).toBeDisabled();
  await expect(page.locator('[data-testid="practice-tier-integers"]')).toBeDisabled();
  await expect(page.locator('[data-testid="practice-rank-bar"]')).toContainText("Lv. 1");
});

test("unlocks Within 20 after 10/10 run, celebrates, awards XP/badges, and persists on reload", async ({ page }) => {
  test.setTimeout(60000);
  await page.selectOption("#practice-count", "10");
  await page.click('[data-testid="practice-start"]');

  for (let i = 0; i < 10; i += 1) {
    const q = await page.locator('[data-testid="practice-question"]').textContent();
    await page.fill('[data-testid="practice-answer"]', String(answerFor(q)));
    await page.click("#practice-submit");
    await expect(page.locator('[data-testid="practice-feedback"]')).toHaveAttribute("data-tone", "correct");
    if (i < 9) {
      await expect(page.locator('[data-testid="practice-progress"]')).toHaveText(`Question ${i + 2} of 10`);
    }
  }

  await expect(page.locator('[data-testid="practice-recap"]')).toBeVisible();
  await expect(page.locator('[data-testid="practice-unlock-celebration"]')).toBeVisible();
  await expect(page.locator('[data-testid="practice-unlock-celebration"]')).toContainText("Within 20");
  await expect(page.locator('[data-testid="practice-try-next-tier"]')).toBeVisible();
  await expect(page.locator('[data-testid="practice-next-goal"]')).toContainText("Unlocked Within 20");

  await page.reload();
  await expect(page.locator('[data-testid="practice-tier-within-20"]')).toBeEnabled();
  await expect(page.locator('[data-testid="practice-rank-bar"]')).toContainText(/[1-9]\d*\s+XP/);
  await expect(page.locator('[data-testid="practice-rank-bar"]')).toContainText("Lv. 3");

  await page.goto("/src/pages/practice-stats.html");
  await expect(page.locator("#ps-cards .ls-card")).toHaveCount(3);
  await expect(page.locator('[data-testid="ps-progression"]')).toContainText("XP");
});

test("adaptive pace steps down after 2 mistakes and empty submit does not break streak", async ({ page }) => {
  await page.click('[data-testid="practice-start"]');
  await page.click("#practice-submit");
  await expect(page.locator('[data-testid="practice-feedback"]')).toContainText("Enter a number");

  for (let i = 0; i < 2; i += 1) {
    const q = await page.locator('[data-testid="practice-question"]').textContent();
    await page.fill('[data-testid="practice-answer"]', String(answerFor(q) + 9));
    await page.click("#practice-submit");
    await expect(page.locator('[data-testid="practice-feedback"]')).toHaveAttribute("data-tone", "incorrect");
    await expect(page.locator('[data-testid="practice-progress"]')).toHaveText(`Question ${i + 2} of 10`);
  }

  await expect(page.locator('[data-testid="practice-adaptive-badge"]')).toContainText("Warm-up");
});

test("respects prefers-reduced-motion while preserving feedback, XP, and progress-fill scaleX", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => {
    const rankFill = document.getElementById("practice-rank-fill");
    if (rankFill) rankFill.style.transform = "scaleX(0.5)";
  });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const rankFill = document.getElementById("practice-rank-fill");
        return rankFill ? getComputedStyle(rankFill).transform : null;
      }),
    )
    .toBe("matrix(0.5, 0, 0, 1, 0, 0)");

  await page.click('[data-testid="practice-start"]');
  const q = await page.locator('[data-testid="practice-question"]').textContent();
  await page.fill('[data-testid="practice-answer"]', String(answerFor(q)));
  await page.click("#practice-submit");

  await expect(page.locator('[data-testid="practice-feedback"]')).toHaveAttribute("data-tone", "correct");
  await expect(page.locator('[data-testid="practice-session-xp"]')).not.toHaveText("+0 XP");

  await expect
    .poll(() =>
      page.evaluate(() => {
        const fill = document.getElementById("practice-progress-fill");
        return fill ? getComputedStyle(fill).transform : null;
      }),
    )
    .toBe("matrix(0.1, 0, 0, 1, 0, 0)");
});

test("within-10 adaptive boost steps to Challenge and clears adaptive note on next miss", async ({ page }) => {
  await page.selectOption("#practice-count", "10");
  await page.click('[data-testid="practice-start"]');

  for (let i = 0; i < 3; i += 1) {
    const q = await page.locator('[data-testid="practice-question"]').textContent();
    await page.fill('[data-testid="practice-answer"]', String(answerFor(q)));
    await page.click("#practice-submit");
    await expect(page.locator('[data-testid="practice-feedback"]')).toHaveAttribute("data-tone", "correct");
    await expect(page.locator('[data-testid="practice-progress"]')).toHaveText(`Question ${i + 2} of 10`);
  }

  await expect(page.locator('[data-testid="practice-adaptive-badge"]')).toContainText("Challenge");
  await expect(page.locator("#practice-adaptive-note")).toBeVisible();
  await expect(page.locator("#practice-adaptive-note")).toContainText("stepping up");

  const q4 = await page.locator('[data-testid="practice-question"]').textContent();
  await page.fill('[data-testid="practice-answer"]', String(answerFor(q4) + 9));
  await page.click("#practice-submit");
  await expect(page.locator('[data-testid="practice-feedback"]')).toHaveAttribute("data-tone", "incorrect");
  await expect(page.locator("#practice-adaptive-note")).toBeHidden();
});

test("switches #practice-answer inputmode to text for integers tier", async ({ page }) => {
  await page.evaluate((key) => {
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 5,
        name: "Pilot",
        practice: {
          modes: {
            "add-sub": {
              tiers: {
                "within-10": { unlocked: true, attempts: 10, correct: 10 },
                "within-20": { unlocked: true, attempts: 10, correct: 10 },
                integers: { unlocked: true, attempts: 0, correct: 0 },
              },
            },
          },
        },
      }),
    );
  }, PROFILE_KEY);
  await page.reload();

  await page.click('[data-testid="practice-tier-within-10"]');
  await page.click('[data-testid="practice-start"]');
  await expect(page.locator('[data-testid="practice-answer"]')).toHaveAttribute("inputmode", "numeric");

  await page.reload();
  await page.click('[data-testid="practice-tier-integers"]');
  await page.click('[data-testid="practice-start"]');
  await expect(page.locator('[data-testid="practice-answer"]')).toHaveAttribute("inputmode", "text");
});
