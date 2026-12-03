import {describe,expect,it} from "vitest";
import catalog from "@/data/current-medication-monographs.json";
import {EMPTY_WORKSPACE,type Workspace} from "@/lib/db/workspace";
import {resolveSubstanceForExposure,preferredExposureUnit} from "@/lib/pharma/dose-selection";
import {UNITS} from "@/lib/domain";
const data=catalog.monographs;
const sub=(id:string,name:string,archived=false,unit="mg")=>({id,name,generic:name,archived,custom:[{key:"doseUnit",value:unit}]});
describe("current medication monographs for recording only",()=>{
 it("ships the requested five source-backed identities without doses or patient assignments",()=>{
  expect(data.map(x=>x.name).sort()).toEqual(["Clonazepam","Clonidina IR","Metadona","Metilfenidato IR","Venlafaxina XR"].sort());
  expect(new Set(data.map(x=>x.key)).size).toBe(5);
  for(const item of data){
   expect(item.mechanism.length).toBeGreaterThan(100);
   expect(item.evidence.length).toBeGreaterThan(0);
   expect(item.formulations.length).toBeGreaterThan(0);
   expect(item.pd.length).toBeGreaterThan(0);
   expect(item.pk.length).toBeGreaterThan(1);
   expect(item.sourceLinks.every(x=>x.startsWith("https://"))).toBe(true);
  }
  expect(JSON.stringify(catalog)).not.toMatch(/"patient_id"|"dose_entries"|"medication_orders"/);
 });
 it("records methylphenidate intranasal exposures without pretending oral PK estimates apply",()=>{
  const methyl=data.find(x=>x.name==="Metilfenidato IR")!;
  expect(methyl.routes).toContain("Intranasal");
  expect(methyl.formulations.some(f=>f.route==="Intranasal" && f.source.includes("12927656"))).toBe(true);
  expect(methyl.routes).toContain("Oral");
  expect(methyl.curves.filter(x=>x.route==="Intranasal")).toHaveLength(0);
  expect(methyl.pk.find(x=>x.route==="Intranasal")?.value_text).toMatch(/não estimável/i);
 });
 it("preserves dose unit micrograms and distinct modified release preparations",()=>{
  const clonidine=data.find(x=>x.name==="Clonidina IR")!;
  expect(clonidine.doseUnit).toBe("µg");
  expect(UNITS).toContain("µg");
  expect(UNITS).toContain("ug");
  expect(UNITS).toContain("mcg");
  expect(data.find(x=>x.name==="Venlafaxina XR")!.curves[0]!.release).toMatch(/XR/);
  expect(data.find(x=>x.name==="Clonazepam")!.curves[0]!.release).toMatch(/IR/);
 });
 it("does not auto-link archived clonazepam instead of active version",()=>{
  const ws={...EMPTY_WORKSPACE,substances:[sub("archived","Clonazepam",true),sub("active","Clonazepam",false)],
   formulations:[{id:"f1",substance_id:"active",label:"Comprimido IR",route:"Oral"}],aliases:[]} as unknown as Workspace;
  const resolved=resolveSubstanceForExposure(ws,"Clonazepam");
  expect(resolved.substance?.id).toBe("active");
  expect(resolved.formulation?.label).toBe("Comprimido IR");
 });
 it("uses µg when clonidine is chosen without treating it as milligrams",()=>{
  expect(preferredExposureUnit(sub("c","Clonidina IR",false,"µg"))).toBe("µg");
  expect(preferredExposureUnit(sub("m","Metadona",false,"mg"))).toBe("mg");
 });
});
