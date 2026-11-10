import { describe, expect, it } from "vitest";
import { calculateAlcoholEthanol, calculateEthanol, isAlcoholSubstance, parseAlcoholNumber } from "../lib/pharma/alcohol";
import { buildReferenceSubstances } from "../lib/pharma/catalog-seeds";

describe("alcohol exposure calculator", () => {
  it("calculates ethanol from 500 mL at 5% ABV", () => {
    const result = calculateAlcoholEthanol(500, 5);
    expect(result).not.toBeNull();
    expect(result!.ethanolML).toBeCloseTo(25, 8);
    expect(result!.ethanolGrams).toBeCloseTo(19.725, 8);
  });

  it("calculates ethanol from 250 mL at 12% ABV", () => {
    const result = calculateAlcoholEthanol(250, 12);
    expect(result).not.toBeNull();
    expect(result!.ethanolML).toBeCloseTo(30, 8);
    expect(result!.ethanolGrams).toBeCloseTo(23.67, 8);
  });

  it("accepts decimal commas", () => {
    expect(parseAlcoholNumber("5,5")).toBe(5.5);
    expect(calculateAlcoholEthanol("250,5", "5,5")!.ethanolML).toBeCloseTo(13.7775, 8);
  });

  it("rejects empty, zero and negative values", () => {
    expect(calculateAlcoholEthanol("", 5)).toBeNull();
    expect(calculateAlcoholEthanol(250, "")).toBeNull();
    expect(calculateAlcoholEthanol(0, 5)).toBeNull();
    expect(calculateAlcoholEthanol(-1, 5)).toBeNull();
    expect(calculateAlcoholEthanol(250, 0)).toBeNull();
    expect(calculateAlcoholEthanol(250, -5)).toBeNull();
  });

  it("rejects non-numeric inputs and ABV above 100%", () => {
    expect(calculateAlcoholEthanol("abc", 5)).toBeNull();
    expect(calculateAlcoholEthanol(250, "vinte")).toBeNull();
    expect(calculateAlcoholEthanol(250, 100.1)).toBeNull();
  });
});

describe("registro de bebidas no diário", () => {
  it("calcula 350 mL a 5% e mantém precisão interna", () => {
    const result = calculateEthanol("350", "5", "350");
    expect(result.valid).toBe(true);
    expect(result.ethanolMl).toBeCloseTo(17.5, 8);
    expect(result.ethanolGrams).toBeCloseTo(13.8075, 8);
  });

  it("aceita vírgula decimal e mantém precisão para arredondamento na interface", () => {
    const result = calculateEthanol("150,5", "4,7", "300");
    expect(result.ethanolMl).toBeCloseTo(7.0735, 8);
    expect(result.ethanolGrams).toBeCloseTo(5.5809915, 8);
  });

  it("não calcula sem volume/teor válidos e rejeita teor acima de 100%", () => {
    expect(calculateEthanol("", "5").valid).toBe(false);
    expect(calculateEthanol("250", "").valid).toBe(false);
    expect(calculateEthanol("250", "100,1").valid).toBe(false);
    expect(calculateEthanol("250", "5", "0").valid).toBe(false);
    expect(calculateEthanol("250", "5").valid).toBe(false);
  });

  it("permite volume consumido maior que uma embalagem", () => {
    expect(calculateEthanol("700", "5", "350").valid).toBe(true);
  });

  it("reconhece o etanol e o inclui no catálogo de referência", () => {
    expect(isAlcoholSubstance("Álcool (etanol)")).toBe(true);
    expect(isAlcoholSubstance("ethanol")).toBe(true);
    expect(isAlcoholSubstance("clonazepam")).toBe(false);
    const alcohol = buildReferenceSubstances().find((item) => item.id === "seed-alcohol-ethanol");
    expect(alcohol?.generic).toBe("Etanol");
    expect(alcohol?.routes).toContain("Oral");
    expect(alcohol?.forms).toContain("Cerveja");
  });
});
