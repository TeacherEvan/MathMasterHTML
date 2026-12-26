// src/scripts/practice/practice-stats-page.js — local practice dashboard UI.
(function () {
  "use strict";

  const elements = {};
  let activeMode = "add-sub";

  const dateFormatter = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  function byId(id) {
    return document.getElementById(id);
  }

  function cacheElements() {
    Object.assign(elements, {
      cards: byId("ps-cards"),
      tabs: Array.from(document.querySelectorAll("#ps-tabs .ls-tab")),
      factsBody: byId("ps-facts")?.querySelector("tbody"),
      factsEmpty: byId("ps-facts-empty"),
      sessions: byId("ps-sessions"),
      sessionsEmpty: byId("ps-sessions-empty"),
      exportJson: byId("ps-export-json"),
      exportCsv: byId("ps-export-csv"),
      clear: byId("ps-clear"),
    });
  }

  function modeLabel(mode) {
    return window.PracticeProblems?.getModeLabel(mode) || mode;
  }

  function formatPercent(accuracy) {
    return `${Math.max(0, Math.min(100, Number(accuracy) || 0))}%`;
  }

  function formatMs(ms) {
    const value = Math.max(0, Number(ms) || 0);
    return value < 1000 ? `${Math.round(value)} ms` : `${(value / 1000).toFixed(1)} s`;
  }

  function createCard(label, value, sub) {
    const card = document.createElement("article");
    card.className = "ls-card";
    const title = document.createElement("h3");
    title.textContent = label;
    const number = document.createElement("p");
    number.className = "value";
    number.textContent = value;
    const detail = document.createElement("p");
    detail.className = "sub";
    detail.textContent = sub;
    card.append(title, number, detail);
    return card;
  }

  function renderCards(summary) {
    elements.cards.textContent = "";
    Object.entries(summary.modes).forEach(([mode, stats]) => {
      elements.cards.appendChild(
        createCard(
          modeLabel(mode),
          formatPercent(stats.accuracy),
          `${stats.correct} / ${stats.attempts} correct · best streak ${stats.bestStreak} · ${stats.factCount} facts tracked`,
        ),
      );
    });
    elements.cards.appendChild(
      createCard(
        "Recorded sessions",
        String(summary.overall.sessions),
        `${summary.overall.correct} / ${summary.overall.attempts} total correct`,
      ),
    );
  }

  function renderFacts(stats) {
    elements.factsBody.textContent = "";
    const facts = Object.entries(stats.facts)
      .map(([key, fact]) => ({
        key,
        ...fact,
        accuracy: fact.attempts ? Math.round((fact.correct / fact.attempts) * 100) : 0,
      }))
      .sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts)
      .slice(0, 60);

    facts.forEach((fact) => {
      const row = document.createElement("tr");
      const values = [
        fact.key,
        String(fact.correct),
        String(fact.attempts),
        formatPercent(fact.accuracy),
        formatMs(fact.avgMs),
      ];
      values.forEach((value, index) => {
        const cell = document.createElement("td");
        cell.textContent = value;
        if (index === 3 && fact.accuracy < 70 && fact.attempts > 1) {
          cell.className = "ps-weak";
        }
        row.appendChild(cell);
      });
      elements.factsBody.appendChild(row);
    });

    elements.factsEmpty.hidden = facts.length > 0;
    byId("ps-facts").hidden = facts.length === 0;
  }

  function renderSessions(sessions) {
    elements.sessions.textContent = "";
    sessions.forEach((session) => {
      const item = document.createElement("li");
      item.className = "ps-session";
      const label = document.createElement("span");
      label.textContent = `${modeLabel(session.mode)} · ${dateFormatter.format(new Date(session.endedAt))}`;
      const score = document.createElement("span");
      score.className = "ps-session-score";
      score.textContent = `${session.correct}/${session.questions} · ${formatMs(session.durationMs)}`;
      item.append(label, score);
      elements.sessions.appendChild(item);
    });
    elements.sessionsEmpty.hidden = sessions.length > 0;
  }

  function render() {
    if (!window.PlayerStorage?.getPracticeSummary) return;
    const summary = window.PlayerStorage.getPracticeSummary();
    renderCards(summary);
    renderFacts(window.PlayerStorage.getPracticeStats(activeMode));
    renderSessions(summary.sessions);
    elements.tabs.forEach((tab) => {
      const isSelected = tab.dataset.mode === activeMode;
      tab.setAttribute("aria-selected", String(isSelected));
      tab.tabIndex = isSelected ? 0 : -1;
    });
  }

  function download(filename, contents, type) {
    const blob = new Blob([contents], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function sanitizeCsvCell(value) {
    const text = String(value ?? "");
    const neutralized =
      /^[=+\-@\t\r]/.test(text) && !/^-?\d+(?:\.\d+)?$/.test(text)
        ? `'${text}`
        : text;
    return `"${neutralized.replaceAll('"', '""')}"`;
  }

  function exportJson() {
    const data = window.PlayerStorage.getPracticeStats();
    download("mathmaster-practice-stats.json", JSON.stringify(data, null, 2), "application/json");
  }

  function exportCsv() {
    const stats = window.PlayerStorage.getPracticeStats();
    const rows = [["mode", "fact", "attempts", "correct", "accuracy", "avgMs", "lastSeen"]];
    Object.entries(stats.modes).forEach(([mode, modeStats]) => {
      Object.entries(modeStats.facts).forEach(([fact, entry]) => {
        const accuracy = entry.attempts
          ? Math.round((entry.correct / entry.attempts) * 100)
          : 0;
        rows.push([
          mode,
          fact,
          entry.attempts,
          entry.correct,
          accuracy,
          entry.avgMs,
          entry.lastSeen ? new Date(entry.lastSeen).toISOString() : "",
        ]);
      });
    });
    const csv = rows
      .map((row) => row.map(sanitizeCsvCell).join(","))
      .join("\n");
    download("mathmaster-practice-facts.csv", csv, "text/csv");
  }

  function clearStats() {
    if (!window.confirm("Clear local practice stats on this device?")) return;
    window.PlayerStorage.resetPracticeStats();
    render();
  }

  function handleTabKeydown(event) {
    const tabs = elements.tabs;
    if (!tabs.length) return;
    const currentIndex = tabs.findIndex((tab) => tab === event.currentTarget);
    if (currentIndex === -1) return;

    let nextIndex = -1;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % tabs.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    }

    if (nextIndex === -1) return;
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    activeMode = nextTab.dataset.mode;
    render();
    nextTab.focus();
  }

  function init() {
    cacheElements();
    if (!elements.cards || !elements.factsBody || !elements.sessions) return;
    window.PlayerStorage?.init?.();
    elements.tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        activeMode = tab.dataset.mode;
        render();
      });
      tab.addEventListener("keydown", handleTabKeydown);
    });
    elements.exportJson?.addEventListener("click", exportJson);
    elements.exportCsv?.addEventListener("click", exportCsv);
    elements.clear?.addEventListener("click", clearStats);
    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  window.PracticeStatsPage = { render };
})();
