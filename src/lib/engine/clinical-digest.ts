import type {Workspace} from "@/lib/db/workspace";
import type {Patient} from "@/lib/db/patients";
import type {PatientMedication} from "@/lib/db/medication-inventory";
import type {AppData} from "@/lib/pharma/types";
import type {ClinicalPreferences} from "./clinical-preferences";
import {clinicalMoment} from "./clinical-moment";
import {assessCombination} from "./interactions";
import {buildClinicalForecast} from "./clinical-forecast";
import {clinicalSources,compareClinicalPeriods,clinicalDateTime} from "./clinical-workbench";
import {evaluateClinicalHypotheses} from "./clinical-hypotheses";
import {observedCheckinText} from "./checkin-narrative";

export const DIGEST_SECTIONS=["Momento e exposições","Interações","Evolução","Associações clínicas","Contexto do tratamento","Lacunas"] as const;
export type DigestSection=typeof DIGEST_SECTIONS[number];
export type DigestKind="registro"|"modelo"|"hipótese"|"limitação";
export type DigestFact={id:string;section:DigestSection;kind:DigestKind;title:string;text:string;sourceKeys:string[]};
export type ClinicalDigest={facts:DigestFact[];referenceTime:number;lookbackHours:number;coverage:{doses:number;checkins:number;vitals:number;symptoms:number;retained:number};omitted:number};
type Input={ws:Workspace;data:AppData;patient:Pick<Patient,"id"|"age"|"confirmed_diagnoses"|"psychiatric"|"neurodevelopmental"|"current_treatment"|"cognitive_baseline"|"substance_use_history">;medications:PatientMedication[];referenceTime:number;lookbackHours:number;preferences:ClinicalPreferences};
const H=3600000;
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const num=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?v:null;
const clean=(v:unknown)=>typeof v==="string"?v.trim():v==null?"":JSON.stringify(v);
const show=(n:number)=>n.toLocaleString("pt-BR",{maximumFractionDigits:2});
const keys=(ids:string[],kind:string)=>ids.map(id=>kind+":"+id);
const overlap=(active:boolean|null)=>active===true?"sobreposição estimada neste instante":active===false?"fora da sobreposição estimada neste instante":"sobreposição indeterminada";
const recent=(t:string,ref:number,hours:number)=>Number.isFinite(Date.parse(t))&&Date.parse(t)<=ref&&Date.parse(t)>=ref-hours*H;

/** Read-only. Caller supplies the workspace already scoped to the selected patient.
 * No external calls, no prescriptions, no imputed observations. Each fact keeps source keys. */
