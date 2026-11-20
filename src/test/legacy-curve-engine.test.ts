import { describe, expect, it } from "vitest";
import { buildReferenceSubstances } from "../lib/pharma/catalog-seeds";
import {
  buildMultipartyTemporalFindings,
  buildTemporalInteractionFindings,
  estimateCurve,
  matchCurveProfile,
  phaseAt,
  relativeCurveAt,
} from "../lib/pharma/curve-engine";
import type { AppData, DoseLog } from "../lib/pharma/types";

const substances = buildReferenceSubstances();
const cocaine = substances.find((item) => item.id === "seed-cocaine-intranasal")!;
const clonazepam = substances.find((item) => item.id === "seed-clonazepam")!;
const clonidine = substances.find((item) => item.id === "seed-clonidine")!;
const alcohol = substances.find((item) => item.id === "seed-alcohol-ethanol")!;

function log(overrides: Partial<DoseLog> = {}): DoseLog {
  return {
    id: "log-1",
    demo: false,
    substanceId: clonidine.id,
    substanceName: clonidine.name,
    amount: "0.3",
    unit: "mg",
    formulation: "Comprimido IR",
    route: "Oral",
    at: "2026-11-07T10:00:00.000Z",
    context: "",
    notes: "",
    effects: "",
    ...overrides,
  };
}

function appData(logs: DoseLog[]): AppData {
  return {
    version: 1,
    sessions: [],
    substances,
    logs,
    vitals: [],
    interactionReviews: [],
    settings: { displayName: "", units: [], effectCategories: [], tags: [], releaseTypes: [] },
  };
}

