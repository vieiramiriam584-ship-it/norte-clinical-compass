import { describe, expect, it } from "vitest";
import { buildBundle } from "@/lib/migration/parse";
import { fractonSummary } from "@/lib/migration/fracton";
import { interpretCoexposure } from "@/lib/engine/coexposure";

const backup = {
  format: "fracton-journal-backup", version: 1,
  sessions: [{ id: "s1", title: "Noite", startedAt: "2026-11-01T22:00:00Z",
    events: [{ id: "e1", substanceName: "Cocaína", dose: "", route: "intranasal", time: "2026-11-01T22:10:00Z" },
      { id: "e2", substanceName: "Cerveja", dose: "500", unit: "ml", time: "2026-11-01T22:00:00Z", consumerName: "Ana" }],
    notes: [{ time: "2026-11-01T23:00:00Z", text: "nota" }], checkins: [{ time: "2026-11-01T23:30:00Z", overall: "ok" }] }],
  uncertainties: [{ eventId: "e1", field: "dose", note: "não pesado" }],
};
const parse = (d: unknown) => buildBundle([{ name: "b.json", text: JSON.stringify(d) }]).bundle;

describe("backup Fracton v1", () => {
  it("rejeita versão diferente de 1", () => { expect(parse({ ...backup, version: 2 }).errors?.length).toBe(1); });
  it("mapeia sessões, eventos, notas, check-ins e incertezas sem sugerir dose", () => {
    const b = parse(backup);
    expect(b.errors).toEqual([]);
    expect(fractonSummary(b)).toMatchObject({ sessions: 1, events: 2, notes: 1, checkins: 1, uncertainties: 1 });
    const e1 = b.doses.find((d) => d.meta.legacyId === "e1")!;
    expect(e1.value.isUnknownDose).toBe(true); expect(e1.value.amount).toBe(""); expect(e1.value.isDoseEstimate).toBe(true);
  });
  it("separa registros de outra pessoa e mantém IDs estáveis (idempotência)", () => {
    const b = parse(backup);
    expect(b.doses.find((d) => d.meta.legacyId === "e2")!.meta.ownerId).toBe("pessoa:Ana");
    expect(parse(backup).doses.map((d) => d.meta.legacyId)).toEqual(b.doses.map((d) => d.meta.legacyId));
  });
});

const t = Date.parse("2026-11-01T23:00:00Z");
const d = (id: string, name: string, h = 1) => ({ id, substanceName: name, at: new Date(t - h * 3_600_000).toISOString() });
const keys = (ds: ReturnType<typeof d>[]) => interpretCoexposure(ds, { referenceTime: t, windowHours: 12 }).map((i) => i.key);

describe("interpretações de coexposição", () => {
  it("cocaína + etanol indica formação possível de cocaetileno e risco cardíaco", () => {
    expect(keys([d("a", "Cocaína"), d("b", "Álcool")])).toEqual(expect.arrayContaining(["cocaetileno", "risco-cardiaco-cocaina", "sem-previsao-subjetiva"]));
  });
  it("metadona + álcool + clonazepam usa a regra tripla explícita, não pares", () => {
    const k = keys([d("a", "Metadona"), d("b", "Álcool"), d("c", "Clonazepam")]);
    expect(k).toContain("depressao-respiratoria-tripla");
    expect(k.filter((x) => x.startsWith("depressao-respiratoria"))).toHaveLength(1);
    expect(k).toContain("qt-metadona");
  });
  it("exposição fora da janela não gera interpretação", () => { expect(keys([d("a", "Cocaína", 20), d("b", "Álcool")])).not.toContain("cocaetileno"); });
});
