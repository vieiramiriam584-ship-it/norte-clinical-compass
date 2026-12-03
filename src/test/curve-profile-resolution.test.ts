import { describe, expect, it } from "vitest";
import { doseRowToLog } from "@/lib/db/adapter";
import type { DoseRow } from "@/lib/db/workspace";
import { effectWindows } from "@/lib/engine/effect-window";
import { visualPkProxyForDose } from "@/lib/engine/visual-pk-proxy";
import { buildReferenceSubstances } from "@/lib/pharma/catalog-seeds";
import { estimateCurve, matchCurveProfile, matchVisualCurveProfile, quantitativeProfileReason } from "@/lib/pharma/curve-engine";
import { canonicalExposureRoute } from "@/lib/pharma/dose-selection";
import type { CurveProfile, DoseLog, Substance } from "@/lib/pharma/types";

// Synthetic product identities and phase values exercise matching, not drug estimates.
const base = buildReferenceSubstances().find(s => s.id === "seed-clonidine")!;
const profile: CurveProfile = { ...base.curveProfiles![0]!, id: "reference", formulationId: null,
  formulation: "Comprimido IR", route: "Oral", release: "IR" };
const sub: Substance = { ...base, id: "synthetic-substance", curveProfiles: [profile], formulations: [] };
const log: DoseLog = { id: "synthetic-dose", substanceId: sub.id, substanceName: sub.name, demo: false,
  formulationId: "product", structuredProduct: true, formulation: "Comprimido IR", route: "Oral",
  amount: "1", unit: "comprimido", at: "2026-01-01T10:00:00Z", context: "", notes: "", effects: "",
  recordedProduct: { id: "product", label: "Comprimido IR", release: "IR", technology: "IR", route: "Oral" } };

describe("frozen product identity to curve resolution", () => {
  it("restores an unbound documentary visual profile without admitting it to quantitative matching", () => {
    const before = JSON.stringify({ sub, log });
    expect(matchCurveProfile(sub, log)).toBeNull();
    expect(estimateCurve(sub, log, Date.parse(log.at) + 60_000)).toBeNull();
    expect(matchVisualCurveProfile(sub, log)?.id).toBe(profile.id);
    expect(visualPkProxyForDose(sub, log)?.profile.model).toBe("temporal_proxy");
    expect(JSON.stringify({ sub, log })).toBe(before);
  });

  it("uses the frozen presentation even if today's product card has another label or release", () => {
    const edited = { ...sub, formulations: [{ id: "product", presentation: "Comprimido XR", route: "Oral",
      releaseMechanism: "XR", absorptionNotes: "", foodEffect: "", manipulationCautions: "", source: "" }] };
    expect(matchVisualCurveProfile(edited, log)?.id).toBe(profile.id);
    expect(matchVisualCurveProfile({ ...edited, curveProfiles: [{ ...profile, release: "XR", formulation: "Comprimido XR" }] }, log)).toBeNull();
  });

  it("does not pick a reference on route alone, guess generic tablet release, or resolve duplicate candidates", () => {
    expect(matchVisualCurveProfile(sub, { ...log, formulation: "Produto desconhecido", recordedProduct: { id: "product" } })).toBeNull();
    expect(matchVisualCurveProfile({ ...sub, curveProfiles: [{ ...profile, formulation: "Comprimido" }] },
      { ...log, formulation: "Comprimido", recordedProduct: { id: "product", presentation: "Comprimido" } })).toBeNull();
    expect(matchVisualCurveProfile({ ...sub, curveProfiles: [profile, { ...profile, id: "duplicate" }] }, log)).toBeNull();
    expect(matchVisualCurveProfile({ ...sub, curveProfiles: [{ ...profile, formulationId: "different-product" }] }, log)).toBeNull();
  });

  it("does not collapse a different documented preparation into a generic tablet reference", () => {
    const different = { ...log, formulation: "Comprimido mastigável IR", recordedProduct: {
      id: "product", versionAt: "2025-01-01T10:00:00Z", label: "Comprimido mastigável IR", release: "IR" } };
    expect(matchVisualCurveProfile(sub, different)).toBeNull();
  });

  it("rejects changed or conflicting historical release even when the profile has the same formulation FK", () => {
    const bound = { ...sub, curveProfiles: [{ ...profile, formulationId: "product", release: "XR", formulation: "Comprimido XR" }] };
    expect(matchCurveProfile(bound, log)).toBeNull();
    expect(matchVisualCurveProfile(bound, log)).toBeNull();
    const conflicting = { ...log, recordedProduct: { ...log.recordedProduct, release: "XR" } };
    expect(matchCurveProfile({ ...sub, curveProfiles: [{ ...profile, formulationId: "product" }] }, conflicting)).toBeNull();
    expect(matchVisualCurveProfile(sub, conflicting)).toBeNull();
    expect(matchVisualCurveProfile(sub, { ...log, recordedProduct: { ...log.recordedProduct, id: "other-product" } })).toBeNull();
    expect(matchVisualCurveProfile({ ...sub, curveProfiles: [{ ...profile, formulation: "Comprimido XR", release: "IR" }] }, log)).toBeNull();
  });

  it("carries only frozen identity strings through the adapter and keeps the actual route independent", () => {
    const row = { id: "dose", formulation_id: "product", formulation: "Metilfenidato Intranasal — uso intranasal (não aprovado)",
      route: "Intranasal", product_snapshot: { id: "product", version_at: "v1", label: "Metilfenidato Intranasal",
        presentation: "Comprimido IR", route: "Oral", release_type: "IR", product_spec: { version: 1, technology: "IR", form: "comprimido" } } } as unknown as DoseRow;
    const result = doseRowToLog(row);
    expect(result.route).toBe("Intranasal");
    expect(result.structuredProduct).toBe(true);
    expect(result.recordedProduct).toEqual({ id: "product", versionAt: "v1", label: "Metilfenidato Intranasal",
      presentation: "Comprimido IR", route: "Oral", release: "IR", technology: "IR" });
    expect(doseRowToLog({ ...row, product_snapshot: { label: 12, release_type: null, product_spec: [] } } as unknown as DoseRow).recordedProduct).toBeUndefined();
  });

  it("resolves the generated nasal label to its own saved IR phases while keeping nasal PK unknown", () => {
    const nasal: CurveProfile = { ...profile, id: "nasal-document", route: "Intranasal",
      formulation: "Comprimido IR por via intranasal (não aprovado)", tmaxMin: null, tmaxMax: null,
      halfLifeMin: null, halfLifeMax: null, source: "Fixture documental sintético", effectTimelineSource: "Fases do fixture sintético",
      effectOnsetMin: 5, effectOnsetMax: 5, comeUpDurationMin: 10, comeUpDurationMax: 10,
      peakDurationMin: 20, peakDurationMax: 20, plateauDurationMin: null, plateauDurationMax: null,
      offsetDurationMin: 30, offsetDurationMax: 30 };
    const methyl: Substance = { ...sub, name: "Metilfenidato IR", generic: "Cloridrato de metilfenidato", curveProfiles: [profile, nasal] };
    const exposure: DoseLog = { ...log, substanceName: methyl.name, route: "IN",
      formulation: "Metilfenidato Intranasal — uso intranasal (não aprovado)",
      recordedProduct: { id: "product", label: "Metilfenidato Intranasal", release: "IR", route: "Oral" } };
    expect(matchCurveProfile(methyl, exposure)).toBeNull();
    expect(matchVisualCurveProfile(methyl, exposure)?.id).toBe(nasal.id);
    expect(effectWindows(exposure, methyl, []).some(w => w.schematic?.provenance === "perfil_cadastrado")).toBe(true);
    expect(visualPkProxyForDose(methyl, exposure)).toBeNull();
    expect(matchVisualCurveProfile({ ...methyl, curveProfiles: [profile] }, exposure)).toBeNull();
    expect(matchVisualCurveProfile(methyl, { ...exposure, recordedProduct: { ...exposure.recordedProduct, release: "XR" } })).toBeNull();
  });

  it("understands LP as modified release without treating it as immediate", () => {
    const lp = { ...log, formulation: "Comprimido LP", recordedProduct: { id: "product", label: "Comprimido LP", release: "LP" } };
    expect(matchVisualCurveProfile(sub, lp)).toBeNull();
    expect(matchVisualCurveProfile({ ...sub, curveProfiles: [{ ...profile, formulation: "Comprimido XR", release: "XR" }] }, lp)?.id).toBe(profile.id);
  });

  it.each(["IN", "via IN", "Intranasal"])("does not bypass oral-source PK rejection with route %s", (route) => {
    const nasal = { ...profile, route, label: "Metilfenidato IR", source: "DailyMed — produto oral" };
    const methyl = { ...sub, name: "Metilfenidato IR", generic: "Cloridrato de metilfenidato", curveProfiles: [nasal] };
    const exposure = { ...log, route };
    expect(matchVisualCurveProfile(methyl, exposure)?.id).toBe(nasal.id);
    expect(visualPkProxyForDose(methyl, exposure)).toBeNull();
    expect(quantitativeProfileReason(nasal)).toContain("Bula de produto oral não sustenta PK");
    expect(estimateCurve(methyl, { ...exposure, formulationId: undefined, structuredProduct: false })).toBeNull();
  });
});

