import { describe, expect, it } from "vitest";
import type { CurveRow } from "@/lib/db/workspace";
import {
  fillEmptyMethylphenidateNasalTiming,
  methylphenidateNasalReferenceEligibility,
  METHYLPHENIDATE_NASAL_REFERENCE as reference,
} from "@/lib/pharma/methylphenidate-nasal-reference";

const molecule = { name: "Metilfenidato IR", generic: "Cloridrato de metilfenidato" };
const identity = { route: "Intranasal", formulation: "Comprimido IR" };
const row: Partial<CurveRow> = { route: "Intranasal", formulation: "Comprimido IR", release: "IR", label: "Apresentação A" };

describe("intranasal methylphenidate editorial reference", () => {
  it("retains the verified original intervals and the disagreement with editorial total", () => {
    expect(reference.durationsMinutes).toEqual({
      onset: { min: 5, max: 20 }, comeup: { min: 15, max: 40 }, peak: { min: 30, max: 45 },
      offset: { min: 120, max: 240 }, total: { min: 120, max: 240 }, afterEffects: { min: 60, max: 240 },
    });
    expect(reference.phaseSumMinutes).toEqual({ min: 170, max: 345 });
    expect(reference.datasetUrl).toContain("/8224449a62e26ffd448aade0a7079b005fdd9d37/app/src/main/assets/Substances.json");
    expect(reference.sourceUrl).toBe("https://psychonautwiki.org/wiki/Methylphenidate");
  });

  it.each(["Intranasal", "IN", "via IN", "insufflated"])("requires an explicit nasal route (%s)", route => {
    expect(methylphenidateNasalReferenceEligibility(molecule, { ...identity, route }).eligible).toBe(true);
  });

  it.each(["Oral", "IV", "Oral / Intranasal", ""])("rejects another or ambiguous route (%s)", route => {
    expect(methylphenidateNasalReferenceEligibility(molecule, { ...identity, route }).eligible).toBe(false);
  });

  it.each(["Dexmetilfenidato", "Dexmethylphenidate", "d-MPH", "d methylphenidate", "l-methylphenidate", "Serdexmethylphenidate", "Focalin", "4F-MPH", "Ethylphenidate", "Isopropylphenidate"])("does not substitute %s for the racemate", name => {
    expect(methylphenidateNasalReferenceEligibility({ name, generic: "Methylphenidate" }, identity).eligible).toBe(false);
  });

  it("accepts explicitly racemic d,l wording without classifying it as a single enantiomer", () => {
    expect(methylphenidateNasalReferenceEligibility({ name: "d,l-methylphenidate" }, identity).eligible).toBe(true);
  });

  it("does not let a product label replace the identified molecule", () => {
    const labeled = { ...identity, label: "Metilfenidato IR", recordedProduct: { label: "Ritalina IR", release: "IR" } };
    expect(methylphenidateNasalReferenceEligibility({ name: "Clonidina", generic: "Clonidine" }, labeled).eligible).toBe(false);
    expect(methylphenidateNasalReferenceEligibility(undefined, labeled).eligible).toBe(true);
    expect(methylphenidateNasalReferenceEligibility(undefined, identity).eligible).toBe(false);
    expect(methylphenidateNasalReferenceEligibility(molecule, { ...identity, label: "Focalin IR" }).eligible).toBe(false);
  });

  it("requires release evidence from the event and accepts the original oral product with actual nasal use", () => {
    expect(methylphenidateNasalReferenceEligibility(molecule, { route: "Intranasal", formulation: "Comprimido" }).eligible).toBe(false);
    const event = { route: "IN", formulationId: "product-a", formulation: "Produto A",
      recordedProduct: { id: "product-a", route: "Oral", release: "IR", technology: "IR" } };
    expect(methylphenidateNasalReferenceEligibility(molecule, event).eligible).toBe(true);
    expect(methylphenidateNasalReferenceEligibility(molecule, { ...event, formulationId: "product-b" }).eligible).toBe(false);
    expect(methylphenidateNasalReferenceEligibility(molecule, { ...event, recordedProduct: { ...event.recordedProduct, technology: "XR" } }).eligible).toBe(false);
  });

  it.each(["XR", "OROS", "liberação prolongada", "IR / XR", "bifásica", "Concerta"])("rejects modified or conflicting release %s", release => {
    expect(methylphenidateNasalReferenceEligibility(molecule, { ...identity, release }).eligible).toBe(false);
  });

  it("proposes only subjective timings and provenance, leaving PK, dose and plateau unknown", () => {
    const before = JSON.stringify(row);
    const plan = fillEmptyMethylphenidateNasalTiming(row, molecule);
    expect(plan.eligible).toBe(true);
    expect(plan.filledFields).toHaveLength(12);
    expect(plan.patch).toMatchObject({ effect_onset_min: 5, effect_onset_max: 20, come_up_min: 15, come_up_max: 40,
      peak_duration_min: 30, peak_duration_max: 45, offset_duration_min: 120, offset_duration_max: 240,
      subjective_total_min: 120, subjective_total_max: 240, after_effects_min: 60, after_effects_max: 240,
      effect_timeline_confidence: "nao_verificado" });
    for (const key of ["tmax_min", "half_life_min", "ka_per_min", "absorption_lag_min", "effect_duration_min", "plateau_min", "reference_dose", "dose_scaling", "source", "limitations"])
      expect(plan.patch).not.toHaveProperty(key);
    expect(plan.patch.effect_timeline_source).toContain(reference.datasetUrl);
    expect(plan.patch.effect_timeline_limitations).toContain(reference.provenanceMarker);
    expect(JSON.stringify(row)).toBe(before);
  });

  it.each(["parcial","verificado"])("preserves existing zero, source text, confidence %s, display units and every PK value", confidence => {
    const saved = { ...row, effect_onset_min: 0, effect_onset_max: 0, offset_duration_min: 135, offset_duration_max: 215,
      tmax_min: 77, tmax_max: 99, half_life_min: 222, half_life_max: 333, source: "PK pessoal", limitations: "Limite PK",
      effect_timeline_source: "Minha referência anterior", effect_timeline_confidence: confidence, effect_timeline_limitations: "Meu contexto",
      timeline_units: { offset_duration: "min", tmax: "h", subjective_total: "s" } } as Partial<CurveRow>;
    const plan = fillEmptyMethylphenidateNasalTiming(saved, molecule);
    const merged = { ...saved, ...plan.patch };
    expect(merged).toMatchObject({ effect_onset_min: 0, effect_onset_max: 0, offset_duration_min: 135, offset_duration_max: 215,
      tmax_min: 77, tmax_max: 99, half_life_min: 222, half_life_max: 333, source: "PK pessoal", limitations: "Limite PK",
      effect_timeline_confidence: confidence, timeline_units: { offset_duration: "min", tmax: "h", subjective_total: "s" } });
    expect(plan.preservedFields).toContain("effect_onset_min");
    expect(merged.effect_timeline_source).toContain("Minha referência anterior");
    expect(merged.effect_timeline_source).toContain(reference.sourceUrl);
    expect(merged.effect_timeline_limitations).toContain("Meu contexto");
    expect(merged.effect_timeline_limitations).toContain("A confiança anteriormente cadastrada não valida");
  });

  it("leaves a conflicting partial interval untouched and can fill other compatible empty ranges", () => {
    const plan = fillEmptyMethylphenidateNasalTiming({ ...row, effect_onset_min: 40, effect_onset_max: null,
      come_up_min: null, come_up_max: 10, peak_duration_min: 35, peak_duration_max: null }, molecule);
    expect(plan.conflicts).toHaveLength(2);
    expect(plan.patch).not.toHaveProperty("effect_onset_max");
    expect(plan.patch).not.toHaveProperty("come_up_min");
    expect(plan.patch).not.toHaveProperty("peak_duration_min");
    expect(plan.patch.peak_duration_max).toBe(45);
    expect(plan.patch.offset_duration_min).toBe(120);
  });

  it("is idempotent and preserves all modifications after a fill", () => {
    const first = fillEmptyMethylphenidateNasalTiming(row, molecule);
    const edited = { ...row, ...first.patch, effect_onset_min: 7, effect_onset_max: 17 };
    const retry = fillEmptyMethylphenidateNasalTiming(edited, molecule);
    expect(retry.patch).toEqual({});
    expect(retry.filledFields).toEqual([]);
    expect(retry.preservedFields).toHaveLength(12);
    expect(fillEmptyMethylphenidateNasalTiming({ ...row, release: "XR" }, molecule).patch).toEqual({});
  });
});
