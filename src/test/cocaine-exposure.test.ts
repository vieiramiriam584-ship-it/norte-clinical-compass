import { describe, expect, it } from "vitest";
import { cocaineSampleMetadata, exposureMetadata, formatCocaineExposure, isCocaineName, parsePercent } from "@/lib/pharma/cocaine-exposure";
import {doseRowToLog} from "@/lib/db/adapter";
import type {DoseRow} from "@/lib/db/workspace";

describe("cocaine sample data provenance",()=>{
  it("calculates percent on the supplied sample mass without treating it as systemic exposure",()=>{
    const x=cocaineSampleMetadata("100","mg","Cloridrato relatado","reported","50");
    expect(x.declaredSampleMg).toBe(100);
    expect(x.estimatedCocaineMg).toBe(50);
    expect(x.interpretation).toBe("estimated_chemical_content");
    expect(formatCocaineExposure(x)).toContain("50 mg");
  });
  it("never confuses grams with milligrams",()=>{
    const x=cocaineSampleMetadata("100","g","Não informado","reported","50");
    expect(x.declaredSampleMg).toBe(100000);
    expect(x.estimatedCocaineMg).toBe(50000);
  });
  it("retains nominal mass but never invents active amount when purity unknown",()=>{
    const x=cocaineSampleMetadata("37","mg","Desconhecido","unknown","");
    expect(x.declaredSampleMg).toBe(37);
    expect(x.estimatedCocaineMg).toBeNull();
    expect(x.interpretation).toBe("declared_sample_only");
    expect(formatCocaineExposure(x)).toContain("ativo não estimável");
  });
  it("rejects invalid purity, units and impossible amounts",()=>{
    expect(parsePercent("101")).toBeNull();
    expect(parsePercent("-1")).toBeNull();
    expect(cocaineSampleMetadata("NaN","mg","","reported","50").estimatedCocaineMg).toBeNull();
    expect(cocaineSampleMetadata("10","mL","","reported","80").estimatedCocaineMg).toBeNull();
  });
  it("parses structured metadata and does not mistake cocaethylene for cocaine",()=>{
    expect(isCocaineName("Cocaína")).toBe(true);
    expect(isCocaineName("Cocaine hydrochloride")).toBe(true);
    expect(isCocaineName("Cocaetileno")).toBe(false);
    const result=exposureMetadata({cocaine:cocaineSampleMetadata("37","mg","","unknown",""),perceivedIntensity:"fraca"});
    expect(result.cocaine?.declaredSampleMg).toBe(37);
    expect(result.perceivedIntensity).toBe("fraca");
  });
  it("retains observations when the server replaces effective_dose with its calculation",()=>{
    const cocaine=cocaineSampleMetadata("37","mg","Composição informada","reported","40");
    const row={effective_dose:{mass_mg:37},meal_context:{state:"Em jejum",exposure_observations:{version:1,cocaine,perceivedIntensity:"forte"}}} as unknown as DoseRow;
    expect(exposureMetadata(row.effective_dose,row.meal_context)).toEqual({cocaine,perceivedIntensity:"forte"});
    const legacy=doseRowToLog(row);
    expect(exposureMetadata(legacy.effectiveDose)).toEqual({cocaine,perceivedIntensity:"forte"});
    expect(legacy.effectiveDose).toHaveProperty("mass_mg",37);
    expect(row.effective_dose).toEqual({mass_mg:37});
    expect(row.meal_context.state).toBe("Em jejum");
  });
  it("honors deliberately cleared observations without reviving legacy values",()=>{
    const old={cocaine:cocaineSampleMetadata("37","mg","","unknown",""),perceivedIntensity:"forte"};
    expect(exposureMetadata(old,{}).cocaine).toBeDefined();
    expect(exposureMetadata(old,{exposure_observations:{version:1,perceivedIntensity:""}})).toEqual({cocaine:undefined,perceivedIntensity:""});
  });
});
