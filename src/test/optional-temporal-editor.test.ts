import {describe,expect,it} from "vitest";
import {
 TEMPORAL_FIELDS,convertToMinutes,convertFromMinutes,temporalDisplayPair,
 hasDocumentedTemporalInterval,isOptionalTemporalFieldActive,validateTemporalRanges
} from "@/lib/pharma/temporal-ranges";
import type {CurveRow} from "@/lib/db/workspace";
const field=(key:string)=>TEMPORAL_FIELDS.find(f=>f.key===key)!;
describe("Editor PK opcional",()=>{
  it("reconhece o steady state como campo opcional que fica vazio quando não documentado",()=>{
    expect(field("steady_state").optional).toBe(true);
    const empty={} as CurveRow;
    expect(isOptionalTemporalFieldActive(empty,field("steady_state"))).toBe(false);
    expect(isOptionalTemporalFieldActive(empty,field("steady_state"),true)).toBe(true);
  });
  it("campo com valores salvos é automaticamente mostrado, mas pode ser ocultado sem exclusão",()=>{
    const row={plateau_min:15,plateau_max:30} as CurveRow;
    expect(hasDocumentedTemporalInterval(row,"plateau")).toBe(true);
    expect(isOptionalTemporalFieldActive(row,field("plateau"))).toBe(true);
    expect(isOptionalTemporalFieldActive(row,field("plateau"),false)).toBe(false);
    expect(temporalDisplayPair(row,"plateau","min")).toEqual({min:15,max:30});
  });
  it("alternar unidades de exibição preserva a duração física, inclusive segundos e dias",()=>{
    const minutes=convertToMinutes(2,"h");
    expect(minutes).toBe(120);
    expect(convertFromMinutes(minutes,"h")).toBe(2);
    expect(convertFromMinutes(minutes,"s")).toBe(7200);
    expect(convertToMinutes(1,"d")).toBe(1440);
    expect(convertFromMinutes(1440,"d")).toBe(1);
  });
  it("não assume intervalos ausentes e exige mínimo menor ou igual ao máximo",()=>{
    const row={half_life_min:180,half_life_max:120} as CurveRow;
    expect(validateTemporalRanges(row).some(m=>m.includes("mínimo maior que máximo"))).toBe(true);
    const empty={} as CurveRow;
    expect(temporalDisplayPair(empty,"half_life","h")).toEqual({min:null,max:null});
  });
});
