import { describe, expect, it } from "vitest";
import { buildPdModels } from "@/lib/engine/curves";
import { configuredEffectWindow, referenceWindows } from "@/lib/engine/effect-window";
import { buildExposureTiming } from "@/lib/engine/interaction-timing";
import type { Workspace, PdProfileRow } from "@/lib/db/workspace";
import type { AppData, CurveProfile, DoseLog, Substance } from "@/lib/pharma/types";

// Synthetic timings verify scope, not pharmacology or a patient response.
const oral = {
  id: "oral-profile", formulationId: "oral-product", route: "Oral", formulation: "Comprimido IR", release: "IR",
  effectOnsetMin: null, effectOnsetMax: null, comeUpDurationMin: null, comeUpDurationMax: null,
  peakDurationMin: null, peakDurationMax: null, offsetDurationMin: null, offsetDurationMax: null,
  effectTimelineSource: "", source: "",
} as CurveProfile;
const nasal = { ...oral, id: "nasal-profile", formulationId: "nasal-product", route: "Intranasal" };
const general = {
  id: "general-effect", substance_id: "sub", curve_profile_id: null, effect_name: "Alerta",
  peak_intensity: 40, onset_min: 30, peak_start_min: 60, peak_end_min: 120, offset_end_min: 240,
  residual_end_min: null, source_text: "Synthetic oral timing", category: "cognitivo",
} as PdProfileRow;

function result(profiles: CurveProfile[], route: string, pd: PdProfileRow[] = [general]) {
  const log = {
    id: "dose", substanceId: "sub", substanceName: "Metilfenidato IR", route,
    formulationId: route === "Oral" ? "oral-product" : "nasal-product", formulation: "Comprimido IR",
    at: "2026-01-01T12:00:00Z", structuredProduct: true,
  } as DoseLog;
  const data = { substances: [{ id: "sub", name: "Metilfenidato IR", generic: "Metilfenidato", curveProfiles: profiles }], logs: [log] } as AppData;
  return buildPdModels({ effects: [], pdProfiles: pd } as unknown as Workspace, data, [log.id], ["Alerta"]);
}

describe("PD timing follows the actual route and presentation", () => {
  it("does not attach an unbound oral timing to an unmatched intranasal event", () => {
    expect(result([oral], "Intranasal").models).toEqual([]);
    expect(result([oral], "Intranasal").unavailable[0]?.reason).toMatch(/via\/formulação/);
  });

  it("keeps legacy global timing usable when there is one unambiguous compatible profile", () => {
    const model = result([oral], "Oral").models[0]!;
    expect([model.onset, model.comeUpEnd, model.offsetEnd]).toEqual([30, 60, 240]);
  });

  it("does not transfer unbound temporal phases once multiple routes exist", () => {
    const output = result([oral, nasal], "Intranasal");
    expect(output.models).toEqual([]);
    expect(output.unavailable[0]?.reason).toMatch(/não identificam uma via/);
  });

  it("preserves the route's own visual phases without borrowing an unbound effect intensity", () => {
    const own = { ...nasal, effectOnsetMin: 2, effectOnsetMax: 2, comeUpDurationMin: 3, comeUpDurationMax: 3,
      peakDurationMin: 5, peakDurationMax: 5, offsetDurationMin: 10, offsetDurationMax: 10,
      effectTimelineSource: "Synthetic nasal timing" };
    expect(result([oral, own], "IN").models).toEqual([]);
    const window = configuredEffectWindow(own)!;
    expect([window.onset, window.peak, window.plateauEnd, window.end]).toEqual([2, 5, 10, 20]);
    expect(window.source).toBe("Synthetic nasal timing");
  });

  it("honors an explicit route-specific PD profile even without quantitative PK", () => {
    const bound = { ...general, curve_profile_id: nasal.id, onset_min: 2, peak_start_min: 5, peak_end_min: 8, offset_end_min: 15 };
    expect(result([oral, nasal], "Intranasal", [general, bound]).models[0]?.offsetEnd).toBe(15);
  });

  it("keeps saved community phases out of numeric clinical effect models", () => {
    const bound = { ...general, curve_profile_id: nasal.id, source_text: "https://psychonautwiki.org/wiki/Methylphenidate" };
    const output = result([nasal], "Intranasal", [bound]);
    expect(output.models).toEqual([]);
    expect(output.unavailable[0]?.reason).toMatch(/somente como referência visual/);
  });

  it.each([
    { onset_min: -1 }, { peak_start_min: 10 }, { offset_end_min: Number.NaN }, { residual_end_min: 100 },
  ])("rejects malformed PD times instead of drawing an invalid curve (%j)", (bad) => {
    const output = result([nasal], "Intranasal", [{ ...general, curve_profile_id: nasal.id, ...bad }]);
    expect(output.models).toEqual([]);
    expect(output.unavailable[0]?.reason).toMatch(/Fases PD inválidas/);
  });
});

it("normalizes oral aliases without exposing oral references to nasal or ambiguous routes", () => {
  const sub = { name: "Metilfenidato IR", generic: "Metilfenidato", curveProfiles: [] } as unknown as Substance;
  const windows = (route: string) => referenceWindows({ route, formulation: "IR" } as DoseLog, sub);
  expect(windows("via VO")).toEqual(windows("Oral"));
  expect(windows("IN")).toHaveLength(1);
  expect(windows("IN")[0]?.evidence).toBe("community");
  expect(windows("IN")[0]?.label).not.toMatch(/Sintomas de TDAH/);
  expect(windows("oral / intranasal")).toEqual([]);
});

it("offers the nasal community drawing without turning it into PK or a clinical interaction interval", () => {
  const sub = { id: "sub", name: "Metilfenidato", generic: "Metilfenidato", curveProfiles: [] } as unknown as Substance;
  const log = { id: "dose", substanceId: sub.id, substanceName: sub.name, route: "IN", formulation: "Comprimido IR",
    at: "2026-01-01T12:00:00Z", amount: "10", unit: "mg" } as DoseLog;
  expect(referenceWindows(log, sub)[0]?.evidence).toBe("community");
  const state = buildExposureTiming({ pdProfiles: [] } as unknown as Workspace, log, sub, [], Date.parse(log.at) + 60_000);
  expect(state.estimate).toBeNull();
  expect(state.timing.effectPhases).toEqual([]);
  expect(state.effect.intervals).toEqual([]);
  expect(state.effect.complete).toBe(false);
  expect(state.modeledEffects).toEqual([]);
});

it("draws an explicitly point-like peak and rejects malformed or incomplete phase intervals", () => {
  const own = { ...nasal, effectOnsetMin: 0, effectOnsetMax: 0, comeUpDurationMin: 5, comeUpDurationMax: 5,
    peakDurationMin: 0, peakDurationMax: 0, offsetDurationMin: 10, offsetDurationMax: 10 };
  const window = configuredEffectWindow(own)!;
  expect(window.schematic?.points).toEqual([[0, 0], [5, 1], [15, 0]]);
  expect(configuredEffectWindow({ ...own, comeUpDurationMin: 10, comeUpDurationMax: 5 })).toBeNull();
  expect(configuredEffectWindow({ ...own, offsetDurationMax: Number.NaN })).toBeNull();
  expect(configuredEffectWindow({ ...own, plateauDurationMin: 5, plateauDurationMax: null })).toBeNull();
});
