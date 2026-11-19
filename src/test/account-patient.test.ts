import { describe, it, expect } from "vitest";
import { resolveAccountPatient, scopePatientWorkspace } from "@/lib/db/patient-scope";
import { EMPTY_WORKSPACE } from "@/lib/db/workspace";
import type { Patient, PatientWorkspace } from "@/lib/db/patients";
const a={id:"a",archived:false} as Patient, b={id:"b",archived:false} as Patient;
describe("account identity",()=>{
 it("requires choice for several legacies",()=>expect(resolveAccountPatient([a,b],{})).toBeNull());
 it("keeps saved identity on reload and rejects archived identity",()=>{
  const saved=JSON.parse(JSON.stringify({active_patient_id:"a"}));
  expect(resolveAccountPatient([b,a],saved)?.id).toBe("a");
  expect(resolveAccountPatient([{...a,archived:true},b],saved)).toBeNull();
 });
 it("never mixes other legacy links, even with consent for unlinked history",()=>{
  const pw={patients:[a,b],exposures:[{dose_entry_id:"1",patient_id:"a"},{dose_entry_id:"2",patient_id:"b"}],checkins:[]} as unknown as PatientWorkspace;
  const ws={...EMPTY_WORKSPACE,doses:[{id:"1"},{id:"2"},{id:"3"}] as typeof EMPTY_WORKSPACE.doses};
  expect(scopePatientWorkspace(ws,pw,a).doses.map(d=>d.id)).toEqual(["1"]);
  const consent={...ws,profile:{settings:{account_history_patient_id:"a"}} as unknown as NonNullable<typeof ws.profile>};
  expect(scopePatientWorkspace(consent,pw,a).doses.map(d=>d.id)).toEqual(["1","3"]);
  expect(scopePatientWorkspace(consent,pw,null).doses).toEqual([]);
 });
});