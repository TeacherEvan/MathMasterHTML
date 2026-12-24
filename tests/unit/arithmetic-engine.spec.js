/**
 * tests/unit/arithmetic-engine.spec.js - Unit tests for the progressive
 * arithmetic question engine (addition / subtraction / multiplication).
 *
 * The engine is a browser script loaded via addScriptTag, matching the
 * sanitizer unit test pattern: real DOM environment, real engine code.
 */
import { expect, test } from "@playwright/test";

const { describe } = test;

async function loadEngine(page) {
  await page.setContent("<!DOCTYPE html><html><body></body></html>");
  await page.addScriptTag({ path: "./src/scripts/arithmetic-engine.js" });
}

const OPERATIONS = ["addition", "subtraction", "multiplication"];

describe("ArithmeticEngine", () => {
  test.beforeEach(async ({ page }) => {
    await loadEngine(page);
  });

  test("evaluate matches the four basic operations for every stage", async ({
    page,
  }) => {
    const failures = await page.evaluate((operations) => {
      const engine = window.ArithmeticEngine;
      const expectedTable = {
        addition: (a, b) => a + b,
        subtraction: (a, b) => a - b,
        multiplication: (a, b) => a * b,
      };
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
      const failures = [];

      for (const operation of operations) {
        for (let stage = 1; stage <= engine.STAGE_COUNT; stage++) {
          const rng = seededRng(stage * 7919 + operation.length * 31);
          for (let i = 0; i < 300; i++) {
            const question = engine.generateQuestion(operation, stage, rng);
            const want = expectedTable[operation](question.a, question.b);
            if (question.answer !== want) {
              failures.push(`${operation} stage ${stage}: ${question.prompt} = ${question.answer} (expected ${want})`);
              break;
            }
            if (question.choices.length !== 3) {
              failures.push(`${operation} stage ${stage}: expected 3 choices`);
              break;
            }
            if (new Set(question.choices).size !== 3) {
              failures.push(`${operation} stage ${stage}: duplicate choices for ${question.prompt}`);
              break;
            }
            if (!question.choices.includes(question.answer)) {
              failures.push(`${operation} stage ${stage}: answer missing from choices for ${question.prompt}`);
              break;
            }
          }
        }
      }

      return failures;
    }, OPERATIONS);

    expect(failures).toEqual([]);
  });

  test("difficulty ranges grow from stage to stage", async ({ page }) => {
    const ranges = await page.evaluate(() => {
      const engine = window.ArithmeticEngine;
      const rng = (() => {
        let state = 123456789;
        return () => {
          state = (state * 1664525 + 1013904223) >>> 0;
          return state / 4294967296;
        };
      })();
      const output = {};

      for (const operation of ["addition", "subtraction", "multiplication"]) {
        output[operation] = [];
        for (let stage = 1; stage <= engine.STAGE_COUNT; stage++) {
          let max = 0;
          let maxOperand = 0;
          for (let i = 0; i < 400; i++) {
            const question = engine.generateQuestion(operation, stage, rng);
            max = Math.max(max, question.answer);
            maxOperand = Math.max(maxOperand, question.a, question.b);
          }
          output[operation].push({ max, maxOperand });
        }
      }

      return output;
    });

    for (const operation of ["addition", "subtraction", "multiplication"]) {
      const stages = ranges[operation];
      expect(stages[0].max).toBeLessThan(stages[3].max);
      expect(stages[0].maxOperand).toBeLessThan(stages[3].maxOperand);
    }

    // Concrete early-learner bounds: stage 1 stays small and friendly.
    expect(ranges.addition[0].max).toBeLessThanOrEqual(5);
    expect(ranges.subtraction[0].max).toBeLessThanOrEqual(5);
    expect(ranges.multiplication[0].max).toBeLessThanOrEqual(25);
  });

  test("sessions are short, valid, and never repeat the previous prompt", async ({
    page,
  }) => {
    const report = await page.evaluate(() => {
      const engine = window.ArithmeticEngine;
      const session = engine.createSession("addition", 2);
      const repeats = session.questions.filter(
        (question, index) =>
          index > 0 && question.prompt === session.questions[index - 1].prompt,
      );
      return {
        total: session.total,
        length: session.questions.length,
        lengthMatchesTotal: session.questions.length === session.total,
        repeats: repeats.length,
        threshold: engine.PASS_THRESHOLD,
        stageCount: engine.STAGE_COUNT,
      };
    });

    expect(report.total).toBe(8);
    expect(report.length).toBe(8);
    expect(report.lengthMatchesTotal).toBe(true);
    expect(report.repeats).toBe(0);
    expect(report.threshold).toBe(6);
    expect(report.stageCount).toBe(4);
  });

  test("rejects unknown operations and out-of-range stages", async ({
    page,
  }) => {
    const errors = await page.evaluate(() => {
      const engine = window.ArithmeticEngine;
      const attempts = [
        () => engine.generateQuestion("division", 1),
        () => engine.generateQuestion("addition", 0),
        () => engine.generateQuestion("addition", 99),
        () => engine.createSession("addition", 5),
      ];
      return attempts.map((attempt) => {
        try {
          attempt();
          return null;
        } catch (error) {
          return error.message;
        }
      });
    });

    expect(errors).toEqual([
      "Invalid arithmetic stage: division:1",
      "Invalid arithmetic stage: addition:0",
      "Invalid arithmetic stage: addition:99",
      "Invalid arithmetic mission: addition:5",
    ]);
  });

  test("checkAnswer compares numerically", async ({ page }) => {
    const results = await page.evaluate(() => {
      const engine = window.ArithmeticEngine;
      const question = {
        a: 7,
        b: 5,
        prompt: "7 + 5",
        answer: 12,
        choices: [12, 13, 11],
      };
      return [
        engine.checkAnswer(question, 12),
        engine.checkAnswer(question, "12"),
        engine.checkAnswer(question, 11),
        engine.checkAnswer(null, 12),
      ];
    });

    expect(results).toEqual([true, true, false, false]);
  });
});
