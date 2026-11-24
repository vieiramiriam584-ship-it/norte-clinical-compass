import { describe, expect, it } from "vitest";
import { cocaineSampleMetadata, exposureMetadata, formatCocaineExposure, isCocaineName, parsePercent } from "@/lib/pharma/cocaine-exposure";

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
  it("retains 30mg nominal but never invents active amount when purity unknown",()=>{
    const x=cocaineSampleMetadata("30","mg","Desconhecido","unknown","");
    expect(x.declaredSampleMg).toBe(30);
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
    const result=exposureMetadata({cocaine:cocaineSampleMetadata("30","mg","","unknown",""),perceivedIntensity:"fraca"});
    expect(result.cocaine?.declaredSampleMg).toBe(30);
    expect(result.perceivedIntensity).toBe("fraca");
  });
});
