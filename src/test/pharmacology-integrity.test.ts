import {describe,it,expect} from "vitest";
import {auditPharmacology} from "@/lib/engine/pharmacology-integrity";
import {EMPTY_WORKSPACE,type SubstanceRow,type FormulationRow,type PkParamRow,type PdProfileRow} from "@/lib/db/workspace";
const s={id:"s",name:"Medicamento",archived:false} as SubstanceRow;
const f={id:"f",substance_id:"s",label:"Comprimido",route:"Oral"} as FormulationRow;
describe("persisted pharmacological integrity",()=>{
 it("identifies invalid ADME and dangling links without writing to records",()=>{
  const p={id:"p",substance_id:"s",formulation_id:"unknown",parameter:"bioavailability",range_min:110,range_max:80,unit:"%",source_text:"",evidence_source_id:null} as PkParamRow;
  const ws={...EMPTY_WORKSPACE,substances:[s],formulations:[f],pkParams:[p]};
  const original=JSON.stringify(ws);
  expect(auditPharmacology(ws).map(x=>x.code).sort()).toEqual(["adme_owner","adme_range","adme_unsourced"]);
  expect(JSON.stringify(ws)).toBe(original);
 });
 it("detects ambiguous PD and excludes archived cards",()=>{
  const a={id:"a",substance_id:"s",curve_profile_id:"missing",effect_name:"Efeito",peak_intensity:120} as PdProfileRow;
  const ws={...EMPTY_WORKSPACE,substances:[s],formulations:[f],pdProfiles:[a,{...a,id:"b"}]};
  expect(auditPharmacology(ws).filter(x=>x.code==="pd_ambiguous")).toHaveLength(2);
  expect(auditPharmacology(ws).filter(x=>x.code==="pd_owner")).toHaveLength(2);
  expect(auditPharmacology({...ws,substances:[{...s,archived:true}]})).toEqual([]);
 });
});
