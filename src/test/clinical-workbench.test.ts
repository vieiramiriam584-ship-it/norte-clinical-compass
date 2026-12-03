import { describe, expect, it } from "vitest";
import { EMPTY_WORKSPACE, type CheckinRow, type JournalRow, type Workspace } from "@/lib/db/workspace";
import { buildClinicalHandoff, clinicalCoverage, clinicalDate, clinicalInput, clinicalSources, compareClinicalPeriods, newWorkbenchDraft, parseClinicalInput, workbenchItems, workbenchPatch } from "@/lib/engine/clinical-workbench";
import type { PatientMedication } from "@/lib/db/medication-inventory";

const now = Date.parse("2026-12-03T15:00:00Z"), day = 86_400_000;
const check = (id: string, ago: number, scores: Record<string, unknown>, kind = "basal", sleep: unknown = {}) => ({ id, at: new Date(now - ago * day).toISOString(), created_at: new Date(now).toISOString(), updated_at: new Date(now).toISOString(), kind, scores, sleep, notes: "" } as unknown as CheckinRow);
const row = (patient = "p") => ({ id: "r", title: "Duração funcional", body: "Uma hipótese", at: new Date(now).toISOString(), created_at: new Date(now).toISOString(), updated_at: "revision-1", source_system: "patient_chart_v1", archived: false, legacy_payload: { patient_id: patient, preserved: "keep", origin: "Avaliação profissional", workbench: { version: 1, kind: "hypothesis", status: "open", fields: { observation: "Relato literal", futureField: "preservar" }, sources: [], futureMetadata: "keep" } } } as unknown as JournalRow);
const exposure = (id: string, ago: number, extra: Record<string, unknown> = {}) => ({ id, at: new Date(now - ago * day).toISOString(), created_at: new Date(now).toISOString(), updated_at: "r1", archived: false, demo: false, substance_id: "s", substance_name: "Substância de teste", amount: "10", unit: "mg", route: "Oral", formulation: "IR", notes: "", ...extra } as unknown as Workspace["doses"][number]);
const ws = (extra: Partial<Workspace> = {}) => ({ ...EMPTY_WORKSPACE, ...extra });