export function buildClinicalDigest({ws,data,patient,medications,referenceTime,lookbackHours,preferences}:Input):ClinicalDigest {
 const facts:DigestFact[]=[];
 let omitted=0;
 const add=(section:DigestSection,kind:DigestKind,title:string,text:string,sourceKeys:string[]=[])=>{
   if(!text.trim())return;
   if(facts.filter(f=>f.section===section).length>=18){omitted++;return;}
   facts.push({id:"F"+(facts.length+1),section,kind,title:title.slice(0,120),text:text.slice(0,1500),sourceKeys:[...new Set(sourceKeys)]});
 };
 const moment=clinicalMoment(ws,data,referenceTime,lookbackHours);
 const assessment=assessCombination(ws,data,{doseIds:moment.doses.map(d=>d.id),referenceTime,observationStartTime:referenceTime-lookbackHours*H,effectReferenceThreshold:preferences.effectReferenceThreshold});
 const vitals=ws.vitals.filter(v=>!v.demo&&recent(v.at,referenceTime,lookbackHours));
 const symptoms=ws.symptoms.filter(s=>recent(s.at,referenceTime,lookbackHours));
 const coverage={doses:moment.doses.length,checkins:moment.checkins.length,vitals:vitals.length,symptoms:symptoms.length,retained:moment.retainedEarlierIds.length};
 // Explicit alerts retain their provenance, and are not lowered by AI interpretation.
 for(const message of assessment.emergency) add("Interações","registro","Sinal de alerta identificado pelo motor",message,keys([...vitals.map(v=>v.id),...symptoms.map(s=>s.id)],"registro"));
 const participants=new Map(assessment.participants.map(p=>[p.log.id,p]));
 const forecast=buildClinicalForecast(moment.doses,referenceTime,lookbackHours);
 for(const g of forecast.groups){
   const ids=keys(g.entries.map(e=>e.id),"dose");
   const history=g.entries.map(e=>clinicalDateTime(e.at)+" · "+e.amount+" · há "+show(e.hoursSince)+" h"+(e.intervalHours==null?"":" · intervalo "+show(e.intervalHours)+" h")).join("; ");
   add("Momento e exposições","registro",g.name+" · "+g.route,history+(g.totalMg==null?"":" · total registrado na janela: "+show(g.totalMg)+" mg. Não é carga corporal.")+".",ids);
   const modeled=g.entries.flatMap(e=>{
      const p=participants.get(e.id);
      return p?[clinicalDateTime(e.at)+": PK "+(p.pkDisplay??p.phase)+"; efeito "+(p.clinicalDisplay??"sem cronologia específica")+"; "+p.modeledEffects.slice(0,4).map(m=>m.effect+" ("+m.phase+")").join(", ")]:[clinicalDateTime(e.at)+": "+e.timing];
   });
   add("Momento e exposições","modelo",g.name+" · leitura farmacológica",modeled.join("; ")+". "+g.interpretation+" "+g.effects.map(e=>e.name+": "+e.experience+(e.status==="hipotese"?" (hipótese a investigar; não prevista)":" (possibilidade geral)")).join(" ")+" "+g.limitation,ids);
 }
 for(const id of moment.retainedEarlierIds.slice(0,5)){
   const dose=moment.doses.find(d=>d.id===id);
   if(dose)add("Momento e exposições","modelo","Exposição anterior relevante: "+dose.substance_name,clinicalDateTime(dose.at)+". "+moment.reasons[id],["dose:"+id]);
 }
 for(const p of [...assessment.pairs].sort((a,b)=>Number(b.effectTemporal.activeAtReference===true)-Number(a.effectTemporal.activeAtReference===true)||Number(b.rules.length>0)-Number(a.rules.length>0))){
   const ids=keys([...p.exposuresA,...p.exposuresB],"dose");
   const rules=p.rules.slice(0,3).map(r=>[r.severityLabel,r.mechanism,r.possibleHarms,r.possibleBenefits,r.source].filter(Boolean).join(" · "));
   add("Interações","modelo",p.labelA+" + "+p.labelB,"PK: "+overlap(p.temporal.activeAtReference)+"; efeitos: "+overlap(p.effectTemporal.activeAtReference)+"; resíduos: "+overlap(p.residualTemporal.activeAtReference)+". "+(rules.join("; ")||"Sem regra específica: "+[...p.mechanisms,...p.additive].join("; "))+(p.opposing.length?" Efeitos opostos não neutralizam toxicidade.":"")+(p.conflict?" Fontes classificam de modo divergente.":""),[...ids,...keys(p.rules.map(r=>r.id),"regra")]);
 }
 for(const g of assessment.groups) add("Interações","modelo",g.label,g.statement,[...keys(g.rules.map(r=>r.id),"regra"),...keys(assessment.participants.filter(p=>g.participants.includes(p.substance.id)).map(p=>p.log.id),"dose")]);
 for(const p of assessment.repeated.filter(p=>p.count>1))add("Momento e exposições","modelo","Sequência de "+p.substanceName,p.statement,keys(p.doseIds,"dose"));
 const sources=clinicalSources(ws,referenceTime);
 for(const s of sources.filter(s=>s.kind==="checkin"&&recent(s.at,referenceTime,lookbackHours)).slice(0,6)) {
   const c=ws.checkins.find(c=>c.id===s.id);
   const scores=Object.entries(obj(c?.scores)).filter(([,v])=>typeof v==="number"&&Number.isFinite(v)).map(([k,v])=>k+": "+v+"/100");
   const sleep=obj(c?.sleep);
   const duration=num(sleep.hours),latency=num(sleep.latencyMinutes);
   add("Evolução","registro",s.label,clinicalDateTime(s.at)+" · "+s.text+(scores.length?" · "+scores.join("; "):"")+(duration!=null?" · sono: "+duration+" h":"")+(latency!=null?" · latência: "+latency+" min":""),[s.key]);
 }
 for(const s of sources.filter(s=>s.kind==="vital"&&recent(s.at,referenceTime,lookbackHours)).slice(0,4))add("Evolução","registro",s.label,clinicalDateTime(s.at)+" · "+s.text,[s.key]);
 for(const s of [...symptoms].sort((a,b)=>b.at.localeCompare(a.at)).slice(0,4))add("Evolução","registro",s.negated?"Sintoma negado":"Sintoma registrado",clinicalDateTime(s.at)+" · "+s.symptom+(s.intensity==null?"":" · intensidade relatada "+s.intensity+"/100"),["sintoma:"+s.id]);
 const comparisons=compareClinicalPeriods(ws.checkins,referenceTime,7);
 for(const c of comparisons.filter(c=>c.comparable&&c.before!=null&&c.after!=null).sort((a,b)=>Math.min(b.beforeCount,b.afterCount)-Math.min(a.beforeCount,a.afterCount)).slice(0,6)){
   add("Evolução","modelo",c.label+" · "+c.kind,"Medianas: "+show(c.before!)+" → "+show(c.after!)+" "+c.unit+" (7 dias anteriores vs 7 recentes; n="+c.beforeCount+"/"+c.afterCount+"). "+c.reason,keys(c.sourceIds,"checkin"));
 }
 const historicalDoses=ws.doses.filter(d=>!d.archived&&!d.demo&&recent(d.at,referenceTime,24*21));
 const checks=ws.checkins.filter(c=>recent(c.at,referenceTime,24*14));
 const hypotheses=evaluateClinicalHypotheses(historicalDoses.map(d=>({id:d.id,at:d.at,name:d.substance_name,dose:d.is_unknown_dose?"quantidade desconhecida":d.amount+" "+d.unit,route:d.route})),checks.map(c=>{
   const score=obj(c.scores),sleep=obj(c.sleep);
   return {id:c.id,at:c.at,origin:c.kind,text:observedCheckinText(c),anxiety:num(score.ansiedade),energy:num(score.energia),sleepHours:num(sleep.hours),sleepQuality:num(score.qualidade_sono),sleepLatencyMin:num(sleep.latencyMinutes)};
 }),preferences);
 for(const h of hypotheses.slice(0,10))add("Associações clínicas","hipótese",h.title,[h.observed,h.exposure,h.explanation,h.uncertainty].join(" · "),["checkin:"+h.observedId,...keys(h.sourceIds.filter(id=>id!==h.observedId),"dose")]);
 if(!hypotheses.length)add("Associações clínicas","limitação","Sem associação específica identificada","Os critérios locais não encontraram associação temporal documentada nesta busca. Isso não exclui efeitos ou relações clínicas.");
 const profileFields:[string,unknown][]=[["Idade",patient.age],["Diagnósticos registrados",patient.confirmed_diagnoses],["História psiquiátrica",patient.psychiatric],["Neurodesenvolvimento",patient.neurodevelopmental],["Cognição basal",patient.cognitive_baseline],["História de substâncias",patient.substance_use_history],["Tratamento informado",patient.current_treatment]];
 for(const [label,value] of profileFields)if(clean(value)&&!["[]","{}","null"].includes(clean(value)))add("Contexto do tratamento","registro",label,"Cadastro atual (não reconstrução histórica): "+clean(value),["perfil"]);
 for(const m of medications.filter(m=>m.patient_id===patient.id&&(!m.start_date||Date.parse(m.start_date)<=referenceTime)).slice(0,12))add("Contexto do tratamento","registro",m.medication_name,["Cadastro atual: "+m.status,m.prescribed_dose,m.route,m.formulation,m.indication,m.start_date?"Início cadastrado: "+m.start_date:"",m.end_date?"Fim cadastrado: "+m.end_date:""].filter(Boolean).join(" · ")+". Prescrição não comprova administração.",["tratamento:"+m.id]);
 for(const s of sources.filter(s=>s.kind==="chart").slice(0,5))add("Contexto do tratamento","registro",s.label,clinicalDateTime(s.at)+" · "+s.text,[s.key]);
 for(const j of ws.journal.filter(j=>!j.archived&&recent(j.at,referenceTime,24*14)).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,4))add("Evolução","registro","Diário: "+j.title,clinicalDateTime(j.at)+" · "+j.body,["diario:"+j.id]);
 if(!coverage.checkins)add("Lacunas","limitação","Sem check-ins no intervalo","A resposta subjetiva atual não pode ser confirmada pelas doses ou pelo modelo.");
 if(!coverage.vitals)add("Lacunas","limitação","Sem sinais vitais no intervalo","A avaliação fisiológica exige medidas, não estimativas de curvas.");
 if(moment.uncertainEarlier.length)add("Lacunas","limitação","Exposições anteriores com duração incerta",moment.uncertainEarlier.length+" administração(ões) anterior(es) sem cronologia suficiente; exclusão visual não comprova eliminação.");
 if(!coverage.doses)add("Lacunas","limitação","Sem administrações elegíveis","Não há como determinar exposição atual a partir da ausência de registros.");
 for(const l of assessment.limitations.slice(0,3))add("Lacunas","limitação","Limite do motor",l);
 return {facts,referenceTime,lookbackHours,coverage,omitted};
}

/** Only short aliases are sent externally; original identifiers stay in the local snapshot. */
export function copilotFacts(digest:ClinicalDigest) {
 return digest.facts.map(({id,section,kind,title,text})=>({id,section,kind,title,text}));
}
export type AiDigestItem={section:DigestSection;kind:DigestKind;title:string;text:string;ids:string[]};
export function groundDigestItems(items:AiDigestItem[],facts:{id:string}[]):AiDigestItem[]{
 const allowed=new Set(facts.map(f=>f.id));
 return items.filter(i=>i.ids.length>0&&i.ids.every(id=>allowed.has(id)));
}
