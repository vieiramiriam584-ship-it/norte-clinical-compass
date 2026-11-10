import { describe, expect, it } from "vitest";
import { buildReferenceSubstances } from "../lib/pharma/catalog-seeds";
import { auditInteractionCatalog } from "../lib/pharma/knowledge-audit";
import type { AppData, Interaction } from "../lib/pharma/types";

const substances = buildReferenceSubstances();

function appData(overrides: Partial<AppData> = {}): AppData {
  return {
    version: 1,
    sessions: [],
    substances,
    logs: [],
    vitals: [],
    interactionReviews: [],
    settings: { displayName: "", units: [], effectCategories: [], tags: [], releaseTypes: [] },
    ...overrides,
  };
}

describe("auditoria de regras de interação", () => {
  it("sinaliza regra grave sem fonte ou evidência verificada", () => {
    const clonazepam = substances.find((item) => item.id === "seed-clonazepam")!;
    const invalidRule: Interaction = {
      id: "rule-invalid",
      with: "Substância Fantasma",
      type: "Farmacodinâmica",
      mechanism: "",
      severity: "grave",
      evidence: "parcial",
      caution: "",
      source: "",
      reviewedAt: "",
      limitations: "",
    };
    const data = appData({
      substances: substances.map((item) => item.id === clonazepam.id
        ? { ...item, interactions: [...item.interactions, invalidRule] }
        : item),
    });
    const issues = auditInteractionCatalog(data);
    expect(issues.some((issue) => issue.ruleId === invalidRule.id && issue.title === "Regra sem fonte")).toBe(true);
    expect(issues.some((issue) => issue.ruleId === invalidRule.id && issue.title === "Gravidade alta sem evidência verificada")).toBe(true);
    expect(issues.some((issue) => issue.ruleId === invalidRule.id && issue.title === "Participante não resolvido")).toBe(true);
  });

  it("distingue contexto de manejo clínico de uma interação confirmada", () => {
    const cocaine = substances.find((item) => item.id === "seed-cocaine-intranasal")!;
    const contextual = cocaine.interactions.find((item) => item.id === "coc-int-clonidine")!;
    const data = appData();
    const issues = auditInteractionCatalog(data);
    expect(contextual.type.toLowerCase()).toContain("contexto");
    expect(issues.some((issue) => issue.ruleId === contextual.id && issue.title === "Contexto clínico pode estar classificado como interação")).toBe(false);
  });

  it("aceita regras estruturadas com três participantes quando cada identidade é reconhecida", () => {
    const cocaine = substances.find((item) => item.id === "seed-cocaine-intranasal")!;
    const clonazepam = substances.find((item) => item.id === "seed-clonazepam")!;
    const alcohol = substances.find((item) => item.id === "seed-alcohol-ethanol")!;
    const rule = {
      id: "triple-context",
      with: "coexposição tripla",
      type: "Farmacodinâmica",
      mechanism: "Regra ilustrativa para validar a estrutura de três participantes.",
      severity: "desconhecida" as const,
      evidence: "nao_verificado" as const,
      caution: "Requer revisão.",
      source: "https://example.org/reference",
      reviewedAt: "2026-11-09",
      participants: [
        { kind: "substance" as const, value: cocaine.id },
        { kind: "substance" as const, value: clonazepam.id },
        { kind: "substance" as const, value: alcohol.id },
      ],
    };
    const issues = auditInteractionCatalog(appData({ interactionRules: [rule] }));
    expect(issues.some((issue) => issue.ruleId === rule.id && issue.title === "Regra estruturada com menos de dois participantes")).toBe(false);
    expect(issues.some((issue) => issue.ruleId === rule.id && issue.title === "Participante estruturado não reconhecido")).toBe(false);
  });

  it("sinaliza cada participante ausente em uma regra estruturada sem rejeitar regras multiparte", () => {
    const cocaine = substances.find((item) => item.id === "seed-cocaine-intranasal")!;
    const rule = {
      id: "triple-incomplete",
      with: "coexposição",
      type: "Farmacodinâmica",
      mechanism: "Mecanismo não determinado.",
      severity: "desconhecida" as const,
      evidence: "nao_verificado" as const,
      caution: "Requer revisão.",
      source: "https://example.org/reference",
      reviewedAt: "2026-11-09",
      participants: [
        { kind: "substance" as const, value: cocaine.id },
        { kind: "substance" as const, value: "id-que-nao-existe" },
        { kind: "substance" as const, value: "outro-id-ausente" },
      ],
    };
    const issues = auditInteractionCatalog(appData({ interactionRules: [rule] }));
    expect(issues.filter((issue) => issue.ruleId === rule.id && issue.title === "Participante estruturado não reconhecido")).toHaveLength(2);
    expect(issues.some((issue) => issue.ruleId === rule.id && issue.title === "Regra estruturada com menos de dois participantes")).toBe(false);
  });
});