describe("mesa clínica: origem, hipóteses e decisão separadas dos eventos", () => {
  it("usa o dia civil de São Paulo e resolve horário sem depender do fuso do dispositivo", () => {
    expect(clinicalDate("2026-12-03T02:30:00Z")).toBe("2026-12-02");
    expect(clinicalInput("2026-12-03T02:30:00Z")).toBe("2026-12-02T23:30");
    expect(parseClinicalInput("2026-12-02T23:30")).toBe("2026-12-03T02:30:00.000Z");
    expect(parseClinicalInput("2026-02-30T12:00")).toBeNull();
    expect(parseClinicalInput("2026-12-02T24:00")).toBeNull();
  });
  it("isola paciente, fonte, período e registros arquivados", () => {
    const own = row();
    const rows = [own, row("other"), { ...row(), id: "future", at: new Date(now + day).toISOString() }, { ...row(), archived: true }, { ...row(), source_system: "mood_diary" }];
    expect(workbenchItems(rows, "p", now).map(item => item.row.id)).toEqual(["r"]);
    expect(workbenchItems(rows, "", now)).toEqual([]);
  });
  it("corrige sem perder metadados, sem converter decisão em tratamento ou administração", () => {
    const original = row(), item = workbenchItems([original], "p")[0];
    const patch = workbenchPatch({ ...item, title: "Hipótese revista", status: "weakened", fields: { ...item.fields, conclusion: "Hipótese enfraquecida" } }, "p", [], original, now);
    expect(patch.legacy_payload).toMatchObject({ patient_id: "p", preserved: "keep", workbench: { status: "weakened", futureMetadata: "keep", fields: { futureField: "preservar" } } });
    expect(patch).not.toHaveProperty("regimen");
    expect(() => workbenchPatch(item, "other", [], original, now)).toThrow(/outro prontuário/);
    expect(() => workbenchPatch({ ...item, status: "implemented" }, "p", [], original, now)).toThrow(/Situação/);
  });
  it("recusa fontes que mudaram, de outro escopo ou posteriores à avaliação", () => {
    const source = clinicalSources(ws({ doses: [exposure("dose1", 1)] }), now)[0];
    const draft = { ...newWorkbenchDraft("hypothesis", now), title: "Queixa", sources: [source] };
    expect(workbenchPatch(draft, "p", [source], undefined, now).legacy_payload.workbench.sources).toEqual([source]);
    expect(() => workbenchPatch(draft, "p", [], undefined, now)).toThrow(/fonte vinculada mudou/);
    expect(() => workbenchPatch(draft, "p", [{ ...source, revision: "r2" }], undefined, now)).toThrow(/mudou/);
    expect(() => workbenchPatch({ ...draft, at: new Date(now - 2 * day).toISOString() }, "p", [source], undefined, now)).toThrow(/posterior/);
    expect(() => workbenchPatch({ ...draft, reviewDate: "2026-02-30" }, "p", [source], undefined, now)).toThrow(/revisão válida/);
  });
  it("preserva snapshots históricos de fontes corrigidas em revisão posterior", () => {
    const source = clinicalSources(ws({ doses: [exposure("dose1", 1)] }), now)[0];
    const original = row();
    original.legacy_payload = { patient_id: "p", workbench: { version: 1, kind: "hypothesis", status: "open", fields: {}, sources: [source] } } as never;
    const draft = workbenchItems([original], "p")[0];
    expect(workbenchPatch(draft, "p", [], original, now).legacy_payload.workbench.sources).toEqual([source]);
    expect(() => workbenchPatch({ ...draft, at: new Date(now - 2 * day).toISOString() }, "p", [], original, now)).toThrow(/posterior/);
  });
  it("cobertura não transforma dias sem registro em omissão e não inclui doses futuras/demo", () => {
    const coverage = clinicalCoverage(ws({ doses: [exposure("a", 0.2), exposure("b", 10), exposure("f", -1), exposure("demo", 1, { demo: true })], checkins: [check("zero", 1, {}, "basal", { hours: 0 }), check("missing", 2, {})] }), now, 7);
    expect(coverage.doses.map(d => d.id)).toEqual(["a"]);
    expect(coverage.sleep).toBe(1);
    expect(coverage.doseDays).toBe(1);
    expect(coverage.calendar.some(d => !d.doses && !d.checkin)).toBe(true);
    expect(coverage).not.toHaveProperty("missedDoses");
  });
  it("compara períodos sem misturar basais e livres, preservando zero e descartando strings", () => {
    const rows = [check("a", 10, { ansiedade: 60 }), check("b", 9, { ansiedade: 80 }), check("c", 3, { ansiedade: 0 }), check("d", 2, { ansiedade: 20 }), check("bad", 1, { ansiedade: "90" }), check("free", 1, { ansiedade: 100 }, "livre"), check("future", -1, { ansiedade: 90 })];
    const basal = compareClinicalPeriods(rows, now, 7).find(c => c.kind === "basal")!;
    expect(basal).toMatchObject({ before: 70, after: 10, delta: -60, beforeCount: 2, afterCount: 2, direction: "down" });
    expect(basal.sourceIds).toEqual(["a", "b", "c", "d"]);
    expect(compareClinicalPeriods(rows, now, 7).find(c => c.kind === "livre")).toMatchObject({ before: null, after: 100, delta: null });
  });
  it("suspende diferença quando a definição da escala mudou", () => {
    const sleep = (question: string) => ({ clinical: { unified: { version: 1, meds: [], questions: [{ key: "ansiedade", label: "Ansiedade", direction: "down", question, targets: [], monitor: [], adverse: [] }], exposures: [], interactions: [], limitations: [], attributions: {}, readings: [] } } });
    const result = compareClinicalPeriods([check("a", 10, { ansiedade: 40 }, "basal", sleep("Agora?")), check("b", 2, { ansiedade: 10 }, "basal", sleep("Toda a semana?"))], now, 7)[0];
    expect(result).toMatchObject({ comparable: false, delta: null });
  });
  it("preserva o estado qualitativo de um check-in breve sem fabricar uma nota", () => {
    const brief = { ...check("brief", 1, {}, "livre"), overall: "bem" };
    const workspace = ws({ checkins: [brief] });
    expect(clinicalSources(workspace, now)[0].text).toContain("Estado geral informado: bem");
    const exported = buildClinicalHandoff(workspace, { id: "p", code: "Teste" }, [], now, 7);
    expect(exported.report.observations[0]).toMatchObject({ overall: "bem", scores: {} });
    expect(exported.markdown).toContain("Estado geral informado: bem");
    expect(exported.report.comparisons).toEqual([]);
  });
  it("compara noites dedicadas separadamente de humor livre e sono do basal", () => {
    const workspace = ws({ checkins: [
      check("night-before", 9, { humor: 90 }, "livre", { diary: "night", hours: 5 }),
      check("night-after", 1, { humor: 20 }, "livre", { diary: "night", hours: 7 }),
      check("free", 1, { humor: 60 }, "livre"), check("morning", 1, {}, "basal", { hours: 6 }),
    ] });
    expect(clinicalCoverage(workspace, now, 7)).toMatchObject({ basal: 1, free: 1, nights: 1, sleep: 2 });
    const comparison = compareClinicalPeriods(workspace.checkins, now, 7);
    expect(comparison.find(c => c.kind === "night")).toMatchObject({ key: "sleep_hours", before: 5, after: 7, delta: 2, unit: "h" });
    expect(comparison.find(c => c.kind === "livre")).toMatchObject({ beforeCount: 0, afterCount: 1, after: 60 });
    expect(clinicalSources(workspace, now).find(s => s.id === "night-after")?.label).toBe("Diário do sono");
  });
  it("exporta propostas separadas, dados reais e história anterior sem criar tomadas", () => {
    const workspace = ws({ doses: [exposure("past", 10), exposure("actual", 1), exposure("future", -1)], checkins: [check("one", 1, { foco: 0 })], chartEntries: [row(), row("foreign")] });
    const med = { id: "m", patient_id: "p", medication_name: "Tratamento", prescribed_dose: "10 mg", regimen: { amount: "10" }, status: "ativo", updated_at: new Date(now).toISOString() } as PatientMedication;
    const before = JSON.stringify(workspace);
    const { report, markdown } = buildClinicalHandoff(workspace, { id: "p", code: "Paciente de teste" }, [med, { ...med, id: "other", patient_id: "foreign" }], now, 7);
    expect(report.administrations.map(d => d.id)).toEqual(["actual"]);
    expect(report.initialConditions.precedingRecordedAdministrations.map(d => d.id)).toEqual(["past"]);
    expect(report.treatmentSnapshot.medications).toHaveLength(1);
    expect(report.clinicalWork).toHaveLength(1);
    expect(markdown).toContain("Não foram imputados dias sem dados");
    expect(report.observations[0].scores).toEqual({ foco: 0 });
    expect(JSON.stringify(workspace)).toBe(before);
  });
});
