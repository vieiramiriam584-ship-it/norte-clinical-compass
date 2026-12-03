import { describe, expect, it, vi } from "vitest";
import { toAppData } from "@/lib/db/adapter";
import type { Insert, ParticipantRow, RuleRow, SubstanceRow, Update, Workspace } from "@/lib/db/workspace";
import { assessCombination } from "@/lib/engine/interactions";
import { buildExposureTiming } from "@/lib/engine/interaction-timing";
import { buildReferenceSubstances } from "@/lib/pharma/catalog-seeds";
import { CLINICAL_KNOWLEDGE_SOURCE, CURATED_INTERACTIONS, CURATED_MONOGRAPHS, KNOWLEDGE_SOURCES, curatedMonographFor, supplementCuratedEffects } from "@/lib/pharma/curated-pharmacology";
import { applyClinicalKnowledgePlan, buildClinicalKnowledgePlan, curatedRuleInsert, qualitativeProfilePatch, type KnowledgePackageStore } from "@/lib/pharma/knowledge-package";
import { objectValue, readQualitativeEffects } from "@/lib/pharma/qualitative-effects";
import { referenceWorkspace, dose } from "./fixtures/workspace";

const WHEN = "2026-12-02T12:00:00.000Z";
function fixture() {
  const ws = referenceWorkspace();
  ws.substances = ws.substances.filter(s => curatedMonographFor(s)).map(s => ({ ...s, pd_profile: { manual_note: "Preservar" }, updated_at: "revision-1" }));
  ws.rules = []; ws.participants = [];
  return ws;
}
function memoryStore(initial: Workspace) {
  const ws = structuredClone(initial);
  let sequence = 0;
  const next = () => `revision-${++sequence + 1}`;
  const store: KnowledgePackageStore = {
    userId: ws.substances[0]!.user_id,
    reload: vi.fn(async () => structuredClone(ws)),
    updateSubstance: vi.fn(async (id: string, patch: Update<"substances">, revision: string) => {
      const i = ws.substances.findIndex(s => s.id === id), row = ws.substances[i]!;
      if (row.updated_at !== revision) throw new Error("CAS conflict");
      ws.substances[i] = { ...row, ...patch, updated_at: next() } as SubstanceRow;
      return structuredClone(ws.substances[i]!);
    }),
    insertRule: vi.fn(async (row: Insert<"interaction_rules">) => {
      if (ws.rules.some(r => r.source_system === row.source_system && r.legacy_id === row.legacy_id)) throw new Error("Unique conflict");
      const saved = { id: `rule-${++sequence}`, created_at: WHEN, updated_at: next(), ...row } as RuleRow;
      ws.rules.push(saved); return structuredClone(saved);
    }),
    insertParticipants: vi.fn(async (rows: Insert<"interaction_participants">[]) => {
      const saved = rows.map(row => ({ id: `part-${++sequence}`, created_at: WHEN, updated_at: next(), ...row }) as ParticipantRow);
      ws.participants.push(...saved); return structuredClone(saved);
    }),
    updateRule: vi.fn(async (id: string, patch: Update<"interaction_rules">, revision: string) => {
      const i = ws.rules.findIndex(r => r.id === id), row = ws.rules[i]!;
      if (row.updated_at !== revision) throw new Error("CAS conflict");
      ws.rules[i] = { ...row, ...patch, updated_at: next() } as RuleRow;
      return structuredClone(ws.rules[i]!);
    }),
    deleteCreatedRule: vi.fn(async (id: string, revision: string) => {
      const row = ws.rules.find(r => r.id === id);
      if (!row || row.updated_at !== revision) throw new Error("CAS conflict on rollback");
      ws.rules = ws.rules.filter(r => r.id !== id); ws.participants = ws.participants.filter(p => p.rule_id !== id);
    }),
  };
  return { ws, store };
}

function manualRule(ws: Workspace, patch: Partial<RuleRow> = {}) {
  const preview = buildClinicalKnowledgePlan(ws).rules.find(r => r.definition.id === "clonazepam+metadona")!;
  const row = { ...curatedRuleInsert(preview, ws.substances[0]!.user_id, WHEN), id: "manual-rule", created_at: WHEN, updated_at: "manual-1",
    archived: false, source_system: "manual", legacy_id: null, legacy_payload: null, severity: "atencao", mechanism: "Meu mecanismo revisado",
    dose_relation: "", time_relation: "", source: "Minha fonte", references: [{ url: "https://example.test/personal", title: "Referência pessoal" }], ...patch } as RuleRow;
  ws.rules.push(row);
  ws.participants.push(...preview.substanceIds.map((id, position) => ({ id: `manual-part-${position}`, rule_id: row.id, kind: "substance", substance_id: id, value: "", position, user_id: row.user_id, created_at: WHEN, updated_at: WHEN })));
  return row;
}

