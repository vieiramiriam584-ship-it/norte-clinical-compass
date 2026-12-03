import { describe, expect, it } from "vitest";
import { assessCombination } from "@/lib/engine/interactions";
import { mergeTimeIntervals, overlapWindows } from "@/lib/engine/interaction-timing";
import { clinicalMoment } from "@/lib/engine/clinical-moment";
import { toAppData } from "@/lib/db/adapter";
import type { Workspace } from "@/lib/db/workspace";
import { dose, referenceWorkspace } from "./fixtures/workspace";

const T0 = Date.parse("2026-11-09T08:00:00.000Z");
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();
const time = (minutes: number) => Date.parse(at(minutes));

/** Deliberately synthetic parameters only inside tests, never written to the clinical catalog. */
function withTestModel(ws: Workspace, name: string, intensity = 65) {
  const substance = ws.substances.find(s => s.name.toLowerCase().includes(name))!;
  const original = ws.curves.find(c => c.substance_id === substance.id)!;
  const curve = { ...original, source: "Fonte sintética de teste", model: "first_order", model_source: "Modelo sintético de teste",
    ka_per_min: 0.05, tmax_min: 60, tmax_max: 60, half_life_min: 60, half_life_max: 60,
    absorption_lag_min: 0, absorption_lag_max: 0, dose_scaling: "shape_only", superposition_validated: false,
    effect_onset_min: 10, effect_onset_max: 10, come_up_min: 35, come_up_max: 35,
    peak_duration_min: 75, peak_duration_max: 75, plateau_min: null, plateau_max: null,
    offset_duration_min: 60, offset_duration_max: 60, after_effects_min: 120, after_effects_max: 120,
    effect_timeline_source: "Cronologia sintética de teste" };
  ws.curves = ws.curves.filter(c => c.substance_id !== substance.id);
  ws.curves.push(curve);
  ws.pdProfiles.push({ id: `pd-${substance.id}`, substance_id: substance.id, curve_profile_id: curve.id,
    effect_name: "Sedação", category: "Neurológicos", peak_intensity: intensity,
    onset_min: 10, peak_start_min: 45, peak_end_min: 120, offset_end_min: 180, residual_end_min: 300,
    source_text: "Perfil PD sintético de teste", tolerance_note: "", hysteresis_note: "", limitations: "" } as never);
  return { substance, curve };
}

