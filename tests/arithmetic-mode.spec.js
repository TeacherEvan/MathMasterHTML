// @ts-check
import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const ARITHMETIC_URL = "/src/pages/arithmetic.html";
const WELCOME_URL = "/src/pages/index.html";

async function openArithmetic(page) {
  await page.goto(ARITHMETIC_URL, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.ArithmeticPage?.getState));
  await expect(page.getByTestId("arithmetic-missions")).toBeVisible();
}

async function playCorrectAnswers(page, count) {
  for (let index = 0; index < count; index++) {
    const state = await page.evaluate(() => window.ArithmeticPage.getState());
    expect(state.screen).toBe("play");
    expect(state.index).toBe(index);
    expect(state.question).not.toBeNull();

    const answer = state.question.answer;
    await page
      .locator(`[data-testid="arithmetic-choice"][data-answer="${answer}"]`)
      .click();

    const isLast = index === state.total - 1;
    if (!isLast) {
      await page.waitForFunction(
        (nextIndex) => window.ArithmeticPage.getState().index === nextIndex,
        index + 1,
      );
    } else {
      await page.waitForFunction(
        () => window.ArithmeticPage.getState().screen === "summary",
      );
    }

    // Feedback is shown immediately; the state hook survives the auto-advance
    // so the assertion does not race the 800ms re-render.
    const feedback = await page.evaluate(
      () => window.ArithmeticPage.getState().lastFeedback,
    );
    expect(feedback?.state).toBe("correct");
    expect(feedback?.prompt).toBe(state.question.prompt);
    expect(feedback?.answer).toBe(answer);
  }
}