describe("cobertura e rigor do pacote farmacológico", () => {
  it("cobre seis ingredientes, 73 efeitos, os 15 pares e dois trios explícitos com evidência distinta", () => {
    expect(CURATED_MONOGRAPHS).toHaveLength(6);
    const effects = CURATED_MONOGRAPHS.flatMap(m => m.effects);
    expect(effects).toHaveLength(73);
    expect(new Set(effects.map(e => e.id)).size).toBe(effects.length);
    expect(KNOWLEDGE_SOURCES).toHaveLength(21);
    const sourceIds = new Set(KNOWLEDGE_SOURCES.map(s => s.id));
    expect(effects.every(e => e.intensity === null && e.sourceIds.length > 0 && e.sourceIds.every(id => sourceIds.has(id)))).toBe(true);
    const pairs = CURATED_INTERACTIONS.filter(r => r.participants.length === 2);
    expect(pairs).toHaveLength(15);
    expect(new Set(pairs.map(p => p.participants.slice().sort().join("+"))).size).toBe(15);
    const expected = CURATED_MONOGRAPHS.flatMap((a, i) => CURATED_MONOGRAPHS.slice(i + 1).map(b => [a.id, b.id].sort().join("+")));
    expect(pairs.map(p => p.id).sort()).toEqual(expected.sort());
    expect(CURATED_INTERACTIONS.filter(r => r.participants.length === 3).map(r => r.id)).toEqual(["cocaina+metadona+venlafaxina", "clonazepam+clonidina+metadona"]);
    expect(CURATED_INTERACTIONS.find(r => r.id === "clonazepam+clonidina+metadona")).toMatchObject({ severity: "evidencia_insuficiente", evidenceQuality: "teórica ou mecanística" });
    for (const rule of CURATED_INTERACTIONS) {
      expect(rule.sourceIds.every(id => sourceIds.has(id))).toBe(true);
      expect(new Set(rule.participants).size).toBe(rule.participants.length);
    }
  });
  it("reconhece somente aliases inequívocos, mantém ambiguidade e não escolhe ficha arquivada/demonstração", () => {
    expect(curatedMonographFor({ name: "Metilfenidato IR" })?.id).toBe("metilfenidato");
    expect(curatedMonographFor({ name: "cocaína + metadona" })).toBeUndefined();
    expect(curatedMonographFor({ name: "clonazepam", generic: "metadona" })).toBeUndefined();
    const ws = fixture(), first = ws.substances[0]!;
    ws.substances.push({ ...first, id: "ambiguous-copy" }, { ...first, id: "archived", archived: true }, { ...first, id: "demo", demo: true });
    const plan = buildClinicalKnowledgePlan(ws);
    expect(plan.substances.find(s => s.rows.some(r => r.id === first.id))?.status).toBe("ambiguous");
    expect(plan.rules.filter(r => r.substanceIds.includes(first.id))).toHaveLength(0);
  });
  it("preserva zero explícito, listas vazias e metadados pessoais sem converter ausência em zero", () => {
    const monograph = CURATED_MONOGRAPHS[0]!;
    const row = fixture().substances.find(s => curatedMonographFor(s)?.id === monograph.id)!;
    const custom = { ...monograph.effects[0]!, intensity: 0, extra_personal: { note: "Preservar" } };
    const stored = { unrelated: "legado", qualitative_effects: [custom] };
    expect(readQualitativeEffects(stored)?.[0]).toEqual(custom);
    expect(qualitativeProfilePatch({ ...row, pd_profile: stored as never }, monograph, WHEN)).toEqual({});
    expect(qualitativeProfilePatch({ ...row, pd_profile: { qualitative_effects: [] } }, monograph, WHEN)).toEqual({});
    const reference = buildReferenceSubstances().find(s => s.name === "Clonazepam")!;
    expect(supplementCuratedEffects({ ...reference, qualitativeEffects: [] }).qualitativeEffects).toEqual([]);
    expect(readQualitativeEffects({ qualitative_effects: [{ ...custom, intensity: null }] })?.[0]?.intensity).toBeNull();
  });
  it("não inventa curvas ou aumenta gravidade pela prévia qualitativa", () => {
    const ws = fixture();
    const ids = [dose(ws, "clonazepam", WHEN), dose(ws, "metadona", WHEN)];
    const data = toAppData(ws); data.substances = data.substances.map(supplementCuratedEffects);
    const result = assessCombination(ws, data, { doseIds: ids, referenceTime: Date.parse(WHEN) + 60_000 });
    expect(result.maxSeverity).toBe("evidencia_insuficiente");
    const substance = { ...data.substances.find(s => s.name === "Clonazepam")!, curveProfiles: [] };
    const timing = buildExposureTiming({ ...ws, pdProfiles: [] }, data.logs[0]!, substance, [], Date.parse(WHEN) + 60_000);
    const withoutPackage = buildExposureTiming({ ...ws, pdProfiles: [] }, data.logs[0]!, { ...substance, qualitativeEffects: [] }, [], Date.parse(WHEN) + 60_000);
    expect(timing.modeledEffects.length).toBeGreaterThan(5);
    expect(timing.modeledEffects.every(e => e.valueAtReference === null && e.referenceIntensity === null && e.qualitativeOnly)).toBe(true);
    expect(timing.effect).toEqual(withoutPackage.effect);
    expect(timing.timing.effectPhases).toEqual(withoutPackage.timing.effectPhases);
    expect(timing.pk.intervals).toEqual([]);
  });
  it("não transfere efeitos orais para via intranasal; mantém apenas a referência IN própria sem quantificação", () => {
    const ws = fixture(), id = dose(ws, "metilfenidato", WHEN, { route: "Intranasal" });
    const data = toAppData(ws); data.substances = data.substances.map(supplementCuratedEffects);
    const result = assessCombination(ws, data, { doseIds: [id], referenceTime: Date.parse(WHEN) + 60_000 });
    const effects = result.participants[0]!.modeledEffects;
    expect(effects).toHaveLength(1);
    expect(effects[0]).toMatchObject({ effect: "Efeitos reforçadores pela via intranasal", qualitativeOnly: true, referenceIntensity: null, valueAtReference: null });
    expect(effects[0]?.source).toContain("12927656");
    expect(result.participants[0]?.timing.effectPhases).toEqual([]);
  });
});

