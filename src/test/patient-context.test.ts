import {describe,expect,it} from "vitest";
import {buildPatientNarrative} from "@/lib/engine/patient-context";
import type {Patient} from "@/lib/db/patients";
const base={id:"patientA",code:"A",user_id:"owner",display_label:"",age:36,psychiatric:"",
 confirmed_diagnoses:[],neurodevelopmental:"",cognitive_baseline:"",substance_use_history:"",current_treatment:"",
 risk_history:"",safety_plan:"",care_notes:"",archived:false,
 created_at:"2026-11-01T10:00:00Z",updated_at:"2026-11-01T10:00:00Z"} as Patient;
const at=Date.parse("2026-11-14T12:00:00Z");
const record=(name:string,hours=1)=>({id:name,at:new Date(at-hours*3600000).toISOString(),
 name,amount:"5",unit:"mg",route:"Oral"});
describe("patient-isolated, source-aware clinical reasoning",()=>{
 it("does not label ADHD as confirmed based on unverified raw diagnostic text",()=>{
  const p={...base,psychiatric:"Possível TDAH",confirmed_diagnoses:["TDAH"]};
  const n=buildPatientNarrative(p,[record("Clonazepam")],[],at);
  expect(n.some(x=>x.id==="adhd")).toBe(false);
 });
 it("confirmed ADHD adds developmental context but not a diagnosis of medication-induced cognitive damage",()=>{
  const p={...base,confirmed_diagnoses:[{name:"TDAH",status:"confirmado",source:"Avaliação clínica"}]};
  const n=buildPatientNarrative(p,[record("Clonazepam")],[],at);
  expect(n.some(x=>x.id==="adhd")).toBe(true);
  expect(n.find(x=>x.id==="benzocognition")?.caveat).toMatch(/não demonstra/i);
 });
 it("historical suicidal behavior triggers a safety-review priority, not an unmeasured imminent-risk score",()=>{
  const n=buildPatientNarrative({...base,risk_history:"Tentativa de suicídio anterior"},[],[],at);
  expect(n[0]?.id).toBe("suicide");
  expect(n[0]?.caveat).toMatch(/não equivale/i);
 });
 it("long-term clonazepam history requires clinical supervised withdrawal assessment",()=>{
  const n=buildPatientNarrative({...base,substance_use_history:"Uso crônico há anos, redosagem"},[record("Clonazepam")],[],at);
  expect(n.some(x=>x.id==="benzotaper")).toBe(true);
  expect(n.find(x=>x.id==="benzotaper")?.nextSteps).toMatch(/acompanhamento da abstinência/i);
 });
 it("recent opioid with benzodiazepine includes respiratory risk; absence is not interpreted as safety",()=>{
  const n=buildPatientNarrative(base,[record("Clonazepam"),record("Metadona")],[],at);
  expect(n.find(x=>x.id==="coexposure")?.interpretation).toMatch(/hipoventilação/);
  expect(buildPatientNarrative(base,[],[],at)[0]?.id).toBe("incomplete");
 });
});
