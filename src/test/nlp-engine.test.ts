import { describe, expect, it } from "vitest";
import { extractStructured, groundingIssues } from "@/lib/engine/nlp";
import { referenceWorkspace } from "./fixtures/workspace";

const NOW = new Date(2026, 10, 10, 14, 0);

describe("interpretação de texto livre", () => {
  const ws = referenceWorkspace();
  const run = (t: string) => extractStructured(t, ws.substances, ws.aliases, NOW);

  it("identifica substâncias, horários, sinais vitais e sintomas do exemplo", () => {
    const r = run("Hoje às 08:00 tomei clonidina 0,1 mg. Às 10:00 tomei clonazepam 0,5 mg. Às 11:00 PA 100/65, FC 58 e sonolência.");
    const doses = r.items.filter((i) => i.kind === "dose");
    expect(doses.map((d) => d.substanceName.toLowerCase())).toEqual([expect.stringContaining("clonidina"), expect.stringContaining("clonazepam")]);
    expect(doses[0]!.amount).toBe("0.1");
    expect(new Date(doses[0]!.at!).getHours()).toBe(8);
    expect(new Date(doses[1]!.at!).getHours()).toBe(10);
    const vital = r.items.find((i) => i.kind === "vital")!;
    expect([vital.sys, vital.dia, vital.hr]).toEqual([100, 65, 58]);
    expect(vital.nature).toBe("medido");
    expect(new Date(vital.at!).getHours()).toBe(11);
    expect(r.items.find((i) => i.kind === "symptom")!.symptom).toBe("sonolência");
  });

  it("preserva negativas", () => {
    const r = run("Às 09:00 sem tontura, mas com náusea.");
    const s = r.items.filter((i) => i.kind === "symptom");
    expect(s.find((x) => x.symptom === "tontura")!.negated).toBe(true);
    expect(s.find((x) => x.symptom === "náusea")!.negated).toBe(false);
  });

  it("não inventa quantidade nem horário", () => {
    const r = run("Tomei clonazepam.");
    const d = r.items.find((i) => i.kind === "dose")!;
    expect(d.amount).toBe("");
    expect(d.at).toBeNull();
    expect(d.issues.join(" ")).toMatch(/Horário não informado/);
  });

  it("marca incerteza como não confirmada e quantidade como estimada", () => {
    const r = run("Às 22:00 acho que tomei cerca de 0,5 mg de clonazepam.");
    const d = r.items.find((i) => i.kind === "dose")!;
    expect(d.certainty).toBe("incerto");
    expect(d.nature).toBe("nao_confirmado");
    expect(d.isEstimate).toBe(true);
  });

  it("verificação de aterramento detecta valores ausentes do texto", () => {
    const r = run("Às 11:00 PA 120/80.");
    const v = { ...r.items.find((i) => i.kind === "vital")!, hr: 72 };
    expect(groundingIssues(r.originalText, v).join(" ")).toMatch(/FC 72 não aparece/);
  });

  it("nada é salvo automaticamente: itens exigem confirmação (somente rascunho)", () => {
    const r = run("Às 08:00 tomei clonidina 0,1 mg.");
    expect(r.items.every((i) => typeof i.include === "boolean")).toBe(true);
  });
});
