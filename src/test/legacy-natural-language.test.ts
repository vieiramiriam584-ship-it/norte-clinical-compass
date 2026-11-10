import { describe, expect, it } from "vitest";
import { buildReferenceSubstances } from "../lib/pharma/catalog-seeds";
import { interpretNaturalEntry } from "../lib/pharma/natural-language";
import type { AppData } from "../lib/pharma/types";

const substances = buildReferenceSubstances();
const clonidine = substances.find((item) => item.id === "seed-clonidine")!;

function data(): AppData {
  return {
    version: 1,
    sessions: [],
    substances,
    logs: [],
    vitals: [],
    interactionReviews: [],
    settings: { displayName: "", units: [], effectCategories: [], tags: [], releaseTypes: [] },
  };
}

describe("entrada inteligente em linguagem natural", () => {
  const now = new Date(2026, 10, 9, 12, 0, 0);

  it("identifica uma exposição passada, quantidade, via, formulação e horário", () => {
    const result = interpretNaturalEntry(
      "Registrei 0,3 mg de clonidina via oral em comprimido IR às 08:30 de 09/11/2026; senti sonolência.",
      data(),
      now,
    );
    expect(result.kind).toBe("dose");
    if (result.kind !== "dose") return;
    expect(result.substanceId).toBe(clonidine.id);
    expect(result.amount).toBe("0.3");
    expect(result.unit.toLowerCase()).toBe("mg");
    expect(result.route).toMatch(/oral/i);
    expect(result.formulation).toMatch(/comprimido/i);
    expect(new Date(result.at).getHours()).toBe(8);
    expect(new Date(result.at).getMinutes()).toBe(30);
    expect(result.effects).toMatch(/sonolência/i);
  });


  it("identifica dose, PA/FC e efeito relatado no mesmo texto", () => {
    const result = interpretNaturalEntry(
      "Tomei 0,3 mg de clonidina via oral em comprimido IR às 08:30. PA 124/82, FC 76. Senti tontura leve.",
      data(),
      now,
    );
    expect(result.kind).toBe("dose");
    if (result.kind !== "dose") return;
    expect(result.vitals).toEqual({ sys: 124, dia: 82, hr: 76 });
    expect(result.effects).toMatch(/tontura leve/i);
  });

  it("reconhece pressão e frequência cardíaca", () => {
    const result = interpretNaturalEntry("PA 124/82 e FC 76 às 09:00", data(), now);
    expect(result.kind).toBe("vital");
    if (result.kind !== "vital") return;
    expect(result.sys).toBe(124);
    expect(result.dia).toBe(82);
    expect(result.hr).toBe(76);
  });

  it("não converte um plano futuro em exposição realizada", () => {
    const result = interpretNaturalEntry("Planejo tomar clonidina 0,3 mg amanhã", data(), now);
    expect(result.kind).toBe("journal");
    if (result.kind !== "journal") return;
    expect(result.mentions).toContain("Clonidina");
    expect(result.originalText).toContain("Planejo tomar");
  });

  it("preserva textos com mais de uma substância sem atribuir a quantidade errada", () => {
    const result = interpretNaturalEntry("Tomei clonidina e clonazepam, fiquei sonolento", data(), now);
    expect(result.kind).toBe("journal");
    if (result.kind !== "journal") return;
    expect(result.mentions.length).toBeGreaterThan(1);
    expect(result.issues.some((issue) => issue.includes("Mais de uma substância"))).toBe(true);
  });

  it("preserva notas livres que não podem ser estruturadas", () => {
    const result = interpretNaturalEntry("Tive tontura após a medicação e quero comentar na consulta.", data(), now);
    expect(result.kind).toBe("journal");
    expect(result.originalText).toContain("tontura");
  });
});
