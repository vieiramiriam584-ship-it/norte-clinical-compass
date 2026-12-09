import {describe,it,expect} from "vitest";
import {buildClinicalDigest,copilotFacts,groundDigestItems} from "@/lib/engine/clinical-digest";
import {DEFAULT_CLINICAL_PREFERENCES} from "@/lib/engine/clinical-preferences";
import {toAppData} from "@/lib/db/adapter";
import {EMPTY_WORKSPACE,type Workspace} from "@/lib/db/workspace";
import type {Patient} from "@/lib/db/patients";
const now=Date.parse("2026-12-06T17:25:00Z");
const patient={id:"private-patient",age:null,confirmed_diagnoses:[],psychiatric:"",neurodevelopmental:"",current_treatment:"",cognitive_baseline:"",substance_use_history:""} as unknown as Patient;
const dose=(id:string,at:string,amount:string)=>({id,at,amount,unit:"mg",route:"VO",substance_name:"Metadona",substance_id:null,formulation:"",archived:false,demo:false,is_unknown_dose:false,is_dose_estimate:false,notes:"",meal_context:{}} as Workspace["doses"][number]);
const build=(ws:Workspace)=>buildClinicalDigest({ws,data:toAppData(ws),patient,medications:[],referenceTime:now,lookbackHours:24,preferences:DEFAULT_CLINICAL_PREFERENCES});
describe("copiloto automático",()=>{
 it("analisa doses registradas sem formulário, excluindo futuras e arquivadas",()=>{
  const ws={...EMPTY_WORKSPACE,doses:[dose("a","2026-12-06T11:57:00Z","10"),dose("b","2026-12-06T13:54:00Z","10"),dose("c","2026-12-06T16:08:00Z","20"),dose("future","2026-12-06T18:00:00Z","80"),{...dose("archive","2026-12-06T16:09:00Z","100"),archived:true}]};
  const digest=build(ws);
  expect(digest.coverage.doses).toBe(3);
  const facts=digest.facts.filter(f=>f.section==="Momento e exposições");
  expect(facts.some(f=>f.text.includes("40 mg"))).toBe(true);
  expect(facts.some(f=>f.text.includes("Sedação"))).toBe(true);
  expect(facts.flatMap(f=>f.sourceKeys)).not.toContain("dose:future");
  expect(JSON.stringify(copilotFacts(digest))).not.toContain("private-patient");
  expect(JSON.stringify(copilotFacts(digest))).not.toContain("dose:future");
 });
 it("dados ausentes não viram resposta clínica negativa",()=>{
  const digest=build(EMPTY_WORKSPACE);
  expect(digest.facts.some(f=>f.title==="Sem check-ins no intervalo")).toBe(true);
  expect(digest.facts.some(f=>f.title==="Sem sinais vitais no intervalo")).toBe(true);
 });
 it("rejeita achados de IA com IDs inventados ou sem referência",()=>{
  const base={section:"Evolução" as const,kind:"hipótese" as const,title:"Teste",text:"Hipótese",ids:["F1"]};
  expect(groundDigestItems([base,{...base,ids:["F999"]},{...base,ids:[]}],[{id:"F1"}])).toEqual([base]);
 });
});
