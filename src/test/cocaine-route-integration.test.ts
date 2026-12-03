import { describe, expect, it } from "vitest";
import { buildReferenceSubstances } from "@/lib/pharma/catalog-seeds";
import { withCocaineReference } from "@/lib/pharma/cocaine-reference";
import { substanceChildren } from "@/lib/migration/mapping";
import { buildPdModels } from "@/lib/engine/curves";
import { effectWindows } from "@/lib/engine/effect-window";
import { visualPkProxyForDose } from "@/lib/engine/visual-pk-proxy";
import { supplementLibraryProfiles } from "@/lib/pharma/library-curve-bridge";
import { matchCurveProfile, matchVisualCurveProfile } from "@/lib/pharma/curve-engine";
import type { AppData, DoseLog } from "@/lib/pharma/types";

describe("cocaine route-specific integration",()=>{
 const cocaine=buildReferenceSubstances().find(s=>s.id==="seed-cocaine-intranasal")!;
 const makeLog=(route:string,formulation:string):DoseLog=>({
  id:"test",demo:false,substanceId:cocaine.id,substanceName:cocaine.name,
  amount:"1",unit:"mg",route,formulation,at:"2026-01-02T00:00:00.000Z",context:"",notes:"",effects:"",
 });
 it("imports the route explicitly rather than relying on default oral",()=>{
  const children=substanceChildren(cocaine,cocaine.id,"test","test");
  expect(children.formulations.map(f=>[f.label,f.route])).toEqual([
   ["cocaína pó intranasal","Intranasal"],
   ["solução cocaína intravenosa","Intravenosa"],
  ]);
 });
 it("matches both old powder labels and new presentation without altering clinical PK for IV",()=>{
  expect(matchVisualCurveProfile(cocaine,makeLog("Intranasal","Pó"))?.route).toBe("Intranasal");
  expect(matchVisualCurveProfile(cocaine,makeLog("Intranasal","cocaína pó intranasal"))?.route).toBe("Intranasal");
  const iv=matchVisualCurveProfile(cocaine,makeLog("Intravenosa","solução cocaína intravenosa"));
  expect(iv?.tmaxMin).toBeNull();
  expect(iv?.effectOnsetMin).toBeGreaterThan(0);
 });
 it("resolves the current powder presentation even when the stored PK profile says Pó",()=>{
  const log=makeLog("Intranasal","cocaína pó intranasal");
  expect(matchCurveProfile(cocaine,log)?.formulation).toBe("Pó");
  expect(visualPkProxyForDose(cocaine,log)).not.toBeNull();
 });
 it("draws a documentary graph for a selected imported powder presentation with an unbound PK profile",()=>{
  const log={...makeLog("Intranasal","cocaína pó intranasal"),formulationId:"coc-form-1",structuredProduct:true};
  const p=matchVisualCurveProfile(cocaine,log);
  expect(p?.formulation).toBe("Pó");
  expect(matchCurveProfile(cocaine,log)).toBeNull();
  expect(visualPkProxyForDose(cocaine,log)).not.toBeNull();
  const data={substances:[cocaine],logs:[log]} as AppData;
  const ws={effects:[],pdProfiles:[]} as unknown as Parameters<typeof buildPdModels>[0];
  expect(buildPdModels(ws,data,[log.id]).models).toEqual([]);
  expect(effectWindows(log,cocaine,[]).some(w=>w.schematic?.provenance==="perfil_cadastrado"&&w.evidence==="community")).toBe(true);
  expect(matchVisualCurveProfile(cocaine,{...log,formulationId:"coc-form-2"})).toBeNull();
  expect(matchVisualCurveProfile(cocaine,{...log,formulation:"solução nasal tópica"})).toBeNull();
  expect(matchVisualCurveProfile(cocaine,{...log,route:"Intravenosa"})).toBeNull();
 });
 it("does not add duplicate powder aliases from linked library profiles",()=>{
  const personal={...cocaine,curveProfiles:[{...cocaine.curveProfiles![0]!,formulation:"cocaína pó intranasal"}]};
  const next=supplementLibraryProfiles(personal,cocaine);
  expect(next.curveProfiles).toHaveLength(2);
  expect(next.curveProfiles?.filter(p=>p.route==="Intranasal")).toHaveLength(1);
 });
 it("fills only missing route and interaction references, preserving custom timings",()=>{
  const custom={...cocaine,curveProfiles:[{...cocaine.curveProfiles![0]!,effectOnsetMin:8}],interactions:[],sourceLinks:[]};
  const next=withCocaineReference(custom);
  expect(next.curveProfiles).toHaveLength(2);
  expect(next.curveProfiles?.[0]?.effectOnsetMin).toBe(8);
  expect(next.curveProfiles?.[1]?.route).toBe("Intravenosa");
  expect(next.interactions.some(i=>i.with==="Clonazepam")).toBe(true);
  expect(custom.curveProfiles).toHaveLength(1);
 });
});
