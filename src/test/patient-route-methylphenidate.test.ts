import {describe,it,expect} from "vitest";
import {readFileSync} from "node:fs";
import type {Workspace} from "@/lib/db/workspace";
import type {Substance,CurveProfile,DoseLog} from "@/lib/pharma/types";
import {canonicalExposureRoute,routeFormulationChoice,exposureFormulationLabel,exposureRouteLabel,resolveSubstanceForExposure} from "@/lib/pharma/dose-selection";
import {matchCurveProfile} from "@/lib/pharma/curve-engine";
const sub={id:"m",name:"Metilfenidato IR",generic:"Cloridrato de metilfenidato",archived:false} as Workspace["substances"][number];
const oral={id:"oral",substance_id:"m",route:"Oral",label:"Comprimido IR",release_type:"IR"} as Workspace["formulations"][number];
const nasal={id:"nasal",substance_id:"m",route:"Intranasal",label:"Metilfenidato Intranasal",release_type:"IR"} as Workspace["formulations"][number];
const ws={substances:[sub],formulations:[oral,nasal],aliases:[]} as Pick<Workspace,"substances"|"formulations"|"aliases">;
describe("methylphenidate: release formulation and route never conflated",()=>{
 it("identifies the molecule once, then chooses the correct route-specific presentation",()=>{
  expect(resolveSubstanceForExposure(ws,"Metilfenidato IR").substance?.id).toBe("m");
  expect(routeFormulationChoice(ws,"m","Oral")?.id).toBe("oral");
  expect(routeFormulationChoice(ws,"m","Intranasal")?.id).toBe("nasal");
  expect(canonicalExposureRoute("via intranasal")).toBe("intranasal");
 });
 it("preserves the product label without inferring tablet release from the route",()=>{
  expect(exposureFormulationLabel(sub,oral)).toBe("Comprimido IR");
  expect(exposureFormulationLabel(sub,nasal)).toBe(nasal.label+" — uso intranasal (não aprovado)");
  expect(exposureFormulationLabel(sub,{...nasal,label:"Comprimido XR",release_type:"XR"})).toBe("Comprimido XR — uso intranasal (não aprovado)");
  expect(exposureFormulationLabel(sub,{...nasal,label:"Produto não identificado",release_type:""})).not.toMatch(/\bIR\b/);
  expect(exposureRouteLabel(sub,"Intranasal")).not.toMatch(/\bIR\b|\bXR\b/);
 });
 it("refuses to reuse oral PK for intranasal record even if tablet release is IR",()=>{
  const p={id:"oral-pk",route:"Oral",formulation:"Comprimido IR",release:"IR"} as CurveProfile;
  const legacy={...sub,curveProfiles:[p]} as unknown as Substance;
  const log={id:"dose",route:"Intranasal",formulation:exposureFormulationLabel(sub,nasal)} as DoseLog;
  expect(matchCurveProfile(legacy,log)).toBeNull();
 });
});
describe("legacy patient routes",()=>{
 it("keeps chart and interpretation bookmarks connected to account screens",()=>{
  const page=readFileSync("src/routes/_authenticated/pacientes.$patientId.tsx","utf8");
  for (const path of ["/curvas", "/interpretacao-clinica", "/pacientes"]) expect(page).toContain('to: "' + path + '"');
 });
});
