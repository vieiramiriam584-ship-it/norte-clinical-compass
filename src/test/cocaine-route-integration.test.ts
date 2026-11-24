import { describe, expect, it } from "vitest";
import { buildReferenceSubstances } from "@/lib/pharma/catalog-seeds";
import { withCocaineReference } from "@/lib/pharma/cocaine-reference";
import { substanceChildren } from "@/lib/migration/mapping";
import { matchVisualCurveProfile } from "@/lib/pharma/curve-engine";
import type { DoseLog } from "@/lib/pharma/types";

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
