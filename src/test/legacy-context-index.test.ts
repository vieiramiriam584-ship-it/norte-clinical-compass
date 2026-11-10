import { describe, expect, it } from "vitest";
import { buildReferenceSubstances } from "../lib/pharma/catalog-seeds";
import { indexNarrativeContext, summarizeNarrativeContext } from "../lib/pharma/context-index";
import type { AppData } from "../lib/pharma/types";

const substances = buildReferenceSubstances();

const base: AppData = {
  version: 1,
  sessions: [],
  substances,
  logs: [],
  vitals: [],
  interactionReviews: [],
  settings: { displayName: "", units: [], effectCategories: [], tags: [], releaseTypes: [] },
};

describe("índice narrativo compartilhado", () => {
  const now = Date.parse("2026-11-09T15:00:00.000Z");

  it("indexes session text, timed check-ins, dose notes and vital observations", () => {
    const data: AppData = {
      ...base,
      sessions: [{
        id: "session-1", title: "Sessão", at: "2026-11-09T10:00:00.000Z",
        location: "", text: "Após clonazepam, senti sonolência.", isFavorite: false,
        timedNotes: [{ at: "2026-11-09T10:30:00.000Z", text: "Tontura leve." }],
        ratings: [{ label: "Intensidade", value: "4/10" }],
      }],
      logs: [{
        id: "dose-1", demo: false, substanceId: null, substanceName: "Clonidina",
        amount: "0.3", unit: "mg", formulation: "Comprimido IR", route: "Oral",
        at: "2026-11-09T09:00:00.000Z", context: "", notes: "Registro com palpitações relatadas.",
        effects: "", toleranceContext: "",
      }],
      vitals: [{
        id: "vital-1", demo: false, sys: 124, dia: 82, hr: 76,
        at: "2026-11-09T09:15:00.000Z", position: "Sentado",
        notes: "Sem dor no peito.",
      }],
    };
    const entries = indexNarrativeContext(data, 30, now);
    expect(entries.length).toBeGreaterThanOrEqual(5);
    expect(entries.some((entry) => entry.mentionedSubstances.includes("Clonazepam"))).toBe(true);
    expect(entries.some((entry) => entry.reportedTopics.includes("sonolência"))).toBe(true);
    expect(entries.some((entry) => entry.reportedTopics.includes("tontura"))).toBe(true);
    expect(entries.some((entry) => entry.reportedTopics.includes("palpitações"))).toBe(true);
    expect(entries.some((entry) => entry.sourceKind === "sinal vital")).toBe(true);
  });

  it("does not convert a note into a dose or assert causality", () => {
    const data: AppData = {
      ...base,
      sessions: [{
        id: "session-2", title: "Nota", at: "2026-11-09T12:00:00.000Z",
        location: "", text: "Talvez a tontura tenha relação com clonidina.", isFavorite: false,
        timedNotes: [], ratings: [],
      }],
    };
    const entry = indexNarrativeContext(data, 30, now)[0]!;
    expect(entry.sourceKind).toBe("sessão");
    expect(entry.mentionedSubstances).toContain("Clonidina");
    expect(entry.reportedTopics).toContain("tontura");
    expect(entry.topicFindings.find((item) => item.topic === "tontura")?.assertion).toBe("incerto");
    expect(data.logs).toHaveLength(0);
  });

  it("distinguishes explicitly denied symptoms from reported symptoms", () => {
    const data: AppData = {
      ...base,
      sessions: [{
        id: "session-negation", title: "Nota", at: "2026-11-09T12:00:00.000Z",
        location: "", text: "Sem dor no peito, mas tive tontura ontem.", isFavorite: false,
        timedNotes: [], ratings: [],
      }],
    };
    const entry = indexNarrativeContext(data, 30, now)[0]!;
    expect(entry.topicFindings.find((item) => item.topic === "dor torácica")?.assertion).toBe("negado");
    expect(entry.topicFindings.find((item) => item.topic === "tontura")?.assertion).toBe("relatado");
    expect(entry.timeReferences).toContain("ontem");
  });

  it("summarizes topics and mentioned substances", () => {
    const entries = indexNarrativeContext({
      ...base,
      sessions: [{
        id: "session-3", title: "Nota", at: "2026-11-09T12:00:00.000Z",
        location: "", text: "Clonazepam e clonidina; sonolência e tontura.", isFavorite: false,
        timedNotes: [], ratings: [],
      }],
    }, 30, now);
    const summary = summarizeNarrativeContext(entries);
    expect(summary.entryCount).toBe(1);
    expect(summary.topicCounts.map(([topic]) => topic)).toEqual(expect.arrayContaining(["sonolência","tontura"]));
  });
});
