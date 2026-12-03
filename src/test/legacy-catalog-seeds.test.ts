import { describe, expect, it } from "vitest";
import type { AppData } from "../lib/pharma/types";
import { buildReferenceSubstances, normalizeSubstanceAlias, seedAliases } from "../lib/pharma/catalog-seeds";
import { mergeReferenceCatalog } from "../lib/pharma/reference-catalog";

describe("reference pharmacology catalog", () => {
  const substances = buildReferenceSubstances();

  it("contains prior profiles and adds documented oral methadone without replacing them", () => {
    expect(substances).toHaveLength(12);
    expect(substances.map((s) => s.id).sort()).toEqual([
      "seed-alcohol-ethanol",
      "seed-clonazepam",
      "seed-clonidine",
      "seed-cocaine-intranasal",
      "seed-diazepam-oral",
      "seed-fluoxetine-oral",
      "seed-methadone-oral",
      "seed-metilfenidato",
      "seed-olanzapine-oral",
      "seed-quetiapine-ir-oral",
      "seed-sertraline-oral",
      "seed-venlafaxina",
    ]);
    for (const substance of substances.filter((item) => item.id !== "seed-alcohol-ethanol")) {
      expect(substance.demo).toBe(false);
      expect(substance.sourceStatus).toBe("parcial");
      expect(substance.evidence.length).toBeGreaterThan(0);
      expect(substance.sourceLinks.length).toBeGreaterThan(0);
      expect(substance.pk.length).toBeGreaterThan(0);
      expect(substance.safety).toBeDefined();
      expect(substance.targetActions?.length).toBeGreaterThan(0);
      expect(substance.clinicalUses?.length).toBeGreaterThan(0);
      expect(substance.monitoring?.length).toBeGreaterThan(0);
    }
  });

  it("includes an editable ethanol profile with beverage categories and no invented consumption curve", () => {
    const alcohol = substances.find((item) => item.id === "seed-alcohol-ethanol");
    expect(alcohol?.demo).toBe(false);
    expect(alcohol?.generic).toBe("Etanol");
    expect(alcohol?.routes).toContain("Oral");
    expect(alcohol?.forms).toEqual([
      "Cerveja", "Vinho", "Espumante", "Destilado", "Sidra",
      "Coquetel/bebida mista", "Outra bebida alcoólica",
    ]);
    expect(alcohol?.evidence.length).toBeGreaterThan(0);
    expect(alcohol?.sourceLinks.length).toBeGreaterThan(0);
    expect(alcohol?.curveProfiles).toHaveLength(0);
    expect(alcohol?.warnings).toContain("alcoolemia");
  });

  it("includes two route-specific profiles within a single canonical cocaine entry", () => {
    const cocaine = substances.find((s) => s.id === "seed-cocaine-intranasal");
    expect(cocaine?.name).toBe("Cocaína");
    expect(cocaine?.routes).toEqual(["Intranasal","Intravenosa"]);
    expect(cocaine?.formulations?.map(f=>[f.presentation,f.route])).toEqual([["cocaína pó intranasal","Intranasal"],["solução cocaína intravenosa","Intravenosa"]]);
    expect(cocaine?.pk.some((event) => event.label.includes("Pico plasmático"))).toBe(true);
    expect(cocaine?.profileNotes).toContain("Não contém dose");
    expect(cocaine?.evidence.some((source) => source.url.includes("dailymed"))).toBe(true);
  });

  it("enriches an existing cocaine draft without erasing its fields or dose-log links", () => {
    const [referenceCocaine] = buildReferenceSubstances();
    const previous = {
      ...referenceCocaine,
      id: "manual-cocaine-id",
      name: "Cocaína",
      generic: "Cocaína",
      sourceLinks: [],
      profileNotes: "Rascunho incompleto criado anteriormente",
      history: [],
      createdAt: "2026-01-01T12:00:00.000Z",
    };
    const data: AppData = {
      version: 1,
      sessions: [],
      substances: [previous],
      logs: [{
        id: "log-cocaine-1",
        demo: false,
        substanceId: previous.id,
        substanceName: "Cocaína",
        amount: "",
        unit: "",
        formulation: "Pó",
        route: "Intranasal",
        at: "2026-01-02T12:00:00.000Z",
        context: "",
        notes: "",
        effects: "",
      }],
      vitals: [],
      settings: { displayName: "", units: [], effectCategories: [], tags: [], releaseTypes: [] },
    };

    const merged = mergeReferenceCatalog(data);
    const cocaineAliases = new Set(seedAliases(referenceCocaine));
    const cocaineEntries = merged.substances.filter((substance) =>
      seedAliases(substance).some((alias) => cocaineAliases.has(alias)),
    );
    const replaced = merged.substances.find((substance) => substance.id === previous.id);

    expect(cocaineEntries).toHaveLength(1);
    expect(replaced?.name).toBe(referenceCocaine.name);
    expect(replaced?.sourceLinks).toEqual(referenceCocaine.sourceLinks);
    expect(replaced?.id).toBe(previous.id);
    expect(replaced?.history[0]?.summary).toContain("sem alterar parâmetros existentes");
    expect(replaced?.profileNotes).toContain("Rascunho incompleto");
    expect(replaced?.history[0]?.snapshot).toContain("Rascunho incompleto");
    expect(merged.logs[0]?.substanceId).toBe(previous.id);
    expect(normalizeSubstanceAlias(merged.logs[0]?.substanceName ?? "")).toBe("cocaina");
  });

  it("adds reference curves and interaction rules to existing editable clonidine/clonazepam records", () => {
    const referenceClonazepam = substances.find((s) => s.id === "seed-clonazepam")!;
    const referenceClonidine = substances.find((s) => s.id === "seed-clonidine")!;
    const existingClonazepam = {
      ...structuredClone(referenceClonazepam),
      id: "manual-clonazepam",
      curveProfiles: [],
      interactions: [],
      sourceLinks: [],
      evidence: [],
      notes: "Nota pessoal preservada",
      history: [],
    };
    const existingClonidine = {
      ...structuredClone(referenceClonidine),
      id: "manual-clonidine",
      curveProfiles: [],
      interactions: [],
      sourceLinks: [],
      evidence: [],
      notes: "Outra anotação preservada",
      history: [],
    };
    const data: AppData = {
      version: 1,
      sessions: [],
      substances: [existingClonazepam, existingClonidine],
      logs: [],
      vitals: [],
      settings: { displayName: "", units: [], effectCategories: [], tags: [], releaseTypes: [] },
    };

    const merged = mergeReferenceCatalog(data);
    const mergedClonazepam = merged.substances.find((s) => s.id === existingClonazepam.id)!;
    const mergedClonidine = merged.substances.find((s) => s.id === existingClonidine.id)!;

    expect(mergedClonazepam.curveProfiles?.some((profile) => profile.id === "clz-curve-oral-ir")).toBe(true);
    expect(mergedClonidine.curveProfiles?.some((profile) => profile.id === "clo-curve-oral-ir")).toBe(true);
    expect(mergedClonidine.interactions.some((item) => item.with === "Clonazepam")).toBe(true);
    expect(mergedClonazepam.notes).toBe("Nota pessoal preservada");
    expect(mergedClonidine.notes).toBe("Outra anotação preservada");
    expect(mergedClonidine.id).toBe("manual-clonidine");
    expect(mergedClonazepam.id).toBe("manual-clonazepam");

    const repeated = mergeReferenceCatalog(merged);
    expect(repeated.substances.find((s) => s.id === existingClonidine.id)?.history).toHaveLength(1);
  });

  it("preserves major oral PK label data for clonazepam and clonidine", () => {
    const clonazepam = substances.find((s) => s.id === "seed-clonazepam");
    const clonidine = substances.find((s) => s.id === "seed-clonidine");
    expect(clonazepam?.pk.find((event) => event.label.includes("Tmax"))).toMatchObject({ min: 1, max: 4, unit: "horas" });
    expect(clonazepam?.pk.find((event) => event.label === "Meia-vida")).toMatchObject({ min: 30, max: 40, unit: "horas" });
    expect(clonidine?.pk.find((event) => event.label.includes("Máximo efeito pressórico"))).toMatchObject({ min: 2, max: 4, unit: "horas" });
    expect(clonidine?.pk.find((event) => event.label === "Meia-vida")).toMatchObject({ min: 12, max: 16, unit: "horas" });
  });

  it("includes route-specific curve models with dose scaling only when documented", () => {
    const cocaine = substances.find((s) => s.id === "seed-cocaine-intranasal");
    const clonazepam = substances.find((s) => s.id === "seed-clonazepam");
    const clonidine = substances.find((s) => s.id === "seed-clonidine");
    expect(cocaine?.curveProfiles?.[0]).toMatchObject({
      route: "Intranasal",
      formulation: "Pó",
      label: "cocaína pó intranasal",
      tmaxMin: 20,
      tmaxMax: 60,
      doseScaling: "shape_only",
    });
    expect(cocaine?.curveProfiles?.[1]).toMatchObject({
      route: "Intravenosa",
      formulation: "solução cocaína intravenosa",
      tmaxMin: null,
      doseScaling: "not_estimable",
    });
    expect(clonazepam?.curveProfiles?.[0]).toMatchObject({
      route: "Oral",
      formulation: "Comprimido",
      tmaxMin: 60,
      tmaxMax: 240,
      halfLifeMin: 1800,
      halfLifeMax: 2400,
      doseScaling: "shape_only",
    });
    expect(clonidine?.curveProfiles?.[0]).toMatchObject({
      route: "Oral",
      formulation: "Comprimido",
      tmaxMin: 60,
      tmaxMax: 180,
      doseScaling: "proportional_in_range",
      doseRangeMin: 0.1,
      doseRangeMax: 0.6,
      doseRangeUnit: "mg",
    });
    expect(clonidine?.interactions.some((item) => item.with === "Clonazepam")).toBe(true);
  });

  it("starts empty of invented dosing instructions and marks source review status", () => {
    for (const substance of substances) {
      expect(substance.sourceStatus).toBe("parcial");
      expect(substance.evidence.every((item) => Boolean(item.url && item.title && item.notes))).toBe(true);
      expect(substance.notes.toLowerCase()).not.toContain("dose recomendada");
    }
  });
});