describe("retrospective PK curve engine", () => {
  it("preserva o máximo suave e a meia-vida do proxy sem fabricar um platô",()=>{
    const p={...clonazepam.curveProfiles![0]!,model:"temporal_proxy" as const};
    const peak=(p.tmaxMin!+p.tmaxMax!)/2, half=(p.halfLifeMin!+p.halfLifeMax!)/2;
    expect(relativeCurveAt(p,peak)).toBeCloseTo(1,8);
    expect((1-relativeCurveAt(p,peak+.01))/.01).toBeLessThan(1e-5);
    expect(relativeCurveAt(p,peak+half)).toBeCloseTo(.5,8);
    expect(relativeCurveAt(p,peak+10)).toBeLessThan(1);
  });
  it("estimates only a matching route and formulation", () => {
    expect(estimateCurve(clonidine, log())).not.toBeNull();
    expect(estimateCurve(clonidine, log({ route: "Transdérmica", formulation: "Adesivo" }))).toBeNull();
    expect(estimateCurve(clonidine, log({ formulation: "Comprimido ER" }))).toBeNull();
  });

  it("applies dose amplitude only within a documented proportional range", () => {
    const standard = estimateCurve(clonidine, log({ amount: "0.3", unit: "mg" }))!;
    const equivalent = estimateCurve(clonidine, log({ amount: "300", unit: "mcg" }))!;
    const outside = estimateCurve(clonidine, log({ amount: "0.8", unit: "mg" }))!;
    const uncertain = estimateCurve(clonidine, log({ amount: "0.3", unit: "mg", isDoseEstimate: true }))!;

    expect(standard.doseScaled).toBe(true);
    expect(standard.amplitude).toBeCloseTo(1);
    expect(equivalent.amplitude).toBeCloseTo(1);
    expect(outside.doseScaled).toBe(false);
    expect(uncertain.doseScaled).toBe(false);
  });

  it("does not use declared powder mass to scale the intranasal cocaine curve", () => {
    const estimate = estimateCurve(cocaine, log({
      substanceId: cocaine.id,
      substanceName: cocaine.name,
      amount: "100",
      unit: "mg",
      route: "Intranasal",
      formulation: "Pó",
    }))!;
    expect(estimate.doseScaled).toBe(false);
    expect(estimate.amplitude).toBe(1);
    expect(estimate.doseMessage).toContain("apenas descritiva");
  });

  it("distinguishes ascent, peak window, decline and residual tail", () => {
    const profile = clonazepam.curveProfiles![0]!;
    expect(phaseAt(profile, 0)).toBe("absorção ascendente modelada");
    expect(phaseAt(profile, 120)).toBe("janela de Tmax plasmático");
    expect(phaseAt(profile, 300)).toBe("declínio PK inicial");
    expect(phaseAt(profile, 5_000)).toBe("cauda PK residual modelada");
  });

  it("labels the absorption lag as pre-absorption instead of incorrectly calling it an ascending phase", () => {
    const profile = { ...clonazepam.curveProfiles![0]!, absorptionLagMin: 20, absorptionLagMax: 30 };
    expect(phaseAt(profile, 10)).toBe("pré-absorção modelada");
    expect(phaseAt(profile, 25)).toBe("absorção ascendente modelada");
    expect(phaseAt(profile, -1)).toBe("não estimável");
  });

  it("keeps qualitative interaction findings when a curve cannot be estimated", () => {
    const now = Date.parse("2026-11-07T14:00:00.000Z");
    const a = log({
      id: "clo-1",
      substanceId: clonidine.id,
      substanceName: clonidine.name,
      route: "Transdérmica",
      formulation: "Adesivo",
      at: new Date(now - 2 * 60 * 60_000).toISOString(),
    });
    const b = log({
      id: "clz-1",
      substanceId: clonazepam.id,
      substanceName: clonazepam.name,
      formulation: "Comprimido IR",
      at: new Date(now - 60 * 60_000).toISOString(),
    });
    const findings = buildTemporalInteractionFindings(appData([a, b]), 30, now);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.temporalStatus).toBe("inconclusiva");
  });

  it("detects long residual clonazepam exposure beyond a fixed 24-hour window", () => {
    const now = Date.parse("2026-11-07T14:00:00.000Z");
    const clzLog = log({
      id: "clz-old",
      substanceId: clonazepam.id,
      substanceName: clonazepam.name,
      amount: "1",
      unit: "mg",
      formulation: "Comprimido IR",
      at: new Date(now - 72 * 60 * 60_000).toISOString(),
    });
    const cloLog = log({
      id: "clo-new",
      substanceId: clonidine.id,
      substanceName: clonidine.name,
      amount: "0.3",
      unit: "mg",
      formulation: "Comprimido IR",
      at: new Date(now - 60 * 60_000).toISOString(),
    });
    const findings = buildTemporalInteractionFindings(appData([clzLog, cloLog]), 30, now);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.temporalStatus).toBe("sobreposição estimada");
    expect(findings[0]?.phaseAAtB).toBe("cauda PK residual modelada");
  });

  it("keeps cocaine combination rules explicitly qualitative", () => {
    const now = Date.parse("2026-11-07T14:00:00.000Z");
    const cocLog = log({
      id: "coc-1",
      substanceId: cocaine.id,
      substanceName: cocaine.name,
      amount: "50",
      unit: "mg",
      formulation: "Pó",
      route: "Intranasal",
      at: new Date(now - 2 * 60 * 60_000).toISOString(),
    });
    const cloLog = log({
      id: "clo-1",
      substanceId: clonidine.id,
      substanceName: clonidine.name,
      at: new Date(now - 60 * 60_000).toISOString(),
    });
    const finding = buildTemporalInteractionFindings(appData([cocLog, cloLog]), 30, now)[0];
    expect(finding?.rule.evidence).toBe("parcial");
    expect(finding?.rule.severity).toBe("desconhecida");
    expect(finding?.doseContextA).toContain("apenas descritiva");
  });

 
  it("analyzes an explicit three-participant rule against three distinct recorded exposures", () => {
    const now = Date.parse("2026-11-07T14:00:00.000Z");
    const logs = [
      log({ id: "multi-cocaine", substanceId: cocaine.id, substanceName: cocaine.name, route: "Intranasal", formulation: "Pó", at: new Date(now - 3 * 60 * 60_000).toISOString() }),
      log({ id: "multi-clonazepam", substanceId: clonazepam.id, substanceName: clonazepam.name, route: "Oral", formulation: "Comprimido IR", at: new Date(now - 2 * 60 * 60_000).toISOString() }),
      log({ id: "multi-clonidine", substanceId: clonidine.id, substanceName: clonidine.name, route: "Oral", formulation: "Comprimido IR", at: new Date(now - 60 * 60_000).toISOString() }),
    ];
    const rule = {
      id: "explicit-three-way",
      with: "regra tripla explícita",
      type: "Farmacodinâmica multiparte",
      mechanism: "Regra de teste estrutural; não representa evidência clínica.",
      severity: "desconhecida" as const,
      evidence: "nao_verificado" as const,
      caution: "Requer revisão.",
      source: "https://example.org/test",
      reviewedAt: "2026-11-07",
      participants: [
        { kind: "substance" as const, value: cocaine.id },
        { kind: "substance" as const, value: clonazepam.id },
        { kind: "substance" as const, value: clonidine.id },
      ],
    };
    const data = { ...appData(logs), interactionRules: [rule] };
    const findings = buildMultipartyTemporalFindings(data, 30, now);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.exposures).toHaveLength(3);
    expect(findings[0]?.rule.id).toBe(rule.id);
    expect(findings[0]?.temporalStatus).toBe("sobreposição estimada");
  });

  it("does not synthesize multiparty findings by chaining pairwise rules", () => {
    const now = Date.parse("2026-11-07T14:00:00.000Z");
    const logs = [
      log({ id: "pair-a", substanceId: cocaine.id, substanceName: cocaine.name, route: "Intranasal", formulation: "Pó" }),
      log({ id: "pair-b", substanceId: clonazepam.id, substanceName: clonazepam.name, route: "Oral", formulation: "Comprimido IR" }),
      log({ id: "pair-c", substanceId: clonidine.id, substanceName: clonidine.name, route: "Oral", formulation: "Comprimido IR" }),
    ];
    expect(buildMultipartyTemporalFindings(appData(logs), 30, now)).toHaveLength(0);
  });

  it("analyzes every recorded pair across three different substances", () => {
    const now = Date.parse("2026-11-07T14:00:00.000Z");
    const entries = [
      log({ id: "all-cocaine", substanceId: cocaine.id, substanceName: cocaine.name, formulation: "Pó", route: "Intranasal", at: new Date(now - 3 * 60 * 60_000).toISOString() }),
      log({ id: "all-clonazepam", substanceId: clonazepam.id, substanceName: clonazepam.name, formulation: "Comprimido IR", route: "Oral", at: new Date(now - 2 * 60 * 60_000).toISOString() }),
      log({ id: "all-alcohol", substanceId: alcohol.id, substanceName: alcohol.name, formulation: "Cerveja", route: "Oral", amount: "350", unit: "mL", at: new Date(now - 60 * 60_000).toISOString() }),
    ];
    const findings = buildTemporalInteractionFindings(appData(entries), 30, now);
    expect(findings).toHaveLength(3);
    expect(new Set(findings.map((item) => item.key))).toHaveProperty("size", 3);
    const alcoholBenzodiazepine = findings.find((item) =>
      [item.substanceA.id, item.substanceB.id].includes(alcohol.id) &&
      [item.substanceA.id, item.substanceB.id].includes(clonazepam.id),
    );
    expect(alcoholBenzodiazepine?.rule.severity).toBe("grave");
    expect(alcoholBenzodiazepine?.temporalStatus).toBe("inconclusiva");
    expect(alcoholBenzodiazepine?.matchedRules.length).toBeGreaterThan(1);
  });

  it("resolves older free-text exposures by catalog alias", () => {
    const now = Date.parse("2026-11-07T14:00:00.000Z");
    const textAlcohol = log({
      id: "legacy-alcohol",
      substanceId: null,
      substanceName: "Etanol",
      formulation: "Bebida alcoólica",
      route: "Oral",
      amount: "350",
      unit: "mL",
      at: new Date(now - 2 * 60 * 60_000).toISOString(),
    });
    const clz = log({
      id: "legacy-clz",
      substanceId: clonazepam.id,
      substanceName: clonazepam.name,
      formulation: "Comprimido IR",
      route: "Oral",
      at: new Date(now - 60 * 60_000).toISOString(),
    });
    const findings = buildTemporalInteractionFindings(appData([textAlcohol, clz]), 30, now);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.substanceA.id === alcohol.id || findings[0]?.substanceB.id === alcohol.id).toBe(true);
    expect(findings[0]?.rule.severity).toBe("grave");
  });


  it("does not choose an arbitrary curve when formulation is too generic", () => {
    const genericTablet = log({ formulation: "Comprimido" });
    expect(matchCurveProfile(clonidine, genericTablet)).toBeNull();
  });

  it("rejects records with invalid timestamps instead of calculating a midpoint from NaN", () => {
    const now = Date.parse("2026-11-07T14:00:00.000Z");
    const invalid = log({ id: "bad-date", at: "not-a-date" });
    const valid = log({ id: "valid-date", substanceId: clonazepam.id, substanceName: clonazepam.name, formulation: "Comprimido IR", at: new Date(now - 60 * 60_000).toISOString() });
    const findings = buildTemporalInteractionFindings(appData([invalid, valid]), 30, now);
    expect(findings).toHaveLength(0);
  });

  it("keeps structured tolerance as context without changing rule severity", () => {
    const now = Date.parse("2026-11-07T14:00:00.000Z");
    const a = log({ id: "alcohol", substanceId: alcohol.id, substanceName: alcohol.name, formulation: "Cerveja", route: "Oral", at: new Date(now - 2 * 60 * 60_000).toISOString() });
    const b = log({ id: "clz", substanceId: clonazepam.id, substanceName: clonazepam.name, formulation: "Comprimido IR", at: new Date(now - 60 * 60_000).toISOString() });
    const data = appData([a, b]);
    data.clinicalContext = {
      tolerances: [{
        id: "tol-1",
        participant: { kind: "substance", value: clonazepam.id },
        status: "presente",
        recordedAt: "2026-11-07T12:00:00.000Z",
        exposureDuration: "relato não quantificado",
        type: "farmacodinâmica",
        effect: "sedação",
        notes: "",
      }],
    };
    const finding = buildTemporalInteractionFindings(data, 30, now).find((item) => [item.substanceA.id,item.substanceB.id].includes(clonazepam.id) && [item.substanceA.id,item.substanceB.id].includes(alcohol.id));
    expect(`${finding?.doseContextA}${finding?.doseContextB}`).toContain("Tolerância cadastrada");
    expect(finding?.rule.severity).toBe("grave");
  });

  it("creates separate analyses for repeated recorded events instead of silently aggregating them", () => {
    const now = Date.parse("2026-11-07T14:00:00.000Z");
    const clzLog = log({
      id: "clz-1",
      substanceId: clonazepam.id,
      substanceName: clonazepam.name,
      at: new Date(now - 3 * 60 * 60_000).toISOString(),
    });
    const cloA = log({
      id: "clo-a",
      substanceId: clonidine.id,
      substanceName: clonidine.name,
      at: new Date(now - 2 * 60 * 60_000).toISOString(),
    });
    const cloB = log({
      id: "clo-b",
      substanceId: clonidine.id,
      substanceName: clonidine.name,
      at: new Date(now - 60 * 60_000).toISOString(),
    });
    const findings = buildTemporalInteractionFindings(appData([clzLog, cloA, cloB]), 30, now);
    expect(findings).toHaveLength(3);
    expect(findings.filter((finding) => finding.repeatedSubstance)).toHaveLength(1);
  });
});
