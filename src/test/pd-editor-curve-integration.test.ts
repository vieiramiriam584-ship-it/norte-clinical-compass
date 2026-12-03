import { describe, expect, it } from "vitest";
import { buildPdModels, pdValueAt } from "@/lib/engine/curves";
import type { Workspace } from "@/lib/db/workspace";
import type { AppData, CurveProfile } from "@/lib/pharma/types";

// Synthetic values exercise the persisted editor → effect-curve contract.
// They are not a pharmacological reference or an individual prediction.
const at = "2026-01-01T12:00:00Z";
const profile = {
  id: "oral-profile", formulationId: "oral", route: "Oral", formulation: "A IR", release: "IR",
  effectOnsetMin: 10, effectOnsetMax: 10, comeUpDurationMin: 20, comeUpDurationMax: 20,
  peakDurationMin: 30, peakDurationMax: 30, plateauDurationMin: null, plateauDurationMax: null,
  offsetDurationMin: 40, offsetDurationMax: 40, afterEffectsMin: null, afterEffectsMax: null,
  effectTimelineSource: "Synthetic test fixture", tmaxMin: 60, tmaxMax: 90,
  halfLifeMin: 120, halfLifeMax: 240,
} as CurveProfile;
const data = {
  substances: [{ id: "s", name: "A", generic: "A", curveProfiles: [profile] }],
  logs: [{ id: "dose", substanceId: "s", substanceName: "A", formulationId: "oral",
    formulation: "A IR", route: "Oral", at, structuredProduct: true }],
} as unknown as AppData;
const workspace = (intensity: number): Workspace => ({
  effects: [{ id: "general", substance_id: "s", dose_entry_id: null, effect_name: "Alerta",
    information_type: "referencia", intensity: 90, category: "cognitivo" }],
  pdProfiles: [
    { id: "oral-effect", substance_id: "s", curve_profile_id: "oral-profile", effect_name: "Alerta",
      peak_intensity: intensity, onset_min: null, peak_start_min: null, peak_end_min: null,
      offset_end_min: null, residual_end_min: null, source_text: "Synthetic test fixture" },
    { id: "other-effect", substance_id: "s", curve_profile_id: "other-profile", effect_name: "Outro efeito",
      peak_intensity: 100, onset_min: 0, peak_start_min: 1, peak_end_min: 10, offset_end_min: 20 },
  ],
} as unknown as Workspace);

describe("saved effect intensity reaches the matching formulation curve", () => {
  it("updates the 0–100 magnitude while preserving phase times and PK values", () => {
    const original = JSON.stringify(data);
    const before = buildPdModels(workspace(25), data, ["dose"]).models[0]!;
    const after = buildPdModels(workspace(75), data, ["dose"]).models[0]!;
    const peakTime = Date.parse(at) + 45 * 60_000;
    expect(pdValueAt(before, peakTime)).toBe(25);
    expect(pdValueAt(after, peakTime)).toBe(75);
    expect([after.onset, after.comeUpEnd, after.peakEnd, after.offsetEnd])
      .toEqual([before.onset, before.comeUpEnd, before.peakEnd, before.offsetEnd]);
    expect(JSON.stringify(data)).toBe(original);
  });

  it("keeps explicit zero instead of inheriting a general effect rating", () => {
    const result = buildPdModels(workspace(0), data, ["dose"]);
    expect(result.models.some(m => m.effect === "Alerta")).toBe(false);
    expect(result.unavailable.find(m => m.effect === "Alerta")?.reason).toContain("0/100");
    expect(result.models.every(m => m.category === "cronologia")).toBe(true);
  });

  it("does not borrow effect profiles from another formulation", () => {
    const result = buildPdModels(workspace(25), data, ["dose"]);
    expect(result.models.map(m => m.effect)).toEqual(["Alerta"]);
    expect(result.models[0]?.formulationId).toBe("oral");
    expect(pdValueAt(result.models[0]!, Date.parse(at) - 1)).toBe(0);
  });
});
