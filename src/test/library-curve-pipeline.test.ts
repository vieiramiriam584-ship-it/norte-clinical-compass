import { describe, expect, it } from "vitest";
import { buildReferenceSubstances } from "@/lib/pharma/catalog-seeds";
import { supplementLibraryProfiles } from "@/lib/pharma/library-curve-bridge";
import { matchCurveProfile } from "@/lib/pharma/curve-engine";
import { canonicalExposureRoute } from "@/lib/pharma/dose-selection";
import { substanceChildren } from "@/lib/migration/mapping";
import { visualPkProxyForDose } from "@/lib/engine/visual-pk-proxy";
import type { DoseLog } from "@/lib/pharma/types";

const ref=buildReferenceSubstances().find(s=>s.id==="seed-clonidine")!;
const p=ref.curveProfiles![0]!;
const log:DoseLog={id:"test",demo:false,substanceId:"personal",substanceName:ref.name,amount:"0.1",unit:"mg",route:p.route,formulation:p.formulation,at:"2026-01-02T00:00:00Z",context:"",notes:"",effects:""};
describe("library to graph integration",()=>{
 it("supplements a linked empty personal card without changing the original or copying foreign IDs",()=>{
   const personal={...ref,id:"personal",curveProfiles:[]};
   const next=supplementLibraryProfiles(personal,{...ref,curveProfiles:[{...p,formulationId:"foreign"}]});
   expect(next.curveProfiles).toHaveLength(1);
   expect(next.curveProfiles![0]!.formulationId).toBeNull();
   expect(personal.curveProfiles).toHaveLength(0);
   expect(visualPkProxyForDose(next,log)).not.toBeNull();
 });
 it("does not overwrite personal parameters or duplicate identical profiles",()=>{
   const personal={...ref,curveProfiles:[{...p,tmaxMin:123}]};
   expect(supplementLibraryProfiles(personal,{...ref,curveProfiles:[p]})).toBe(personal);
 });
 it("matches an explicitly selected presentation when the imported profile has no FK, rejecting ambiguity",()=>{
   const selected={id:"selected",route:"Oral",presentation:"Apresentação de teste",releaseMechanism:"IR",absorptionNotes:"",foodEffect:"",manipulationCautions:"",source:""};
   const profile={...p,route:"Oral",formulation:selected.presentation,release:"IR",formulationId:null};
   const s={...ref,formulations:[selected],curveProfiles:[profile]};
   const d={...log,route:"Oral",formulation:selected.presentation,formulationId:selected.id};
   expect(matchCurveProfile(s,d)).toBe(profile);
   expect(matchCurveProfile({...s,curveProfiles:[profile,{...profile,id:"duplicate"}]},d)).toBeNull();
   expect(matchCurveProfile(s,{...d,route:"Intranasal"})).toBeNull();
   expect(matchCurveProfile(s,{...d,structuredProduct:true})).toBeNull();
 });
 it("keeps documented plateau and steady state during import",()=>{
   const s={...ref,curveProfiles:[{...p,plateauDurationMin:10,plateauDurationMax:20,steadyStateMin:100,steadyStateMax:200,steadyStateSource:"test"}]};
   const c=substanceChildren(s,"personal","test","test").curves[0]!;
   expect([c.plateau_min,c.plateau_max,c.steady_state_min,c.steady_state_max,c.steady_state_source]).toEqual([10,20,100,200,"test"]);
 });
 it("normalizes route abbreviations without crossing routes",()=>{
   expect(canonicalExposureRoute("VO")).toBe("oral");
   expect(canonicalExposureRoute("IV")).toBe("intravenous");
 });
});
