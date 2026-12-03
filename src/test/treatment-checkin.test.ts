import {describe,it,expect} from "vitest";
import {initialCheckinQuestions,readLocalSymptoms,targetFromText,treatmentQuestions,readFrame,type CheckinFrame} from "@/lib/engine/treatment-checkin";
import {treatmentCourse,treatmentVisits} from "@/lib/engine/treatment-course";
import type {PatientMedication} from "@/lib/db/medication-inventory";
describe("check-in unificado",()=>{
 const anxiety=targetFromText("ansiedade");
 const meds=["Clonazepam","Metilfenidato IR","Outro"].map((name,i)=>({id:String(i),medication_name:name,substance_id:String(i),regimen:{targets:[anxiety]}} as PatientMedication));
 it("aplica uma escala para três tratamentos e preserva os papéis clínicos",()=>{
  const qs=treatmentQuestions(meds,[anxiety],[],"basal"),q=qs.filter(q=>q.key==="ansiedade");
  expect(q).toHaveLength(1);expect(q[0].targets).toEqual(["0","1","2"]);expect(q[0].adverse).toContain("1");
  expect(qs.find(q=>q.key==="sonolencia")?.question).toContain("despertar");
  expect(qs.some(q=>q.key==="inicio_tarefa")).toBe(true);
 });
 it("preserva a negativa literal e recusa importações clínicas incompletas",()=>{
  const result=readLocalSymptoms("Hoje não senti ansiedade.");
  expect(result.some(r=>r.quote==="Hoje não senti ansiedade")).toBe(true);
  expect(readFrame({clinical:{unified:{version:1,meds:[null],questions:[],exposures:[],readings:[],interactions:[],limitations:[],attributions:null}}})).toBeNull();
 });
 it("separa a iniciação, a atenção e a experiência de prazer",()=>{
  expect(targetFromText("dificuldade de iniciar tarefas").key).toBe("inicio_tarefa");
  expect(targetFromText("falta de prazer").key).toBe("anedonia");
  expect(targetFromText("dificuldade de telefonar").key).toBe("alvo_dificuldade_de_telefonar");
 });
 it("preserva zero e dados ausentes, direção, basal e coexposição",()=>{
  const qs=treatmentQuestions(meds,[],[],"livre");
  const frame:CheckinFrame={version:1,meds:[{id:"1",name:"M",substanceId:"M",regimen:"R",targets:["ansiedade"],diagnoses:[]}],questions:qs,exposures:[],attributions:{},readings:[],limitations:[],interactions:[]};
  const rows=[80,undefined,0].map((value,i)=>({id:String(i),at:new Date(Date.UTC(2026,1,1,8+i)).toISOString(),notes:"",kind:i?"livre":"basal",scores:{ansiedade:value},sleep:{clinical:{unified:frame}}}));
  const visits=treatmentVisits(rows,0,Infinity),result=treatmentCourse(visits,"1","todos");
  expect(result.trends).toHaveLength(2);
  const t=result.trends.find(t=>t.kind==="livre")!;
  expect(t.points).toHaveLength(1);expect(t.last.value).toBe(0);expect(t.direction).toBe("sem comparação");expect(t.baselineDelta).toBe(-80);expect(t.last.exposure).toContain("Sem tomada");expect(readFrame({clinical:{medications:[]}})).toBeNull();
 });
 it("mantém o livre breve e preserva perguntas personalizadas ao contextualizar o despertar",()=>{
  const list=(mode:string)=>initialCheckinQuestions(mode,treatmentQuestions(meds,[],[],mode),new Set<string>());
  expect(list("livre").map(q=>q.key).sort()).toEqual(["funcionamento","humor"]);
  const basal=treatmentQuestions(meds,[],[],"basal"),free=treatmentQuestions(meds,[],[],"livre");
  expect(basal.find(q=>q.key==="ansiedade")?.question).not.toEqual(free.find(q=>q.key==="ansiedade")?.question);
  expect(basal.find(q=>q.key==="ansiedade")?.monitor).toContain("0");
  const custom={...anxiety,question:"Quanto a ansiedade interferiu na consulta de hoje?"};
  expect(treatmentQuestions([], [custom], [], "basal").find(q=>q.key==="ansiedade")?.question).toBe(custom.question);
 });
});