describe("interações por administração e corte retrospectivo", () => {
  it("não inclui doses futuras, arquivadas, demo ou hipóteses futuras, nem conta repetições futuras", () => {
    const ws = referenceWorkspace();
    const selected = dose(ws, "clonidina", at(0));
    dose(ws, "clonidina", at(20));
    dose(ws, "clonidina", at(-1500));
    const future = dose(ws, "clonidina", at(80));
    const demo = dose(ws, "clonidina", at(25));
    const archived = dose(ws, "clonidina", at(30));
    ws.doses.find(d => d.id === demo)!.demo = true;
    ws.doses.find(d => d.id === archived)!.archived = true;
    const sid = ws.doses.find(d => d.id === selected)!.substance_id!;
    const result = assessCombination(ws, toAppData(ws), { doseIds: [selected, selected, future, demo, archived],
      hypothetical: [{ substanceId: sid, at: at(90) }, { substanceId: sid, at: "inválido" }], referenceTime: time(60) });
    expect(result.participants.map(p => p.key)).toEqual([selected]);
    expect(result.participants[0]!.repeatedIn24h).toBe(2);
    expect(result.limitations.join(" ")).toMatch(/5 exposição.*excluída/);
  });

  it("encerra observados e tolerância no instante analisado; não lê as seis horas seguintes", () => {
    const ws = referenceWorkspace(), id = dose(ws, "clonidina", at(0));
    const sid = ws.doses[0]!.substance_id!;
    ws.vitals.push({ id: "known-vital", at: at(59), sys: 110, dia: 70, hr: 65, demo: false } as never,
      { id: "future-vital", at: at(61), sys: 200, dia: 130, hr: 140 } as never,
      { id: "demo-vital", at: at(50), sys: 200, dia: 130, demo: true } as never);
    ws.symptoms.push({ id: "known-symptom", at: at(50), symptom: "Sonolência", intensity: 30, negated: false } as never,
      { id: "future-symptom", at: at(61), symptom: "Dor torácica", intensity: 90, negated: false } as never);
    ws.tolerance.push({ substance_id: sid, participant_value: "", recorded_at: at(20), status: "documentada", type: "sedativa" } as never,
      { substance_id: sid, participant_value: "", recorded_at: at(100), status: "futura", type: "futura" } as never);
    const result = assessCombination(ws, toAppData(ws), { doseIds: [id], referenceTime: time(60) });
    expect(result.nearbyVitals.map(v => v.id)).toEqual(["known-vital"]);
    expect(result.nearbySymptoms.map(s => s.id)).toEqual(["known-symptom"]);
    expect(result.participants[0]!.tolerance).toHaveLength(1);
    expect(result.participants[0]!.tolerance[0]).not.toContain("futura");
    expect(result.emergency).toEqual([]);
  });

  it("respeita o início explícito dos observados mesmo quando uma exposição antiga foi retida", () => {
    const ws = referenceWorkspace(), id = dose(ws, "clonidina", at(-2000));
    ws.vitals.push({ id: "before-window", at: at(-61), sys: 190, dia: 120 } as never,
      { id: "within-window", at: at(-60), sys: 110, dia: 70 } as never);
    ws.symptoms.push({ id: "before-window", at: at(-61), symptom: "Dor torácica", negated: false } as never,
      { id: "within-window", at: at(-60), symptom: "Sonolência", negated: false } as never);
    const result = assessCombination(ws, toAppData(ws), { doseIds: [id], referenceTime: time(0), observationStartTime: time(-60) });
    expect(result.nearbyVitals.map(v => v.id)).toEqual(["within-window"]);
    expect(result.nearbySymptoms.map(s => s.id)).toEqual(["within-window"]);
    expect(result.emergency).toEqual([]);
  });

  it("retém todos os pares, minutos exatos, sentido A→B, doses e vias reais", () => {
    const ws = referenceWorkspace();
    const a1 = dose(ws, "clonidina", at(0), { amount: "0.1", unit: "mg" });
    const a2 = dose(ws, "clonidina", at(180), { amount: "0.2", route: "oral" });
    const b1 = dose(ws, "clonazepam", at(30.5), { amount: "0.5", route: "sublingual" });
    const b2 = dose(ws, "clonazepam", at(300), { amount: "1", route: "oral" });
    const result = assessCombination(ws, toAppData(ws), { doseIds: [b2, a2, a1, b1], referenceTime: time(400) });
    const pair = result.pairs[0]!;
    expect(result.pairs).toHaveLength(1);
    expect(pair.temporal.administrationPairCount).toBe(4);
    expect(pair.administrations).toHaveLength(4);
    expect(pair.temporal.intervalMin).toBe(30.5);
    expect(pair.temporal.intervalMaxMin).toBe(300);
    for (const administration of pair.administrations) {
      expect(administration.signedIntervalMin).toBe((Date.parse(administration.atB) - Date.parse(administration.atA)) / 60_000);
      expect(administration.intervalMin).toBe(Math.abs(administration.signedIntervalMin));
    }
    const bView = result.participants.find(p => p.key === b1)!;
    const sublingualPair = pair.administrations.find(p => p.doseAId === b1 || p.doseBId === b1)!;
    expect([sublingualPair.routeA, sublingualPair.routeB]).toContain(bView.log.route);
    expect([sublingualPair.doseTextA, sublingualPair.doseTextB]).toContain("0.5 mg");
    expect(result.repeated).toHaveLength(2);
    expect(result.repeated.find(r => r.doseIds.includes(b1))!.routes).toHaveLength(2);
    expect(result.repeated.find(r => r.doseIds.includes(a1))!.maxIntervalMin).toBe(180);
  });

  it("mantém janelas PK descontínuas e não cria sobreposição durante a lacuna", () => {
    const ws = referenceWorkspace();
    withTestModel(ws, "clonidina"); withTestModel(ws, "clonazepam");
    const ids = [dose(ws, "clonidina", at(0)), dose(ws, "clonidina", at(1000)),
      dose(ws, "clonazepam", at(30)), dose(ws, "clonazepam", at(1030))];
    const result = assessCombination(ws, toAppData(ws), { doseIds: ids, referenceTime: time(1400) });
    const pair = result.pairs[0]!;
    expect(pair.temporal.intervals).toEqual([{ startMs: time(30), endMs: time(300) }, { startMs: time(1030), endMs: time(1300) }]);
    expect(pair.temporal.overlapStartMs).toBeNull();
    expect(pair.temporal.overlapEndMs).toBeNull();
    expect(pair.temporal.activeAtReference).toBe(false);
    expect(pair.administrations.filter(a => a.pk.status === "sem sobreposição estimada")).toHaveLength(2);
  });

  it("separa declínio PK de pico PD e não usa zero artificial como magnitude residual", () => {
    const ws = referenceWorkspace();
    withTestModel(ws, "clonidina");
    const id = dose(ws, "clonidina", at(0), { amount: "0.1" });
    const peak = assessCombination(ws, toAppData(ws), { doseIds: [id], referenceTime: time(90) }).participants[0]!;
    expect(peak.timing.pkPhase).toBe("declínio PK inicial");
    const sedative = peak.modeledEffects.find(e => e.effect === "Sedação")!;
    expect(sedative.phase).toBe("pico/platô do efeito modelado");
    expect(sedative.referenceIntensity).toBe(65);
    expect(sedative.valueAtReference).toBe(65);
    const residual = assessCombination(ws, toAppData(ws), { doseIds: [id], referenceTime: time(200) }).participants[0]!;
    expect(residual.modeledEffects.find(e => e.effect === "Sedação")!.valueAtReference).toBeNull();
    expect(residual.modeledEffects.find(e => e.effect === "Sedação")!.phase).toMatch(/residuais/);
  });

  it("preserva potencial PD explícito zero da apresentação", () => {
    const ws = referenceWorkspace(); withTestModel(ws, "clonidina", 0);
    const id = dose(ws, "clonidina", at(0));
    const result = assessCombination(ws, toAppData(ws), { doseIds: [id], referenceTime: time(60) });
    expect(result.participants[0]!.modeledEffects.find(e => e.effect === "Sedação")!.referenceIntensity).toBe(0);
  });

  it("não transpõe perfil PD oral para tomada intranasal nem calcula interação A+A", () => {
    const ws = referenceWorkspace();
    const fixtureSubstance = ws.substances.find(s => s.name.toLowerCase().includes("clonidina"))!;
    fixtureSubstance.name = "Metilfenidato de teste"; fixtureSubstance.generic = "Metilfenidato";
    const { substance } = withTestModel(ws, "metilfenidato");
    // The global profile lacks any route binding: it must not become an intranasal model.
    ws.pdProfiles[0]!.curve_profile_id = null;
    const ids = [dose(ws, "metilfenidato", at(0), { route: "oral" }),
      dose(ws, "metilfenidato", at(30), { route: "intranasal", formulation: "Comprimido IR triturado" })];
    const result = assessCombination(ws, toAppData(ws), { doseIds: ids, referenceTime: time(60) });
    const intranasal = result.participants.find(p => p.log.route === "intranasal")!;
    expect(intranasal.substance.id).toBe(substance.id);
    expect(intranasal.modeledEffects).toEqual([]);
    expect(intranasal.timing.pkWindow).toBeNull();
    expect(result.pairs).toEqual([]);
    expect(result.repeated[0]!.statement).toMatch(/vias diferentes/);
  });

  it("não aplica fases PD globais indistintamente quando há apresentações IR e XR", () => {
    const ws = referenceWorkspace(), { curve } = withTestModel(ws, "clonidina");
    ws.pdProfiles[0]!.curve_profile_id = null;
    ws.curves.push({ ...curve, id: "extended-test", formulation: "Comprimido XR", release: "prolongada (XR)" });
    const id = dose(ws, "clonidina", at(0), { formulation: "Comprimido XR", route: curve.route });
    const result = assessCombination(ws, toAppData(ws), { doseIds: [id], referenceTime: time(90) });
    expect(result.participants[0]!.modeledEffects.find(e => e.effect === "Sedação" && !e.qualitativeOnly)).toBe(undefined);
    expect(result.participants[0]!.modeledEffects.filter(e => e.effect === "Sedação").every(e => e.valueAtReference === null && e.referenceIntensity === null)).toBe(true);
    expect(result.participants[0]!.timing.effectPhases.find(e => e.label === "Sedação")).toBeUndefined();
    expect(result.participants[0]!.doseFlags.join(" ")).toMatch(/vínculo inequívoco/);
  });

  it("não deixa o filtro descritivo mudar gravidade nem considerar potencial zero um efeito presente", () => {
    const ws = referenceWorkspace();
    const ids = [dose(ws, "clonidina", at(0)), dose(ws, "clonazepam", at(10))];
    const sids = ws.doses.map(d => d.substance_id);
    const base = ws.effects[0]!;
    ws.effects = sids.map((sid, index) => ({ ...base, id: `test-effect-${index}`, substance_id: sid!,
      dose_entry_id: null, information_type: "referencia", effect_name: "Sedação", intensity: 50 }));
    const low = assessCombination(ws, toAppData(ws), { doseIds: ids, referenceTime: time(60), effectReferenceThreshold: 40 });
    const high = assessCombination(ws, toAppData(ws), { doseIds: ids, referenceTime: time(60), effectReferenceThreshold: 60 });
    expect(low.pairs[0]!.additive).toHaveLength(1);
    expect(high.pairs[0]!.additive).toEqual([]);
    expect(high.maxSeverity).toBe(low.maxSeverity);
    ws.effects.forEach(e => { e.intensity = 0; });
    const zero = assessCombination(ws, toAppData(ws), { doseIds: ids, referenceTime: time(60), effectReferenceThreshold: 0 });
    expect(zero.pairs[0]!.additive).toEqual([]);
  });

  it("preserva a gravidade de uma regra explícita de três substâncias sem regras de par", () => {
    const ws = referenceWorkspace();
    const ids = [dose(ws, "clonidina", at(0)), dose(ws, "clonazepam", at(10)), dose(ws, "cocaína", at(20))];
    const sids = ws.doses.map(d => d.substance_id!);
    const baseRule = ws.rules[0]!, baseParticipant = ws.participants[0]!;
    ws.substances.filter(s => sids.includes(s.id)).forEach((s, i) => { s.name = `Substância de teste ${i}`; s.generic = s.name; s.synonyms = []; });
    ws.rules = [{ ...baseRule, id: "triple-rule", owner_substance_id: null, severity: "grave", with_label: "Combinação sintética" }];
    ws.participants = sids.map((sid, position) => ({ ...baseParticipant, id: `triple-${position}`, rule_id: "triple-rule", kind: "substance", substance_id: sid, position }));
    const result = assessCombination(ws, toAppData(ws), { doseIds: ids, referenceTime: time(60) });
    expect(result.pairs.every(p => !p.rules.length)).toBe(true);
    expect(result.groups[0]!.rules[0]!.severity).toBe("grave");
    expect(result.maxSeverity).toBe("grave");
  });

  it("limita somente detalhes, mantendo todos os pares no resumo e declarando omissões", () => {
    const ws = referenceWorkspace();
    const ids = Array.from({ length: 17 }, (_, i) => dose(ws, "clonidina", at(i)))
      .concat(Array.from({ length: 17 }, (_, i) => dose(ws, "clonazepam", at(100 + i))));
    const pair = assessCombination(ws, toAppData(ws), { doseIds: ids, referenceTime: time(200) }).pairs[0]!;
    expect(pair.temporal.administrationPairCount).toBe(289);
    expect(pair.administrations).toHaveLength(256);
    expect(pair.omittedAdministrationPairs).toBe(33);
    expect(pair.temporal.intervalMin).toBe(84);
    expect(pair.temporal.intervalMaxMin).toBe(116);
  });
});

