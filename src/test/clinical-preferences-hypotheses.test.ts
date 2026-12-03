import { describe, expect, it } from "vitest";
import { clinicalPreferences, DEFAULT_CLINICAL_PREFERENCES, parseClinicalPreferences, withClinicalPreferences } from "@/lib/engine/clinical-preferences";
import { evaluateClinicalHypotheses, hasAffirmedClinicalMention, type ClinicalObservation } from "@/lib/engine/clinical-hypotheses";

describe("critérios clínicos revisáveis por paciente", () => {
  it("preserva outros pacientes e configurações, inclusive limiar zero explícito", () => {
    const original = { accountPatientId: "a", theme: "dark", clinicalAnalysisByPatient: { b: { anxietyMin: 80 } } };
    const saved = withClinicalPreferences(original, "a", { ...DEFAULT_CLINICAL_PREFERENCES, anxietyMin: 0, sleepEnabled: false });
    expect(saved).toMatchObject({ accountPatientId: "a", theme: "dark", clinicalAnalysisByPatient: { a: { anxietyMin: 0, sleepEnabled: false, version: 1 }, b: { anxietyMin: 80 } } });
    expect(clinicalPreferences(saved, "a").anxietyMin).toBe(0);
    expect(clinicalPreferences(saved, "b").anxietyMin).toBe(80);
    expect(clinicalPreferences(saved, "c")).toEqual(DEFAULT_CLINICAL_PREFERENCES);
    expect(original.clinicalAnalysisByPatient).not.toHaveProperty("a");
  });
  it("rejeita paciente ausente e não interpreta texto, NaN ou valores fora da faixa como critérios", () => {
    expect(() => withClinicalPreferences({}, "", DEFAULT_CLINICAL_PREFERENCES)).toThrow(/prontuário/);
    expect(parseClinicalPreferences({ anxietyMin: "90", lowEnergyMax: -1, sleepHoursMax: Infinity, effectReferenceThreshold: NaN, sleepEnabled: "false" })).toEqual(DEFAULT_CLINICAL_PREFERENCES);
  });
});

describe("hipóteses com observações afirmadas e limites explícitos", () => {
  const exposures = [{ id: "m", at: "2026-11-20T08:00:00Z", name: "Metilfenidato", dose: "10 mg", route: "Oral" }, { id: "b", at: "2026-11-20T08:00:00Z", name: "Clonazepam", dose: "0,5 mg", route: "Oral" }];
  const observation = (values: Partial<ClinicalObservation> = {}): ClinicalObservation => ({ id: "c", at: "2026-11-20T10:00:00Z", origin: "livre", text: "", ...values });
  it("não transforma negação de sintomas em hipótese positiva", () => {
    expect(evaluateClinicalHypotheses(exposures, [observation({ text: "Sem ansiedade, agitação ou insônia. Nego sonolência." })])).toEqual([]);
    expect(hasAffirmedClinicalMention("Não tenho dificuldade para dormir", /dificuldade para dormir/)).toBe(false);
    expect(hasAffirmedClinicalMention("Ansiedade ausente", /ansiedade/)).toBe(false);
  });
  it("reconhece relato afirmado em oração posterior, sem concluir causalidade", () => {
    const found = evaluateClinicalHypotheses(exposures, [observation({ text: "Sem ansiedade, mas com palpitações." })]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ system: "ansiedade", sourceIds: ["m"], observedId: "c", confidence: "associação temporal — não causal" });
    expect(found[0].exposure).toContain("10 mg · Oral · 2.0 h antes");
  });
  it("usa critérios editados e permite desligar uma família de hipóteses", () => {
    const input = [observation({ anxiety: 50 })];
    expect(evaluateClinicalHypotheses(exposures, input)).toEqual([]);
    expect(evaluateClinicalHypotheses(exposures, input, { anxietyMin: 40 })[0].criteria).toContain("≥ 40/100");
    expect(evaluateClinicalHypotheses(exposures, input, { anxietyMin: 40, anxietyEnabled: false })).toEqual([]);
    expect(evaluateClinicalHypotheses(exposures, input, { anxietyMin: 40, stimulantAnxietyHours: 1 })).toEqual([]);
  });
  it("preserva zero válido e não usa pontuações inválidas ou exposição posterior", () => {
    expect(evaluateClinicalHypotheses(exposures, [observation({ energy: 0 })])[0].system).toBe("sedação");
    expect(evaluateClinicalHypotheses(exposures, [observation({ anxiety: 120, energy: -1, sleepHours: -2, sleepQuality: -1, sleepLatencyMin: Infinity })])).toEqual([]);
    expect(evaluateClinicalHypotheses([{ ...exposures[0], at: "2026-11-20T11:00:00Z" }], [observation({ anxiety: 90 })])).toEqual([]);
  });
  it("busca precedente sem tratar a janela observacional como duração farmacológica", () => {
    const found = evaluateClinicalHypotheses(exposures, [observation({ sleepHours: 3 })], { stimulantSleepHours: 8 });
    expect(found[0].criteria).toContain("Não é critério diagnóstico");
    expect(found[0].uncertainty).toContain("8 h usada apenas para buscar precedência");
    expect(evaluateClinicalHypotheses([{ ...exposures[0], name: "Methylphenidate" }], [observation({ anxiety: 90 })])).toHaveLength(1);
  });
});