test.describe("Arithmetic mode", () => {
  // This sandbox is slow enough that page loads take seconds; give every
  // arithmetic interaction room without weakening any assertion.
  test.describe.configure({ timeout: 120000 });

  test("engine generates correct, well-formed questions for every operation and stage", async ({
    page,
  }) => {
    await openArithmetic(page);

    const report = await page.evaluate(() => {
      const engine = window.ArithmeticEngine;
      const seededRng = (seed) => {
        let state = seed >>> 0;
        return () => {
          state += 0x6d2b79f5;
          let t = state;
          t = Math.imul(t ^ (t >>> 15), t | 1);
          t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      };
      const expected = {
        addition: (a, b) => a + b,
        subtraction: (a, b) => a - b,
        multiplication: (a, b) => a * b,
      };
      const symbols = { addition: "+", subtraction: "−", multiplication: "×" };
      const results = [];
      const failures = [];

      for (const operation of ["addition", "subtraction", "multiplication"]) {
        for (let stage = 1; stage <= 4; stage++) {
          const rng = seededRng(stage * 1000 + operation.length);
          const session = engine.createSession(operation, stage, { rng });
          if (session.questions.length !== 8) {
            failures.push(`${operation}:${stage} session length ${session.questions.length}`);
          }

          let minAnswer = Infinity;
          let maxAnswer = -Infinity;

          for (let i = 0; i < 120; i++) {
            const question = engine.generateQuestion(operation, stage, rng);
            const want = expected[operation](question.a, question.b);
            minAnswer = Math.min(minAnswer, question.answer);
            maxAnswer = Math.max(maxAnswer, question.answer);

            if (question.answer !== want) {
              failures.push(
                `${operation}:${stage} ${question.prompt} answered ${question.answer}, expected ${want}`,
              );
            }
            if (question.operator !== symbols[operation]) {
              failures.push(`${operation}:${stage} wrong operator ${question.operator}`);
            }
            if (question.prompt !== `${question.a} ${symbols[operation]} ${question.b}`) {
              failures.push(`${operation}:${stage} bad prompt ${question.prompt}`);
            }
            if (question.choices.length !== 3) {
              failures.push(`${operation}:${stage} ${question.prompt} has ${question.choices.length} choices`);
            }
            if (new Set(question.choices).size !== question.choices.length) {
              failures.push(`${operation}:${stage} ${question.prompt} duplicate choices`);
            }
            if (question.choices.filter((c) => c === question.answer).length !== 1) {
              failures.push(`${operation}:${stage} ${question.prompt} answer not present exactly once`);
            }
            if (question.choices.some((c) => !Number.isInteger(c) || c < 0)) {
              failures.push(`${operation}:${stage} ${question.prompt} invalid choice in ${question.choices}`);
            }
            if (question.correctIndex !== question.choices.indexOf(question.answer)) {
              failures.push(`${operation}:${stage} ${question.prompt} wrong correctIndex`);
            }
            if (operation === "subtraction" && question.a < question.b) {
              failures.push(`${operation}:${stage} negative result ${question.prompt}`);
            }
            if (!Number.isInteger(question.a) || !Number.isInteger(question.b)) {
              failures.push(`${operation}:${stage} non-integer operands`);
            }
          }

          results.push({ operation, stage, minAnswer, maxAnswer });
        }
      }

      return { failures, results };
    });

    expect(report.failures).toEqual([]);

    // Difficulty must scale upwards: the hardest stage reaches larger answers
    // than the first stage for every operation.
    for (const operation of ["addition", "subtraction", "multiplication"]) {
      const stages = report.results.filter((entry) => entry.operation === operation);
      expect(stages).toHaveLength(4);
      expect(stages[3].maxAnswer).toBeGreaterThan(stages[0].maxAnswer);
      expect(stages[1].maxAnswer).toBeGreaterThanOrEqual(stages[0].maxAnswer);
      expect(stages[2].maxAnswer).toBeGreaterThanOrEqual(stages[1].maxAnswer);
    }
  });

  test("missions screen lists all three operations with four stages each", async ({
    page,
  }) => {
    await openArithmetic(page);

    for (const operation of ["addition", "subtraction", "multiplication"]) {
      await expect(page.getByTestId(`arithmetic-operation-${operation}`)).toBeVisible();
      for (let stage = 1; stage <= 4; stage++) {
        const button = page.getByTestId(`arithmetic-stage-${operation}-${stage}`);
        await expect(button).toBeVisible();
        if (stage === 1) {
          await expect(button).toBeEnabled();
        } else {
          await expect(button).toBeDisabled();
        }
      }
    }

    await expect(page.getByTestId("arithmetic-algebra-link")).toHaveAttribute(
      "href",
      "/src/pages/level-select.html",
    );
  });

  test("addition: wrong answers keep the question open, then a perfect stage unlocks stage 2", async ({
    page,
  }) => {
    await openArithmetic(page);
    await page.getByTestId("arithmetic-stage-addition-1").click();

    const first = await page.evaluate(() => window.ArithmeticPage.getState());
    expect(first.screen).toBe("play");
    expect(first.operation).toBe("addition");
    expect(first.stage).toBe(1);
    expect(first.question).not.toBeNull();

    // Answer the first question wrong on purpose.
    const wrongChoice = first.question.choices.find(
      (choice) => choice !== first.question.answer,
    );
    await page
      .locator(`[data-testid="arithmetic-choice"][data-answer="${wrongChoice}"]`)
      .click();
    await expect(page.getByTestId("arithmetic-feedback")).toHaveAttribute(
      "data-state",
      "wrong",
    );
    await expect(page.getByTestId("arithmetic-feedback")).toContainText(/try again/i);
    const afterWrong = await page.evaluate(() => window.ArithmeticPage.getState());
    expect(afterWrong.index).toBe(0);
    expect(afterWrong.screen).toBe("play");

    // Now answer it correctly.
    const answer = first.question.answer;
    await page
      .locator(`[data-testid="arithmetic-choice"][data-answer="${answer}"]`)
      .click();
    await page.waitForFunction(() => window.ArithmeticPage.getState().index === 1);
    const correctFeedback = await page.evaluate(
      () => window.ArithmeticPage.getState().lastFeedback,
    );
    expect(correctFeedback?.state).toBe("correct");
    expect(correctFeedback?.prompt).toBe(first.question.prompt);
    expect(correctFeedback?.answer).toBe(answer);

    // Finish the remaining seven questions correctly.
    for (let index = 1; index < 8; index++) {
      const state = await page.evaluate(() => window.ArithmeticPage.getState());
      const nextAnswer = state.question.answer;
      await page
        .locator(`[data-testid="arithmetic-choice"][data-answer="${nextAnswer}"]`)
        .click();
      if (index < 7) {
        await page.waitForFunction(
          (nextIndex) => window.ArithmeticPage.getState().index === nextIndex,
          index + 1,
        );
      }
    }

    await page.waitForFunction(
      () => window.ArithmeticPage.getState().screen === "summary",
    );
    const result = await page.evaluate(() => window.ArithmeticPage.getState());
    expect(result.lastResult).toEqual({ stars: 7, total: 8, passed: true });

    await expect(page.getByTestId("arithmetic-summary-title")).toHaveText(
      "Stage complete!",
    );
    await expect(page.getByTestId("arithmetic-next-stage")).toBeVisible();
    await expect(page.getByTestId("arithmetic-summary-text")).toContainText(
      "Stage 2 is unlocked!",
    );

    // Back on the mission board, stage 2 is now playable.
    await page.getByTestId("arithmetic-back-to-missions").click();
    await expect(page.getByTestId("arithmetic-missions")).toBeVisible();
    await expect(page.getByTestId("arithmetic-stage-addition-2")).toBeEnabled();
  });

  test("subtraction: stage one loads and accepts correct answers", async ({
    page,
  }) => {
    await openArithmetic(page);
    await page.getByTestId("arithmetic-stage-subtraction-1").click();
    await expect(page.getByTestId("arithmetic-play-operation")).toHaveText(
      /Subtraction/,
    );
    await playCorrectAnswers(page, 3);

    const result = await page.evaluate(() => window.ArithmeticPage.getState());
    expect(result.operation).toBe("subtraction");
    expect(result.screen).toBe("play");
    expect(result.stars).toBe(3);
    expect(result.index).toBe(3);
    await expect(page.getByTestId("arithmetic-progress")).toHaveText(
      "Question 4 of 8",
    );
  });

  test("multiplication: stage one loads and accepts correct answers", async ({
    page,
  }) => {
    await openArithmetic(page);
    await page.getByTestId("arithmetic-stage-multiplication-1").click();
    await expect(page.getByTestId("arithmetic-play-operation")).toHaveText(
      /Multiplication/,
    );
    await playCorrectAnswers(page, 3);

    const result = await page.evaluate(() => window.ArithmeticPage.getState());
    expect(result.operation).toBe("multiplication");
    expect(result.screen).toBe("play");
    expect(result.stars).toBe(3);
    expect(result.index).toBe(3);
    await expect(page.getByTestId("arithmetic-progress")).toHaveText(
      "Question 4 of 8",
    );
  });

  test("deep link starts a valid unlocked mission", async ({ page }) => {
    await page.goto(`${ARITHMETIC_URL}?operation=multiplication&stage=1`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForFunction(() => Boolean(window.ArithmeticPage?.getState));
    await expect(page.getByTestId("arithmetic-play")).toBeVisible();
    const state = await page.evaluate(() => window.ArithmeticPage.getState());
    expect(state.screen).toBe("play");
    expect(state.operation).toBe("multiplication");
    expect(state.stage).toBe(1);
  });

  test("landing page offers a mode selector and working support links", async ({
    page,
  }) => {
    await page.goto(WELCOME_URL, { waitUntil: "domcontentloaded" });

    await expect(page.getByTestId("mode-select")).toBeVisible();
    await expect(page.getByTestId("mode-arithmetic")).toHaveAttribute(
      "href",
      "/src/pages/arithmetic.html",
    );
    await expect(page.getByTestId("mode-algebra")).toHaveAttribute(
      "href",
      "/src/pages/level-select.html",
    );

    const support = page.getByTestId("support-block");
    await expect(support).toBeVisible();

    const hub = page.getByTestId("support-hub");
    await expect(hub).toHaveAttribute(
      "href",
      "https://shape-keeper.vercel.app/donate.html?game=mathmaster",
    );
    await expect(hub).toHaveAttribute("target", "_blank");
    await expect(hub).toHaveAttribute("rel", "noopener noreferrer");

    await expect(page.getByTestId("support-kofi")).toHaveAttribute(
      "href",
      "https://ko-fi.com/et890601",
    );
    await expect(page.getByTestId("support-wise")).toHaveAttribute(
      "href",
      "https://wise.com/pay/me/ewaldtb",
    );
    const paystack = page.getByTestId("support-paystack");
    await expect(paystack).toHaveAttribute(
      "href",
      /^https:\/\/shape-keeper\.vercel\.app\/donate\.html\?game=mathmaster#paystack$/,
    );

    for (const testId of ["support-hub", "support-kofi", "support-wise", "support-paystack"]) {
      await expect(page.getByTestId(testId)).toHaveAttribute("target", "_blank");
      await expect(page.getByTestId(testId)).toHaveAttribute(
        "rel",
        "noopener noreferrer",
      );
    }

    // Clicking the Arithmetic mode card opens the new mode.
    await page.getByTestId("mode-arithmetic").click();
    await expect(page).toHaveURL(/\/src\/pages\/arithmetic\.html$/);
    await expect(page.getByTestId("arithmetic-missions")).toBeVisible();
  });

  test("FUNDING.yml lists the live support platforms and never PayPal", async () => {
    const fundingPath = path.resolve(".github/FUNDING.yml");
    const funding = fs.readFileSync(fundingPath, "utf8");

    expect(funding).toContain(
      "https://shape-keeper.vercel.app/donate.html?game=mathmaster",
    );
    expect(funding).toContain("https://ko-fi.com/et890601");
    expect(funding).toContain("https://wise.com/pay/me/ewaldtb");
    expect(funding.toLowerCase()).not.toContain("paypal");
  });
});