describe("one route vocabulary across exposure and curve matching", () => {
  it.each([["IN", "intranasal"], ["via IN", "intranasal"], ["insufflated", "intranasal"],
    ["Intranasal · uso não aprovado", "intranasal"], ["per os", "oral"], ["VO", "oral"],
    ["via IV", "intravenous"], ["IM", "intramuscular"], ["SC", "subcutaneous"],
    ["SL", "sublingual"], ["Transdérmica", "transdermal"]])("normalizes %s", (input, output) => {
    expect(canonicalExposureRoute(input)).toBe(output);
  });
  it("does not pick one route from an ambiguous mixed label", () => {
    expect(canonicalExposureRoute("Oral / Intranasal")).toBe("oral / intranasal");
    expect(matchVisualCurveProfile(sub, { ...log, route: "Oral / Intranasal" })).toBeNull();
    expect(canonicalExposureRoute("IN / oral")).toBe("in / oral");
    expect(matchVisualCurveProfile(sub, { ...log, route: "IN / oral" })).toBeNull();
  });

  it("normalizes existing documentary powder aliases without crossing routes or presentations", () => {
    const cocaine = { ...sub, name: "Cocaína", generic: "Cocaína", curveProfiles: [
      { ...profile, route: "Intranasal", formulation: "Cocaína pó intranasal" },
    ] };
    const exposure = { ...log, formulationId: undefined, structuredProduct: false, recordedProduct: undefined,
      route: "IN", formulation: "Pó" };
    expect(matchVisualCurveProfile(cocaine, exposure)?.id).toBe(profile.id);
    expect(matchVisualCurveProfile(cocaine, { ...exposure, route: "IV" })).toBeNull();
    expect(matchVisualCurveProfile(cocaine, { ...exposure, formulation: "Solução" })).toBeNull();
  });
});
