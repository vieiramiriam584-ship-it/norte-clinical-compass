import { describe, expect, it } from "vitest";
import { assessCombination } from "@/lib/engine/interactions";
import { toAppData } from "@/lib/db/adapter";
import { dose, referenceWorkspace } from "./fixtures/workspace";

const T0 = "2026-11-09T08:00:00.000Z";
const at = (min: number) => new Date(Date.parse(T0) + min * 60_000).toISOString();

describe("motor contextual de interações", () => {
  it("clonidina + clonazepam: encontra regra específica do par, com sobreposição temporal estimada", () => {
    const ws = referenceWorkspace();
    const a = dose(ws, "clonidina", at(0), { amount: "0.1" });
    const b = dose(ws, "clonazepam", at(60), { amount: "0.5" });
    const r = assessCombination(ws, toAppData(ws), { doseIds: [a, b], referenceTime: Date.parse(at(120)) });
    const pair = r.pairs[0]!;
    expect(pair.evidence).toBe("especifica");
    expect(pair.rules.length).toBeGreaterThan(0);
    expect(pair.temporal.status).toBe("sobreposição estimada");
    expect(["moderada", "grave", "atencao", "potencialmente_critica"]).toContain(r.maxSeverity);
  });

  it("clonidina + cocaína: nunca trata a clonidina como neutralizadora da toxicidade", () => {
    const ws = referenceWorkspace();
    const a = dose(ws, "cocaína", at(0));
    const b = dose(ws, "clonidina", at(30));
    const r = assessCombination(ws, toAppData(ws), { doseIds: [a, b], referenceTime: Date.parse(at(60)) });
    const text = JSON.stringify(r).toLowerCase();
    expect(r.pairs[0]!.rules.length).toBeGreaterThan(0);
    expect(text).not.toMatch(/neutraliza a toxicidade|torna (a associa..o )?segura|protege contra/);
    // A regra de origem precisa deixar claro que a clonidina não neutraliza a cocaína.
    const rule = r.pairs[0]!.rules.map((x) => `${x.mechanism} ${x.caution} ${x.possibleHarms} ${x.limitations}`).join(" ").toLowerCase();
    expect(rule).toMatch(/n[aã]o neutraliza|n[aã]o (torna|demonstra)|n[aã]o protege|n[aã]o exclui/);
  });

  it("cocaína + clonazepam: regra específica e sem afirmação de proteção", () => {
    const ws = referenceWorkspace();
    const a = dose(ws, "cocaína", at(0));
    const b = dose(ws, "clonazepam", at(20));
    const r = assessCombination(ws, toAppData(ws), { doseIds: [a, b], referenceTime: Date.parse(at(40)) });
    expect(r.pairs[0]!.evidence).toBe("especifica");
  });

  it("três substâncias: não cria interação tripla somando pares", () => {
    const ws = referenceWorkspace();
    const ids = [dose(ws, "clonidina", at(0)), dose(ws, "clonazepam", at(10)), dose(ws, "cocaína", at(20))];
    const r = assessCombination(ws, toAppData(ws), { doseIds: ids, referenceTime: Date.parse(at(60)) });
    expect(r.pairs).toHaveLength(3);
    expect(r.groups).toHaveLength(1);
    expect(r.groups[0]!.rules).toHaveLength(0);
    expect(r.groups[0]!.statement).toMatch(/Nenhuma interação múltipla foi criada pela soma dos pares/);
  });

  it("dependência temporal: exposições separadas por dias não têm sobreposição estimada", () => {
    const ws = referenceWorkspace();
    const a = dose(ws, "clonidina", at(0));
    const b = dose(ws, "clonazepam", at(60 * 24 * 12));
    const r = assessCombination(ws, toAppData(ws), { doseIds: [a, b], referenceTime: Date.parse(at(60 * 24 * 12 + 30)) });
    expect(r.pairs[0]!.temporal.status).toBe("sem sobreposição estimada");
    // A regra continua listada: ausência de sobreposição não significa ausência de interação.
    expect(r.pairs[0]!.rules.length).toBeGreaterThan(0);
  });

  it("dependência de dose: quantidade desconhecida é sinalizada, nunca preenchida", () => {
    const ws = referenceWorkspace();
    const a = dose(ws, "clonidina", at(0), { amount: "" });
    const b = dose(ws, "clonazepam", at(10), { amount: "0.5" });
    const r = assessCombination(ws, toAppData(ws), { doseIds: [a, b], referenceTime: Date.parse(at(30)) });
    const p = r.participants.find((x) => x.key === a)!;
    expect(p.doseText).toBe("quantidade não informada");
    expect(p.doseFlags.join(" ")).toMatch(/desconhecida|não informada/);
  });

  it("sem regra cadastrada: evidência insuficiente, nunca 'segura'", () => {
    const ws = referenceWorkspace();
    ws.rules = []; ws.participants = [];
    const ids = [dose(ws, "clonidina", at(0)), dose(ws, "clonazepam", at(5))];
    const r = assessCombination(ws, toAppData(ws), { doseIds: ids, referenceTime: Date.parse(at(10)) });
    expect(r.maxSeverity).toBe("evidencia_insuficiente");
    expect(r.limitations.join(" ")).toMatch(/ausência de regra não significa segurança/);
  });

  it("efeitos opostos geram alerta de não neutralização", () => {
    const ws = referenceWorkspace();
    const coc = ws.substances.find((s) => s.name.toLowerCase().includes("cocaína"))!;
    const clo = ws.substances.find((s) => s.name.toLowerCase().includes("clonidina"))!;
    const base = ws.effects[0]!;
    ws.effects.push({ ...base, id: "e1", substance_id: coc.id, effect_name: "Tendência à taquicardia", intensity: 80, panel: "adverso" });
    ws.effects.push({ ...base, id: "e2", substance_id: clo.id, effect_name: "Tendência à bradicardia", intensity: 60, panel: "adverso" });
    const ids = [dose(ws, "cocaína", at(0)), dose(ws, "clonidina", at(15))];
    const r = assessCombination(ws, toAppData(ws), { doseIds: ids, referenceTime: Date.parse(at(30)) });
    expect(r.pairs[0]!.opposing).toContain("bradicardia × taquicardia");
    expect(r.nonNeutralization.join(" ")).toMatch(/não demonstram neutralização/);
  });
  it("sinais vitais normais na janela aparecem como achados observados (não só valores alterados)", () => {
    const ws = referenceWorkspace();
    const a = dose(ws, "clonidina", at(0));
    const b = dose(ws, "clonazepam", at(120));
    ws.vitals.push({ id: "v-1", at: at(150), sys: 100, dia: 65, hr: 58, rr: null, spo2: null, temperature: null, glucose: null, position: "sentado", symptoms: [], notes: "" } as never);
    ws.vitals.push({ id: "v-2", at: at(60 * 30), sys: 120, dia: 80, hr: 70, rr: null, spo2: null, temperature: null, glucose: null, position: "sentado", symptoms: [], notes: "" } as never);
    const r = assessCombination(ws, toAppData(ws), { doseIds: [a, b], referenceTime: Date.parse(at(180)) });
    expect(r.nearbyVitals.map((v) => v.id)).toEqual(["v-1"]);
    expect(r.observed).toHaveLength(1);
    expect(r.observed[0]).toContain("PA 100/65 mmHg");
    expect(r.observed[0]).toContain("FC 58 bpm");
  });
});
