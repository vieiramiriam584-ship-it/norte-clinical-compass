import {describe,it,expect} from "vitest";
import {scopePatientWorkspace} from "@/lib/db/patient-scope";
import {EMPTY_WORKSPACE,type Workspace} from "@/lib/db/workspace";
import {patientTargets,targetFromText,treatmentQuestions} from "@/lib/engine/treatment-checkin";
import type {Patient} from "@/lib/db/patients";
const a=targetFromText("ansiedade"),b=targetFromText("anedonia");
const rows=["A","B"].map(id=>({id,source_system:"patient_chart_v1",legacy_payload:{patient_id:id},archived:false}));
const links={patients:[],exposures:[],checkins:[]};
function scoped(id:string|null,legacy:string|null){
 const w={...EMPTY_WORKSPACE,journal:rows,profile:{settings:{patientTreatmentTargets:{A:[a],B:[b]},account_history_patient_id:legacy}}} as unknown as Workspace;
 return scopePatientWorkspace(w,links,id?{id} as Patient:null);
}
describe("cadastro independente e isolamento do prontuário",()=>{
 it.each([null,"A","B"])("recupera alvos do paciente com consentimento legado %s",legacy=>{
  const w=scoped("A",legacy);
  expect(patientTargets(w,"A")).toEqual([a]);
  expect(patientTargets(w,"B")).toEqual([]);
  expect(treatmentQuestions([],patientTargets(w,"A"),[],"livre").filter(q=>q.key===a.key)).toHaveLength(1);
  expect(w.chartEntries?.map(r=>r.id)).toEqual(["A"]);
  expect(w.journal).toEqual([]);
 });
 it("não abre registros na ausência de identidade ativa",()=>{
  const w=scoped(null,"A");expect(w.chartEntries).toEqual([]);expect(patientTargets(w,"A")).toEqual([]);
 });
});