describe("aplicação explícita, idempotência e preservação", () => {
  it("aplica tudo uma vez, salva fonte/proveniência e não altera scores/curvas existentes", async () => {
    const initial = fixture(), { ws, store } = memoryStore(initial);
    const report = await applyClinicalKnowledgePlan(buildClinicalKnowledgePlan(initial), store, WHEN);
    expect(report).toMatchObject({ profilesApplied: 6, rulesApplied: 17, rulesSupplemented: 0, errors: [] });
    expect(ws.effects).toEqual(initial.effects); expect(ws.curves).toEqual(initial.curves);
    for (const row of ws.substances) {
      expect(objectValue(row.pd_profile).manual_note).toBe("Preservar");
      expect(readQualitativeEffects(row.pd_profile)?.every(e => e.intensity === null)).toBe(true);
    }
    expect(ws.rules.every(r => r.source_system === CLINICAL_KNOWLEDGE_SOURCE && !r.archived && r.review_status === "revisado")).toBe(true);
    expect(ws.participants).toHaveLength(36);
    const again = await applyClinicalKnowledgePlan(buildClinicalKnowledgePlan(ws), store, WHEN);
    expect(again).toMatchObject({ profilesApplied: 0, rulesApplied: 0, rulesSupplemented: 0, errors: [] });
    expect(store.insertRule).toHaveBeenCalledTimes(17);
  });
  it("complementa só campos vazios da regra manual e não repõe valores que forem apagados depois", async () => {
    const initial = fixture(), manual = manualRule(initial);
    const plan = buildClinicalKnowledgePlan(initial), preview = plan.rules.find(r => r.definition.id === "clonazepam+metadona")!;
    expect(preview.status).toBe("supplement");
    expect(preview.supplement?.fields).toContain("dose_relation");
    expect(preview.supplement?.fields).not.toContain("mechanism");
    const { ws, store } = memoryStore(initial);
    const report = await applyClinicalKnowledgePlan(plan, store, WHEN);
    expect(report.rulesSupplemented).toBe(1);
    expect(report.rulesApplied).toBe(16);
    const saved = ws.rules.find(r => r.id === manual.id)!;
    expect(saved.severity).toBe("atencao"); expect(saved.mechanism).toBe(manual.mechanism); expect(saved.source).toBe(manual.source);
    expect(saved.references).toEqual(expect.arrayContaining(manual.references as never[]));
    expect(saved.dose_relation).not.toBe("");
    saved.dose_relation = ""; saved.updated_at = "manual-newer";
    const repeat = await applyClinicalKnowledgePlan(buildClinicalKnowledgePlan(ws), store, WHEN);
    expect(repeat.rulesSupplemented).toBe(0);
    expect(ws.rules.find(r => r.id === manual.id)?.dose_relation).toBe("");
  });
  it("interrompe complemento CAS após edição concorrente, preserva seu conteúdo e não cria duplicata", async () => {
    const initial = fixture(), manual = manualRule(initial), plan = buildClinicalKnowledgePlan(initial);
    const { ws, store } = memoryStore(initial);
    Object.assign(ws.rules.find(r => r.id === manual.id)!, { updated_at: "newer", dose_relation: "Nova anotação manual" });
    const report = await applyClinicalKnowledgePlan(plan, store, WHEN);
    expect(report.errors.some(e => /regra mudou/.test(e.message))).toBe(true);
    expect(ws.rules.find(r => r.id === manual.id)?.dose_relation).toBe("Nova anotação manual");
    expect(ws.rules.filter(r => r.canonical_key === manual.canonical_key)).toHaveLength(1);
  });
  it("respeita CAS de substância, edição manual posterior à prévia e troca de sessão", async () => {
    const initial = fixture(), plan = buildClinicalKnowledgePlan(initial), { ws, store } = memoryStore(initial);
    ws.substances[0]!.updated_at = "newer";
    ws.substances[1]!.pd_profile = { qualitative_effects: [] };
    const report = await applyClinicalKnowledgePlan(plan, store, WHEN);
    expect(report.profilesApplied).toBe(4);
    expect(report.errors.some(e => /ficha mudou/.test(e.message))).toBe(true);
    expect(ws.substances[1]!.pd_profile).toEqual({ qualitative_effects: [] });
    await expect(applyClinicalKnowledgePlan(plan, { ...store, userId: "different-user" }, WHEN)).rejects.toThrow(/sessão autenticada/);
  });
  it("faz rollback de filhos parciais e repete somente o item faltante sem sobrescrever edição intermediária", async () => {
    const initial = fixture(), { ws, store } = memoryStore(initial);
    const original = store.insertParticipants;
    let failed = false;
    store.insertParticipants = vi.fn(async rows => {
      if (!failed) { failed = true; await original(rows.slice(0, 1)); throw new Error("Falha simulada nos participantes"); }
      return original(rows);
    });
    const first = await applyClinicalKnowledgePlan(buildClinicalKnowledgePlan(initial), store, WHEN);
    expect(first.rulesApplied).toBe(16); expect(first.errors).toHaveLength(1);
    expect(store.deleteCreatedRule).toHaveBeenCalledTimes(1);
    expect(ws.participants.every(p => ws.rules.some(r => r.id === p.rule_id))).toBe(true);
    ws.rules[0]!.mechanism = "Minha revisão posterior"; ws.rules[0]!.updated_at = "manual-latest";
    const again = await applyClinicalKnowledgePlan(buildClinicalKnowledgePlan(ws), store, WHEN);
    expect(again).toMatchObject({ profilesApplied: 0, rulesApplied: 1, rulesSupplemented: 0, errors: [] });
    expect(ws.rules).toHaveLength(17);
    expect(ws.rules[0]!.mechanism).toBe("Minha revisão posterior");
  });
  it("expõe rollback impossível e deixa a regra incompleta inativa, sem reinserir por cima", async () => {
    const initial = fixture(), { ws, store } = memoryStore(initial);
    const original = store.insertParticipants;
    let failed = false;
    store.insertParticipants = vi.fn(async rows => {
      if (!failed) { failed = true; throw new Error("Falha simulada"); } return original(rows);
    });
    store.deleteCreatedRule = vi.fn(async () => { throw new Error("Edição concorrente preservada"); });
    const report = await applyClinicalKnowledgePlan(buildClinicalKnowledgePlan(initial), store, WHEN);
    expect(report.errors[0]?.rollbackFailed).toBe(true);
    const incomplete = buildClinicalKnowledgePlan(ws).rules.find(r => r.status === "incomplete")!;
    expect(incomplete.existing[0]?.archived).toBe(true);
    await applyClinicalKnowledgePlan(buildClinicalKnowledgePlan(ws), store, WHEN);
    expect(ws.rules.filter(r => r.legacy_id === incomplete.legacyId)).toHaveLength(1);
  });
  it("não reativa regras arquivadas nem escolhe entre múltiplas regras manuais", () => {
    const ws = fixture(), row = manualRule(ws, { archived: true });
    expect(buildClinicalKnowledgePlan(ws).rules.find(r => r.definition.id === "clonazepam+metadona")?.status).toBe("preserved");
    row.archived = false;
    const duplicate = { ...row, id: "second-manual" }; ws.rules.push(duplicate);
    ws.participants.push(...ws.participants.filter(p => p.rule_id === row.id).map(p => ({ ...p, id: `${p.id}-second`, rule_id: duplicate.id })));
    expect(buildClinicalKnowledgePlan(ws).rules.find(r => r.definition.id === "clonazepam+metadona")?.status).toBe("preserved");
  });
});
