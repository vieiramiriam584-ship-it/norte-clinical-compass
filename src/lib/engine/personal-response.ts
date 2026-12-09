import type {Workspace,DoseRow,CheckinRow} from "@/lib/db/workspace";
import type {PatientMedication} from "@/lib/db/medication-inventory";
import {canonicalExposureRoute} from "@/lib/pharma/dose-selection";
import {readFrame,object} from "./treatment-checkin";
import {clinicalDate} from "./clinical-workbench";
import {referenceForCheckin} from "./exposure-review";

// Clinical outcomes only, with fixed anchors taken from each captured check-in.
// No estimation of subjective intoxication, drug concentrations or future peaks.
const DOMAINS=new Set(["foco","funcionamento","inicio_tarefa","sustentar_tarefa","ansiedade","anedonia","impulsividade","cognicao","qualidade_vida"]);
const DAY=86400000;
const time=(at:string)=>Date.parse(at);
const valid=(at:string,ref:number)=>Number.isFinite(time(at))&&time(at)<=ref;
const normalized=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
const number=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=100?v:null;
const eligible=(d:DoseRow,ref:number)=>!d.archived&&!d.demo&&valid(d.at,ref);
const route=(d:DoseRow)=>canonicalExposureRoute(d.route);
const snapshot=(d:DoseRow)=>object(d.product_snapshot);
const amount=(d:DoseRow)=>{const n=Number(String(d.amount).replace(",","."));return d.is_unknown_dose||d.is_dose_estimate||!Number.isFinite(n)||n<=0?null:n;};
function comparableDose(a:DoseRow,b:DoseRow){
 const av=snapshot(a),bv=snapshot(b);
 return !!a.substance_id&&a.substance_id===b.substance_id&&!!a.formulation_id&&a.formulation_id===b.formulation_id
  &&route(a)===route(b)&&!!av.version_at&&av.version_at===bv.version_at
  &&amount(a)!==null&&amount(a)===amount(b)&&normalized(a.unit)===normalized(b.unit)
  &&!!a.meal_context?.state&&a.meal_context.state===b.meal_context?.state
  &&a.meal_context?.type===b.meal_context?.type&&a.meal_context?.minutes_before===b.meal_context?.minutes_before;
}
const median=(values:number[])=>{const a=[...values].sort((x,y)=>x-y);return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:null;};
type Point={id:string;at:string;value:number;key:string;label:string;anchor:string;doseId:string;context:string};
function points(check:CheckinRow,dose:DoseRow,ref:number):Point[]{
 const clinical=object(object(check.sleep).clinical);
 if(check.kind!=="livre"||clinical.form_version!==2||!valid(check.at,ref)||time(check.at)<time(dose.at)||referenceForCheckin(check,dose.id)!=="Tomada de referência")return [];
 const frame=readFrame(check.sleep);
 if(!frame)return [];
 return frame.questions.flatMap(q=>{
  const value=number(object(check.scores)[q.key]);
  return DOMAINS.has(q.key)&&value!==null?[{id:check.id,at:check.at,value,key:q.key,label:q.label,anchor:JSON.stringify([q.key,q.label,q.question,q.direction]),doseId:dose.id,context:frame.context?.purpose??"Livre"}]:[];
 });
}
export function personalResponse(ws:Workspace,doseId:string,referenceTime:number,medications:PatientMedication[]=[],patientId=""){
 const doses=ws.doses.filter(d=>eligible(d,referenceTime)).sort((a,b)=>time(a.at)-time(b.at));
 const dose=doses.find(d=>d.id===doseId);if(!dose)return null;
 const administrationTime=time(dose.at);
 // The first subsequent administration of this substance is a boundary, not a claim of clearance.
 const same=(d:DoseRow)=>dose.substance_id?d.substance_id===dose.substance_id:normalized(d.substance_name)===normalized(dose.substance_name);
 const next=doses.find(d=>d.id!==dose.id&&same(d)&&time(d.at)>administrationTime);
 const through=Math.min(referenceTime,administrationTime+DAY,next?time(next.at):Infinity);
 const observation=ws.checkins.filter(c=>time(c.at)<through||time(c.at)===through&&!next).flatMap(c=>points(c,dose,through)).sort((a,b)=>time(a.at)-time(b.at));
 const domains=[...new Map(observation.map(p=>[p.anchor,{key:p.anchor,label:p.label}])).values()];
 const prior=doses.filter(d=>d.id!==dose.id&&same(d)&&time(d.at)<administrationTime);
 const recent28=prior.filter(d=>time(d.at)>=administrationTime-28*DAY);
 const recent7=recent28.filter(d=>time(d.at)>=administrationTime-7*DAY);
 const gap=prior.length?(administrationTime-time(prior.at(-1)!.at))/3600000:null;
 const coexposures=doses.filter(d=>d.id!==dose.id&&time(d.at)>=administrationTime-24*3600000&&time(d.at)<=through);
 const reviews=ws.tolerance.filter(t=>valid(t.recorded_at,administrationTime)&&(
    dose.substance_id?t.substance_id===dose.substance_id:!t.substance_id&&t.participant_kind==="substance"&&normalized(t.participant_value)===normalized(dose.substance_name)
 )).sort((a,b)=>time(b.recorded_at)-time(a.recorded_at));
 const uniqueReviews=[...new Map([...reviews].reverse().map(t=>[JSON.stringify([t.effect,t.type]),t])).values()].sort((a,b)=>time(b.recorded_at)-time(a.recorded_at));
 const meds=medications.filter(m=>m.patient_id===patientId&&!!dose.substance_id&&m.substance_id===dose.substance_id&&canonicalExposureRoute(m.route)===route(dose)&&m.regimen?.formulationId===dose.formulation_id);
 const regimenReviews=meds.flatMap(m=>(m.regimen?.reviews??[]).filter(t=>valid(t.at,administrationTime)).map(t=>({medication:m.medication_name,at:t.at,level:t.level}))).sort((a,b)=>time(b.at)-time(a.at));
 const form=ws.formulations.find(f=>f.id===dose.formulation_id&&f.substance_id===dose.substance_id&&canonicalExposureRoute(f.route)===route(dose));
 const recorded=snapshot(dose);
 const matchingVersion=!!recorded.version_at&&recorded.version_at===form?.updated_at;
 const source=route(dose)==="oral"&&form?.food_effect?.trim()&&form.source_text?.trim()?{text:form.food_effect,source:form.source_text,versionMatched:matchingVersion}:null;
 // Compare real scores, not inferred sensitivity. Restrict to matching documented
 // product versions, dose, route, food context and captured question; do not combine
 // observations across another administration of the same substance.
 const comparisonDoses=recent28.filter(d=>comparableDose(dose,d));
 const comparisons=domains.map(domain=>{
  const rows=comparisonDoses.flatMap(d=>{
    const start=time(d.at),following=doses.find(n=>n.id!==d.id&&same(n)&&time(n.at)>start);
    const end=Math.min(administrationTime,start+DAY,following?time(following.at):Infinity);
    const values=ws.checkins.filter(c=>time(c.at)<end).flatMap(c=>points(c,d,end)).filter(p=>p.anchor===domain.key).map(p=>p.value);
    const value=median(values);return value===null?[]:[{id:d.id,at:d.at,value,n:values.length}];
  });
  const older=rows.filter(p=>time(p.at)<administrationTime-14*DAY),recent=rows.filter(p=>time(p.at)>=administrationTime-14*DAY);
  return {domain:domain.key,older:median(older.map(p=>p.value)),recent:median(recent.map(p=>p.value)),olderN:older.length,recentN:recent.length,rows};
 });
 return {dose,through,observation,domains,history:{days7:new Set(recent7.map(d=>clinicalDate(d.at))).size,days28:new Set(recent28.map(d=>clinicalDate(d.at))).size,count7:recent7.length,gap},coexposures,uniqueReviews,regimenReview:regimenReviews[0]??null,foodSource:source,comparisons,next:next&&time(next.at)<=referenceTime?next:null};
}
