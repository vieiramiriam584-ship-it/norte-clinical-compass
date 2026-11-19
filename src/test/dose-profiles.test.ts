import { describe, expect, it } from "vitest";
import {
  DOSE_LEVELS, canonicalJson, createDoseProfile, doseProfilesOf,
  validateDoseProfiles, withDoseProfiles,
} from "../lib/pharma/dose-profiles";

describe("substance dose profiles", () => {
  it("inicia cinco faixas descritivas inteiramente vazias, sem inventar valores", () => {
    const p = createDoseProfile("first");
    expect(DOSE_LEVELS).toHaveLength(5);
    expect(Object.values(p.tiers).every((x) => x.min === null && x.max === null)).toBe(true);
    expect(p.clinical_min).toBeNull();
    expect(p.clinical_usual).toBeNull();
    expect(p.clinical_max).toBeNull();
  });

  it("preserva campos avançados desconhecidos e texto narrativo extenso", () => {
    const original = { metabolicFactors: [{ name: "CYP", customField: "conservar" }], extra: { flag: true } };
    const narrative = "Discussão farmacológica e limitações. ".repeat(4000);
    expect(narrative.length).toBeGreaterThanOrEqual(100_000);
    const profile = { ...createDoseProfile("original"), route: "Oral", notes: narrative };
    const updated = withDoseProfiles(original, [profile]);
    expect(updated["metabolicFactors"]).toEqual(original.metabolicFactors);
    expect(updated["extra"]).toEqual(original.extra);
    expect(doseProfilesOf(JSON.parse(JSON.stringify(updated)))[0].notes).toEqual(narrative);
    expect(canonicalJson(doseProfilesOf(updated))).toBe(canonicalJson([profile]));
  });

  it("recusa via omitida e intervalos invertidos", () => {
    const profile = createDoseProfile("p");
    expect(validateDoseProfiles([profile])).toContain("Perfil 1: informe a via.");
    profile.route = "Oral";
    profile.mode = "descritivo";
    profile.tiers.common.min = 25;
    profile.tiers.common.max = 10;
    expect(validateDoseProfiles([profile]).join(" ")).toMatch(/mínimo maior que máximo/);
    profile.mode = "clinico";
    profile.clinical_min = 40;
    profile.clinical_max = 20;
    expect(validateDoseProfiles([profile]).join(" ")).toMatch(/dose mínima maior que dose máxima/);
  });

  it("exige identificadores únicos e evita valores negativos", () => {
    const a = { ...createDoseProfile("same"), route: "Oral", clinical_min: -1 };
    const b = { ...createDoseProfile("same"), route: "Oral" };
    const errors = validateDoseProfiles([a, b]).join(" ");
    expect(errors).toMatch(/não negativo/);
    expect(errors).toMatch(/duplicado/);
  });

  it("compara objetos JSON de chave ordenada independentemente de como o banco devolve", () => {
    expect(canonicalJson({ b: 2, a: { y: 1, x: 3 } })).toBe(canonicalJson({ a: { x: 3, y: 1 }, b: 2 }));
  });
});
