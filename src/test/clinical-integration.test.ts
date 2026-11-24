import {describe,it,expect} from "vitest";
import {resolveRecordedFormulation,selectRecordedFormulation} from "@/lib/engine/recorded-formulation";
import {clinicalIntegration,exposureIntegration} from "@/lib/engine/clinical-integration";
import {buildReferenceSubstances} from "@/lib/pharma/catalog-seeds";
import {scopePatientWorkspace} from "@/lib/db/patient-scope";
import type {Workspace,FormulationRow,SubstanceRow,DoseRow,CurveRow} from "@/lib/db/workspace";
import type {Patient,PatientWorkspace} from "@/lib/db/patients";
import type {AppData,DoseLog} from "@/lib/pharma/types";
const s={id:"s",archived:false,name:"Medicamento"} as SubstanceRow;
const f={id:"f",substance_id:"s",route:"Oral",label:"Comprimido A",presentation:"Comprimido"} as FormulationRow;
const g={...f,id:"g",label:"Comprimido B"};
describe("clinical integration",()=>{
 it("links only exact unique formulations or explicit IDs; never substitutes another route",()=>{
  const ws={substances:[s],formulations:[f,g]};
  expect(resolveRecordedFormulation(ws,{substanceId:"s",route:"Oral",formulation:"Comprimido"})).toBeNull();
  expect(resolveRecordedFormulation(ws,{substanceId:"s",route:"VO",formulation:"Comprimido A"})?.id).toBe("f");
  expect(resolveRecordedFormulation(ws,{substanceId:"s",route:"Intravenosa",formulation:"Comprimido A",formulationId:"f"})).toBeNull();
  expect(selectRecordedFormulation(ws,"s","g")?.formulationId).toBe("g");
  expect(selectRecordedFormulation(ws,"another","g")).toBeNull();
 });
 it("identifies missing and incompatible profile links in actual catalog",()=>{
  const ws={substances:[s],formulations:[f,g],curves:[{substance_id:"s",formulation_id:"g",route:"Intravenosa"} as CurveRow]} as Workspace;
  const result=clinicalIntegration(ws,{logs:[],substances:[]} as unknown as AppData);
  expect(result.presentationStatus.map(x=>x.reason)).toEqual(["Sem perfil vinculado","Via do perfil incompatível"]);
 });
 it("reports profile status with the same resolver and respects hidden exposure",()=>{
  const sub=buildReferenceSubstances().find(s=>s.id==="seed-clonidine")!;
  const log={id:"d",substanceId:sub.id,substanceName:sub.name,formulationId:"f",structuredProduct:true,route:"Oral",formulation:"Comprimido A",amount:"",unit:"",at:"2026-01-01T00:00:00Z",context:"",notes:"",effects:"",demo:false,hiddenInTimeline:true} as DoseLog;
  expect(exposureIntegration(log,sub).profileId).toBeNull();
  const bound={...sub,curveProfiles:[{...sub.curveProfiles![0]!,formulationId:"f"}]};
  expect(exposureIntegration(log,bound)).toMatchObject({hidden:true,profileId:bound.curveProfiles[0]!.id});
 });
 it("never includes unassigned or another patient's history without explicit scope confirmation",()=>{
  const ws={doses:[{id:"a"},{id:"b"},{id:"u"}] as DoseRow[],profile:null,checkins:[],journal:[],symptoms:[],vitals:[],orthostatics:[],tolerance:[],assessments:[]} as unknown as Workspace;
  const pw={patients:[],checkins:[],exposures:[{dose_entry_id:"a",patient_id:"p"},{dose_entry_id:"b",patient_id:"other"}]} as unknown as PatientWorkspace;
  expect(scopePatientWorkspace(ws,pw,{id:"p"} as Patient).doses.map(d=>d.id)).toEqual(["a"]);
 });
});
