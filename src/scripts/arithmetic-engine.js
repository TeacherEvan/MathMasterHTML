// src/scripts/arithmetic-engine.js - Progressive arithmetic question engine
// Pure logic shared by the Arithmetic page and the unit/Playwright tests.
// Loaded via a plain <script> tag; also exposes module.exports for Node.
(function (root, factory) {
  "use strict";

  const api = factory();

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  root.ArithmeticEngine = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const SESSION_LENGTH = 8;
  const PASS_THRESHOLD = 6;
  const STAGE_COUNT = 4;
  const STORAGE_KEY = "mathmaster_arithmetic_progress_v1";

  const OPERATOR_SYMBOLS = Object.freeze({
    addition: "+",
    subtraction: "−",
    multiplication: "×",
  });

  const OPERATIONS = Object.freeze([
    Object.freeze({
      key: "addition",
      label: "Addition",
      symbol: "+",
      emoji: "➕",
      blurb: "Put groups together.",
    }),
    Object.freeze({
      key: "subtraction",
      label: "Subtraction",
      symbol: "−",
      emoji: "➖",
      blurb: "Take some away.",
    }),
    Object.freeze({
      key: "multiplication",
      label: "Multiplication",
      symbol: "×",
      emoji: "✖️",
      blurb: "Equal groups, fast.",
    }),
  ]);

  const STAGES = Object.freeze({
    addition: Object.freeze([
      Object.freeze({ number: 1, name: "Make 5", blurb: "Add numbers up to 5." }),
      Object.freeze({ number: 2, name: "Make 10", blurb: "Add numbers up to 10." }),
      Object.freeze({ number: 3, name: "Make 20", blurb: "Add numbers up to 20." }),
      Object.freeze({ number: 4, name: "Big sums", blurb: "Add two-digit numbers." }),
    ]),
    subtraction: Object.freeze([
      Object.freeze({ number: 1, name: "Within 5", blurb: "Take away from numbers up to 5." }),
      Object.freeze({ number: 2, name: "Within 10", blurb: "Take away from numbers up to 10." }),
      Object.freeze({ number: 3, name: "Within 20", blurb: "Take away from numbers up to 20." }),
      Object.freeze({ number: 4, name: "Big take-away", blurb: "Subtract from two-digit numbers." }),
    ]),
    multiplication: Object.freeze([
      Object.freeze({ number: 1, name: "Twos & fives", blurb: "Multiply by 2 and 5." }),
      Object.freeze({ number: 2, name: "Tables to 5", blurb: "Times tables up to 5 × 5." }),
      Object.freeze({ number: 3, name: "Tables to 10", blurb: "Times tables up to 10 × 10." }),
      Object.freeze({ number: 4, name: "Big ×", blurb: "Two-digit numbers times a small number." }),
    ]),
  });

  function randInt(rng, min, max) {
    const low = Math.ceil(min);
    const high = Math.floor(max);
    return low + Math.floor(rng() * (high - low + 1));
  }

  function clampInt(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function shuffle(list, rng) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  const GENERATORS = {
    addition: [
      (rng) => {
        const a = randInt(rng, 1, 4);
        return { a, b: randInt(rng, 1, 5 - a) };
      },
      (rng) => {
        const a = randInt(rng, 1, 8);
        return { a, b: randInt(rng, 1, 10 - a) };
      },
      (rng) => {
        const a = randInt(rng, 6, 15);
        return { a, b: randInt(rng, 2, 20 - a) };
      },
      (rng) => {
        const a = randInt(rng, 15, 55);
        return { a, b: randInt(rng, 11, 99 - a) };
      },
    ],
    subtraction: [
      (rng) => {
        const a = randInt(rng, 2, 5);
        return { a, b: randInt(rng, 1, a) };
      },
      (rng) => {
        const a = randInt(rng, 3, 10);
        return { a, b: randInt(rng, 1, a) };
      },
      (rng) => {
        const a = randInt(rng, 6, 20);
        return { a, b: randInt(rng, 2, Math.min(a - 1, 10)) };
      },
      (rng) => {
        const a = randInt(rng, 25, 99);
        return { a, b: randInt(rng, 11, Math.min(a - 1, 40)) };
      },
    ],
    multiplication: [
      (rng) => {
        const a = randInt(rng, 1, 5);
        return { a, b: rng() < 0.5 ? 2 : 5 };
      },
      (rng) => ({ a: randInt(rng, 1, 5), b: randInt(rng, 1, 5) }),
      (rng) => ({ a: randInt(rng, 2, 10), b: randInt(rng, 2, 10) }),
      (rng) => ({ a: randInt(rng, 11, 25), b: randInt(rng, 2, 6) }),
    ],
  };

  const DISTRACTOR_POOLS = {
    addition: (a, b, answer) => [answer + 1, answer - 1, answer + 10, answer - 10, a - b, answer + 2],
    subtraction: (a, b, answer) => [answer + 1, answer - 1, a + b, answer + 10, answer - 10, answer + 2],
    multiplication: (a, b, answer) => [
      answer + b,
      answer - b,
      a + b,
      answer + a,
      answer - a,
      answer + 1,
      answer - 1,
    ],
  };

  function evaluate(operation, a, b) {
    switch (operation) {
      case "addition":
        return a + b;
      case "subtraction":
        return a - b;
      case "multiplication":
        return a * b;
      default:
        throw new Error(`Unknown arithmetic operation: ${operation}`);
    }
  }

  function getOperation(operation) {
    return OPERATIONS.find((entry) => entry.key === operation) || null;
  }

  function getStages(operation) {
    return STAGES[operation] ? STAGES[operation].slice() : [];
  }

  function getStage(operation, stageNumber) {
    const stages = STAGES[operation];
    if (!stages) {
      return null;
    }
    return stages.find((stage) => stage.number === stageNumber) || null;
  }

  function buildDistractors(operation, a, b, answer, rng) {
    const pool = DISTRACTOR_POOLS[operation](a, b, answer);
    const offset = Math.floor(rng() * pool.length);
    const picked = [];

    for (let i = 0; i < pool.length && picked.length < 2; i++) {
      const value = pool[(i + offset) % pool.length];
      if (Number.isInteger(value) && value >= 0 && value !== answer && !picked.includes(value)) {
        picked.push(value);
      }
    }

    let spread = 3;
    while (picked.length < 2 && spread < 100) {
      for (const value of [answer + spread, answer - spread]) {
        if (picked.length < 2 && value >= 0 && !picked.includes(value)) {
          picked.push(value);
        }
      }
      spread++;
    }

    return picked;
  }

  function buildChoices(operation, a, b, answer, rng) {
    return shuffle([answer, ...buildDistractors(operation, a, b, answer, rng)], rng);
  }

  function generateQuestion(operation, stageNumber, rng = Math.random) {
    const stages = GENERATORS[operation];
    const generator = stages?.[stageNumber - 1];
    if (!generator) {
      throw new Error(`Invalid arithmetic stage: ${operation}:${stageNumber}`);
    }

    const { a, b } = generator(rng);
    const answer = evaluate(operation, a, b);
    const operator = OPERATOR_SYMBOLS[operation];
    const choices = buildChoices(operation, a, b, answer, rng);

    return {
      operation,
      stage: stageNumber,
      a,
      b,
      operator,
      prompt: `${a} ${operator} ${b}`,
      answer,
      choices,
      correctIndex: choices.indexOf(answer),
    };
  }

  function createSession(operation, stageNumber, options = {}) {
    if (!getOperation(operation) || !getStage(operation, stageNumber)) {
      throw new Error(`Invalid arithmetic mission: ${operation}:${stageNumber}`);
    }

    const total = clampInt(Number(options.total) || SESSION_LENGTH, 1, 20);
    const rng = typeof options.rng === "function" ? options.rng : Math.random;
    const questions = [];

    for (let i = 0; i < total; i++) {
      let question = generateQuestion(operation, stageNumber, rng);
      let retries = 0;
      while (questions.length > 0 && question.prompt === questions[questions.length - 1].prompt && retries < 25) {
        question = generateQuestion(operation, stageNumber, rng);
        retries++;
      }
      questions.push(question);
    }

    return { operation, stage: stageNumber, total, questions };
  }

  function checkAnswer(question, value) {
    return Boolean(question) && Number(value) === question.answer;
  }

  return Object.freeze({
    STORAGE_KEY,
    SESSION_LENGTH,
    PASS_THRESHOLD,
    STAGE_COUNT,
    OPERATIONS,
    OPERATOR_SYMBOLS,
    evaluate,
    getOperation,
    getStages,
    getStage,
    generateQuestion,
    createSession,
    buildChoices,
    checkAnswer,
  });
});
