import {describe,it,expect} from "vitest";
import {initialFormulationProfile,profilesForFormulation,linkFormulationProfile,pdRangeErrors} from "@/lib/pharma/formulation-workspace";
import {buildReferenceSubstances} from "@/lib/pharma/catalog-seeds";
import {matchVisualCurveProfile} from "@/lib/pharma/curve-engine";
import type {CurveRow,FormulationRow} from "@/lib/db/workspace";
import type {DoseLog} from "@/lib/pharma/types";
const form={id:"f1",substance_id:"s",label:"Apresentação A",presentation:"Comprimido",route:"Oral",release_type:"IR"} as FormulationRow;
const legacy={id:"p1",substance_id:"s",formulation_id:null,route:"Oral",formulation:"Comprimido IR",release:"IR",tmax_min:60,tmax_max:120,half_life_min:300,half_life_max:600,timeline_units:{tmax:"h"}} as unknown as CurveRow;
describe("formulation-first editor",()=>{
 it("creates a correctly bound draft without inventing scientific values",()=>{
   const p=initialFormulationProfile(form);
   expect(p).toMatchObject({substance_id:"s",formulation_id:"f1",route:"Oral",formulation:"Apresentação A",release:"IR"});
   expect(p.tmax_min).toBeUndefined();expect(p.half_life_min).toBeUndefined();
 });
 it("lists only same-route unbound profiles and never rewrites existing values",()=>{
   const other={...legacy,id:"other",formulation_id:"f2"};
   const wrong={...legacy,id:"wrong",route:"Intravenosa"};
   const choices=profilesForFormulation(form,[legacy,other,wrong]);
   expect(choices.candidates).toEqual([legacy]);expect(choices.bound).toEqual([]);
   expect(linkFormulationProfile(form,legacy)).toEqual({formulation_id:"f1"});
   expect(()=>linkFormulationProfile(form,wrong)).toThrow();
   expect(()=>linkFormulationProfile(form,other)).toThrow();
 });
 it("matches a structured exposure by explicit saved formulation ID",()=>{
   const sub=buildReferenceSubstances().find(s=>s.id==="seed-clonidine")!;
   const profile={...sub.curveProfiles![0]!,formulationId:"f1",route:"Oral"};
   const log={id:"fixture",substanceId:sub.id,substanceName:sub.name,formulationId:"f1",structuredProduct:true,route:"Oral",formulation:"Apresentação A",amount:"",unit:"",at:"2026-01-01T00:00:00Z",context:"",notes:"",effects:"",demo:false} as DoseLog;
   expect(matchVisualCurveProfile({...sub,curveProfiles:[profile]},log)?.id).toBe(profile.id);
   expect(matchVisualCurveProfile({...sub,curveProfiles:[profile]},{...log,route:"Intravenosa"})).toBeNull();
 });
 it("checks chronology and intensity without requiring optional effect-specific timing",()=>{
   expect(pdRangeErrors({peak_intensity:30})).toEqual([]);
   expect(pdRangeErrors({onset_min:10,peak_start_min:5,peak_intensity:120})).toHaveLength(2);
 });
});
