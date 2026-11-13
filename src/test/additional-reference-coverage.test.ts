import { describe, expect, it } from "vitest";
import { buildReferenceSubstances } from "@/lib/pharma/catalog-seeds";
import { matchCurveProfile } from "@/lib/pharma/curve-engine";
import type { DoseLog } from "@/lib/pharma/types";
const profiles=buildReferenceSubstances();
const find=(name:string)=>profiles.find(s=>s.name===name)!;
const log=(name:string,formulation:string):DoseLog=>({
  id:"synthetic",demo:false,substanceId:null,substanceName:name,amount:"",unit:"",formulation,route:"Oral",
  at:"2026-11-13T12:00:00.000Z",context:"",notes:"",effects:"",isUnknownDose:true,
});
describe("biblioteca farmacológica documental expandida",()=>{
  it("tem 10 monografias referenciadas, com revisão humana pendente",()=>{
    expect(profiles).toHaveLength(10);
    for(const s of profiles) {
      expect(s.sourceStatus).not.toBe("verificado");
      expect(s.sourceLinks.length).toBeGreaterThan(0);
      expect(s.evidence.length).toBeGreaterThan(0);
    }
  });
  it("sertralina: tempo plasmático diferente de resposta antidepressiva",()=>{
    const s=find("Sertralina");
    expect(s.curveProfiles?.[0]?.tmaxMin).toBe(270);
    expect(s.curveProfiles?.[0]?.tmaxMax).toBe(504);
    expect(s.curveProfiles?.[0]?.doseScaling).toBe("shape_only");
  });
  it("quetiapina: sem formulação, não escolhe IR por hipótese quando XR também existe",()=>{
    const q=find("Quetiapina");
    expect(matchCurveProfile(q,log("Quetiapina",""))).toBeNull();
    expect(matchCurveProfile(q,log("Quetiapina","Comprimido IR"))?.id).toContain("oral-profile");
    expect(matchCurveProfile(q,log("Quetiapina","Comprimido XR"))?.tmaxMin).toBeNull();
  });
  it("fluoxetina e diazepam sem curva individual inventada",()=>{
    for(const name of ["Fluoxetina","Diazepam"]){
      expect(find(name).curveProfiles).toHaveLength(0);
      expect(find(name).pk.some(p=>p.label==="Meia-vida"&&p.min==null)).toBe(true);
    }
  });
});
