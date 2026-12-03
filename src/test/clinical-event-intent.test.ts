import { describe, expect, it } from "vitest";
import { clinicalEventIntent, potentialDoseDuplicates, potentialBatchDuplicates } from "@/lib/engine/clinical-event-intent";
import { extractStructured } from "@/lib/engine/nlp";
import { referenceWorkspace } from "./fixtures/workspace";
import type { DoseRow } from "@/lib/db/workspace";
const now = new Date("2026-12-03T15:04:21Z"), ws = referenceWorkspace();
const run = (text: string) => extractStructured(text, ws.substances, ws.aliases, now);
describe("intenção do relato e conciliação de administrações", () => {
  it.each([
    ["Amanhã vou tomar clonazepam 2 mg às 22:00.", "proposal"],
    ["Proposta: metadona 10 mg às 09:00.", "proposal"],
    ["Corrigir a última dose: clonidina 0,2 mg às 09:00.", "correction"],
    ["Clonazepam: foram 2 mg no total às 22:00.", "correction"],
    ["Exemplo: tomei clonidina 0,1 mg às 08:00.", "simulation"],
  ])("não inclui automaticamente %s", (text, intent) => {
    const doses = run(text).items.filter(i => i.kind === "dose");
    expect(doses.length).toBeGreaterThan(0);
    expect(doses.every(d => !d.include && d.eventIntent === intent)).toBe(true);
  });
  it("mantém exemplo de várias frases inteiro fora de eventos reais", () => {
    const items = run("Exemplo: às 08:00 tomei clonidina 0,1 mg. Às 09:00 clonazepam 2 mg. Às 10:00 PA 120/80.").items;
    expect(items.every(i => !i.include && i.eventIntent === "simulation")).toBe(true);
  });
  it("resolve agora pelo relógio recebido sem arredondar segundos ou inventar quantidade", () => {
    const item = run("Tomei agora clonidina por via oral.").items.find(i => i.kind === "dose")!;
    expect(item.at).toBe(now.toISOString()); expect(item.amount).toBe(""); expect(item.timeText).toBe("agora");
    expect(item.include).toBe(true); expect(item.issues.join(" ")).not.toMatch(/Horário não informado/);
    expect(clinicalEventIntent("Hoje tomei clonazepam conforme a prescrição.")).toBe("administration");
  });
  it("preserva a negativa de administração", () => {
    const item = run("Às 08:00 não tomei clonazepam 2 mg.").items.find(i => i.kind === "dose")!;
    expect(item.negated).toBe(true); expect(item.include).toBe(false);
  });
  it("detecta equivalência de unidade em possível duplicata sem fundir eventos", () => {
    const item = { substanceId: "s", substanceName: "Clonidina", amount: "0,3", unit: "mg", route: "oral", at: now.toISOString() };
    const dose = { id: "a", substance_id: "s", substance_name: "Clonidina", amount: "300", unit: "mcg", route: "Oral", at: new Date(+now - 20_000).toISOString(), archived: false, demo: false, is_unknown_dose: false } as DoseRow;
    const rows = [dose, { ...dose, id: "other-substance", substance_id: "q" }, { ...dose, id: "route", route: "Intranasal" }, { ...dose, id: "older", at: new Date(+now - 3_600_000).toISOString() }, { ...dose, id: "unknown", is_unknown_dose: true }];
    expect(potentialDoseDuplicates(item, rows).map(d => d.id)).toEqual(["a"]);
    expect(rows).toHaveLength(5);
  });
  it("detecta duas menções na mesma prévia sem fundir tomadas ou incluir itens negados", () => {
    const a = { id: "a", kind: "dose", include: true, negated: false, substanceId: "s", substanceName: "Clonidina", amount: "0,3", unit: "mg", route: "oral", at: now.toISOString() };
    const b = { ...a, id: "b", amount: "300", unit: "mcg" };
    expect(potentialBatchDuplicates(a, [a, b, { ...b, id: "negated", negated: true }, { ...b, id: "excluded", include: false }])).toEqual(["b"]);
    expect(potentialBatchDuplicates(a, [a, { ...b, at: new Date(+now + 3_600_000).toISOString() }])).toEqual([]);
  });
});
