import {describe,it,expect} from "vitest";
import {readFileSync} from "node:fs";
import type {Workspace} from "@/lib/db/workspace";
import type {Substance,CurveProfile,DoseLog} from "@/lib/pharma/types";
import {canonicalExposureRoute,routeFormulationChoice,exposureFormulationLabel,resolveSubstanceForExposure} from "@/lib/pharma/dose-selection";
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
 it("labels non-approved intranasal tablet without creating a nasal marketed formulation",()=>{
  expect(exposureFormulationLabel(sub,oral)).toBe("Comprimido IR");
  expect(exposureFormulationLabel(sub,nasal)).toMatch(/comprimido IR.*intranasal.*não aprovado/i);
 });
 it("refuses to reuse oral PK for intranasal record even if tablet release is IR",()=>{
  const p={id:"oral-pk",route:"Oral",formulation:"Comprimido IR",release:"IR"} as CurveProfile;
  const legacy={...sub,curveProfiles:[p]} as unknown as Substance;
  const log={id:"dose",route:"Intranasal",formulation:exposureFormulationLabel(sub,nasal)} as DoseLog;
  expect(matchCurveProfile(legacy,log)).toBeNull();
 });
});
describe("nested patient charts render",()=>{
 it("parent route provides an outlet and record creation opens the saved child path",()=>{
  const page=readFileSync("src/routes/_authenticated/pacientes.tsx","utf8");
  expect(page).toContain("component:PatientsLayout");
  expect(page).toContain("<Outlet/>");
  expect(page).toContain('to:"/pacientes/$patientId",params:{patientId:created.id}');
  const tree=readFileSync("src/routeTree.gen.ts","utf8");
  expect(tree).toContain("AuthenticatedPacientesPatientIdRoute");
 });
 it("patient chart includes real clinical and inventory tabs",()=>{
  const page=readFileSync("src/routes/_authenticated/pacientes.$patientId.tsx","utf8");
  for(const tab of ["prontuario","curvas","tratamento","interpretacao"]){
   expect(page).toContain('TabsTrigger value="'+tab+'"');
   expect(page).toContain('TabsContent value="'+tab+'"');
  }
 });
});