describe("intervalos de evidência", () => {
  it("conserva lacunas, não trata contato de bordas como duração de sobreposição", () => {
    expect(mergeTimeIntervals([{ startMs: 0, endMs: 10 }, { startMs: 20, endMs: 30 }])).toHaveLength(2);
    const overlap = overlapWindows({ intervals: [{ startMs: 0, endMs: 10 }], complete: true, limitations: [] },
      { intervals: [{ startMs: 10, endMs: 20 }], complete: true, limitations: [] }, 10);
    expect(overlap.status).toBe("sem sobreposição estimada");
  });

  it("não converte uma faixa populacional possível em presença individual confirmada", () => {
    const overlap = overlapWindows({ intervals: [{ startMs: 0, endMs: 100, uncertain: true }], complete: true, limitations: [] },
      { intervals: [{ startMs: 10, endMs: 80 }], complete: true, limitations: [] }, 50);
    expect(overlap.status).toBe("sobreposição estimada");
    expect(overlap.activeAtReference).toBeNull();
  });
});

describe("seleção clínica de exposições anteriores ao período", () => {
  it("não usa a cauda desenhada do clonazepam como duração clínica documentada", () => {
    const ws = referenceWorkspace(), id = dose(ws, "clonazepam", at(0));
    const result = clinicalMoment(ws, toAppData(ws), time(30 * 60), 24);
    expect(result.doses).toEqual([]);
    expect(result.retainedEarlierIds).not.toContain(id);
  });

  it("mantém início/pico sem término em uncertainEarlier em vez de inventar um fim", () => {
    const ws = referenceWorkspace(), id = dose(ws, "clonidina", at(0));
    ws.curves.filter(c => c.substance_id === ws.doses[0]!.substance_id).forEach(c => {
      c.model = "temporal_proxy"; c.effect_timeline_source = ""; c.offset_duration_min = null; c.offset_duration_max = null;
    });
    const result = clinicalMoment(ws, toAppData(ws), time(48 * 60), 24);
    expect(result.retainedEarlierIds).toEqual([]);
    expect(result.uncertainEarlier.map(d => d.id)).toEqual([id]);
  });

  it("retém dose antiga cujo modelo PK validado ainda alcança o horário analisado", () => {
    const ws = referenceWorkspace(), { curve } = withTestModel(ws, "clonidina");
    curve.half_life_min = 48 * 60; curve.half_life_max = 48 * 60;
    const id = dose(ws, "clonidina", at(0));
    const result = clinicalMoment(ws, toAppData(ws), time(36 * 60), 24);
    expect(result.retainedEarlierIds).toEqual([id]);
    expect(result.reasons[id]).toMatch(/horizonte computacional.*PK/);
  });

  it("retém resíduos PD com fonte e via compatíveis, sem exigir PK estimável", () => {
    const ws = referenceWorkspace(), { curve } = withTestModel(ws, "clonidina");
    curve.model = "temporal_proxy";
    const id = dose(ws, "clonidina", at(0));
    const result = clinicalMoment(ws, toAppData(ws), time(250), 1);
    expect(result.retainedEarlierIds).toEqual([id]);
    expect(result.reasons[id]).toMatch(/efeito\/resíduos documentada/);
    ws.effects = [];
    curve.effect_timeline_source = "";
    ws.pdProfiles[0]!.source_text = "";
    const withoutSource = clinicalMoment(ws, toAppData(ws), time(250), 1);
    expect(withoutSource.retainedEarlierIds).toEqual([]);
    expect(withoutSource.uncertainEarlier.map(d => d.id)).toEqual([id]);
  });

  it("usa o término máximo de uma faixa clínica com fonte, sem criar intensidade", () => {
    const ws = referenceWorkspace(), id = dose(ws, "clonazepam", at(0));
    const result = clinicalMoment(ws, toAppData(ws), time(9 * 60), 1);
    expect(result.retainedEarlierIds).toEqual([id]);
    expect(result.reasons[id]).toMatch(/magnitude individual não inferida/);
  });

  it("retém vínculo explícito de check-in sem ressuscitar doses futuras, demo ou arquivadas", () => {
    const ws = referenceWorkspace();
    const old = dose(ws, "clonidina", at(0), { route: "intranasal" });
    const future = dose(ws, "clonidina", at(4000));
    const archived = dose(ws, "clonidina", at(20));
    const demo = dose(ws, "clonidina", at(30));
    ws.doses.find(d => d.id === archived)!.archived = true;
    ws.doses.find(d => d.id === demo)!.demo = true;
    ws.checkins.push({ id: "explicit-link", at: at(2990), related_dose_ids: [old, future, archived, demo], dose_entry_id: null } as never);
    const result = clinicalMoment(ws, toAppData(ws), time(3000), 1);
    expect(result.retainedEarlierIds).toEqual([old]);
    expect(result.doses.map(d => d.id)).toEqual([old]);
    expect(result.reasons[old]).toMatch(/Vínculo explícito/);
  });

  it("check-in futuro não traz uma dose antiga sem modelo para a seleção retrospectiva", () => {
    const ws = referenceWorkspace(), id = dose(ws, "clonidina", at(0), { route: "intranasal" });
    ws.checkins.push({ id: "future-checkin", at: at(3001), related_dose_ids: [id], dose_entry_id: id } as never);
    const result = clinicalMoment(ws, toAppData(ws), time(3000), 1);
    expect(result.retainedEarlierIds).toEqual([]);
    expect(result.checkins).toEqual([]);
    expect(result.uncertainEarlier.map(d => d.id)).toEqual([id]);
  });
});
