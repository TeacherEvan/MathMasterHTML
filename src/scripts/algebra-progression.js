// src/scripts/algebra-progression.js
// Pure Algebra route progression logic (no DOM, storage, or network access).
// Shared by level-select, the game intermission modal, and Node unit tests.

(function (root, factory) {
  "use strict";

  const api = factory();

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  root.AlgebraProgression = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const TOTAL_PROBLEMS = 50;
  const NEXT_ROUTE_THRESHOLD = 5;
  const MILESTONES = Object.freeze([1, 5, 15, 30, 50]);

  const ROUTES = Object.freeze([
    Object.freeze({
      key: "beginner",
      ordinal: "01",
      label: "Foundations",
      pressure: "1x",
      nextLevelKey: "warrior",
      nextLevelLabel: "Mixed Ops",
    }),
    Object.freeze({
      key: "warrior",
      ordinal: "02",
      label: "Mixed Ops",
      pressure: "1.5x",
      nextLevelKey: "master",
      nextLevelLabel: "Division",
    }),
    Object.freeze({
      key: "master",
      ordinal: "03",
      label: "Division",
      pressure: "2x",
      nextLevelKey: null,
      nextLevelLabel: null,
    }),
  ]);

  function getRouteMeta(levelKey) {
    return ROUTES.find((route) => route.key === levelKey) || ROUTES[0];
  }

  function getCompletedCount(levelKey, profile) {
    const raw = profile?.levels?.[levelKey]?.problemsCompleted;
    return Math.max(0, Math.min(TOTAL_PROBLEMS, Math.floor(Number(raw) || 0)));
  }

  function getNextMilestone(completed) {
    for (const milestone of MILESTONES) {
      if (completed < milestone) return milestone;
    }
    return TOTAL_PROBLEMS;
  }

  function getRouteProgression(levelKey, profile = null) {
    const meta = getRouteMeta(levelKey);
    const problemsCompleted = getCompletedCount(meta.key, profile);
    const nextMilestone = getNextMilestone(problemsCompleted);
    const progressPct = Math.min(100, Math.round((problemsCompleted / TOTAL_PROBLEMS) * 100));
    const remainingForNextRoute = meta.nextLevelKey
      ? Math.max(0, NEXT_ROUTE_THRESHOLD - problemsCompleted)
      : 0;
    const nextRouteReady = Boolean(meta.nextLevelKey) && problemsCompleted >= NEXT_ROUTE_THRESHOLD;

    let statusText;
    let cueText;

    if (problemsCompleted >= TOTAL_PROBLEMS) {
      statusText = `Mastered (${problemsCompleted}/${TOTAL_PROBLEMS})`;
      cueText = meta.nextLevelLabel
        ? `${meta.nextLevelLabel} ready — Route complete!`
        : "All Algebra routes mastered!";
    } else if (meta.nextLevelKey) {
      if (nextRouteReady) {
        statusText = `${problemsCompleted}/${TOTAL_PROBLEMS} solved · ${meta.nextLevelLabel} ready`;
        cueText = `${meta.nextLevelLabel} ready! Try Route ${meta.key === "beginner" ? "02" : "03"}`;
      } else {
        statusText = `${problemsCompleted}/${TOTAL_PROBLEMS} solved`;
        cueText = `Next: solve ${remainingForNextRoute} more to ready ${meta.nextLevelLabel}`;
      }
    } else {
      statusText = `${problemsCompleted}/${TOTAL_PROBLEMS} solved`;
      cueText =
        problemsCompleted === 0
          ? `Highest pressure (${meta.pressure}) · Milestone: ${nextMilestone}`
          : `${nextMilestone - problemsCompleted} more to reach milestone ${nextMilestone}`;
    }

    return {
      levelKey: meta.key,
      ordinal: meta.ordinal,
      label: meta.label,
      pressure: meta.pressure,
      nextLevelKey: meta.nextLevelKey,
      nextLevelLabel: meta.nextLevelLabel,
      problemsCompleted,
      totalProblems: TOTAL_PROBLEMS,
      progressPct,
      nextMilestone,
      remainingForNextRoute,
      nextRouteReady,
      statusText,
      cueText,
    };
  }

  function getAllRoutesProgression(profile = null) {
    const routes = {};
    let recommendedRoute = "master";

    for (const route of ROUTES) {
      const info = getRouteProgression(route.key, profile);
      routes[route.key] = info;
      if (recommendedRoute === "master" && route.nextLevelKey && !info.nextRouteReady) {
        recommendedRoute = route.key;
      }
    }

    return { routes, recommendedRoute };
  }

  return Object.freeze({
    TOTAL_PROBLEMS,
    NEXT_ROUTE_THRESHOLD,
    MILESTONES,
    ROUTES,
    getRouteProgression,
    getAllRoutesProgression,
  });
});
