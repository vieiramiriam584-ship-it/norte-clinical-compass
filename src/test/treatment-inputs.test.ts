import { describe, expect, it } from "vitest";
import { treatmentFormulations, stockQuantityError, STOCK_UNITS } from "@/lib/patients/treatment-inputs";

const records = [
  { id: "oral", substance_id: "a", label: "Comprimido IR", route: "Oral" },
  { id: "x", substance_id: "b", label: "Cápsula XR", route: "Oral" },
  { id: "nasal", substance_id: "a", label: "Spray nasal", route: "Intranasal" },
  { id: "bad", substance_id: "a", label: "", route: "Oral" },
];

describe("formulação selecionada explicitamente", () => {
  it("mostra somente apresentações vinculadas à substância", () => {
    expect(treatmentFormulations(records,"a").map((r)=>r.id)).toEqual(["nasal","oral"]);
  });
  it("não inventa via/formulação quando não há apresentação cadastrada", () => {
    expect(treatmentFormulations(records,"c")).toEqual([]);
    expect(treatmentFormulations(records,"")).toEqual([]);
  });
  it("não modifica a ordem original dos registros", () => {
    treatmentFormulations(records,"a");
    expect(records.map((r)=>r.id)).toEqual(["oral","x","nasal","bad"]);
  });
});

describe("consistência entre unidade física e quantidade", () => {
  it("possui conjunto controlado de unidades físicas", () => {
    expect(new Set(STOCK_UNITS.map((u)=>u.value)).size).toBe(STOCK_UNITS.length);
  });
  it("bloqueia fração de comprimido, cápsula, frasco e ampola", () => {
    for(const unit of ["comprimido(s)","cápsula(s)","frasco(s)","ampola(s)","adesivo(s)","unidade(s)"])
      expect(stockQuantityError(1.5,unit)).not.toBeNull();
  });
  it("permite volume mL com até três casas decimais", () => {
    expect(stockQuantityError(1.125,"mL")).toBeNull();
    expect(stockQuantityError(1.1251,"mL")).not.toBeNull();
  });
  it("rejeita unidades arbitrárias e quantidades inválidas", () => {
    expect(stockQuantityError(1,"mg")).not.toBeNull();
    expect(stockQuantityError(Number.NaN,"mL")).not.toBeNull();
    expect(stockQuantityError(-1,"mL")).not.toBeNull();
    expect(stockQuantityError(0,"mL")).not.toBeNull();
    expect(stockQuantityError(0,"mL",true)).toBeNull();
  });
});
