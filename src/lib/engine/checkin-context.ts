import type {Workspace} from "@/lib/db/workspace";
import type {PatientMedication} from "@/lib/db/medication-inventory";
import type {AppData} from "@/lib/pharma/types";
import {exposureIntegration} from "./clinical-integration";
import {CLINICAL_EVIDENCE_VERSION,sourceNature} from "./clinical-evidence";
import {matchCurveProfile} from "@/lib/pharma/curve-engine";
import {assessCombination} from "./interactions";
import {exposureVisibility} from "./exposure-visibility";
import {validTargets,type CheckinFrame,type Question} from "./treatment-checkin";

export function checkinContext(ws:Workspace,data:AppData,at:string,meds:PatientMedication[],questions:Question[],attributions:Record<string,string>,readings:CheckinFrame["readings"],linked:string[]):CheckinFrame{
 const reference=Date.parse(at), day=86400000;
 const logs=new Map(data.logs.map(l=>[l.id,l])),subs=new Map(data.substances.map(s=>[s.id,s]));
 const doses=ws.doses.filter(d=>{
   const elapsed=reference-Date.parse(d.at);
   if(d.archived||d.demo||!(elapsed>=0))return false;
   if(elapsed<=day||linked.includes(d.id))return true;
   const log=logs.get(d.id);return !!log&&["current","residual"].includes(exposureVisibility(log,subs.get(log.substanceId??""),reference).state);
 });
 const result=assessCombination(ws,data,{doseIds:doses.map(d=>d.id),referenceTime:reference});
 const participants=new Map(result.participants.map(p=>[p.log.id,p]));
 return {version:1,questions,meds:meds.map(m=>({id:m.id,name:m.medication_name,substanceId:m.substance_id,pharmacology:ws.pdTargets.filter(t=>t.substance_id===m.substance_id&&(t.source_text||t.evidence_source_id)).map(t=>[t.target,t.action,t.functional_notes,t.source_text||t.evidence_source_id].filter(Boolean).join(" · ")),regimen:[m.prescribed_dose,m.formulation,m.route,m.frequency].filter(Boolean).join(" · "),diagnoses:m.regimen?.diagnoses??[],targets:validTargets(m.regimen?.targets).map(t=>t.key)})),
 exposures:doses.map(d=>{const p=participants.get(d.id);
   const log=logs.get(d.id),sub=log?subs.get(log.substanceId??""):undefined;
   const integration=log?exposureIntegration(log,sub):null;
   const profile=log&&sub?matchCurveProfile(sub,log):null;
   const comparable=meds.filter(m=>!!d.substance_id&&m.substance_id===d.substance_id&&(!m.route||!d.route||m.route.toLowerCase()===d.route.toLowerCase())&&(!m.formulation||!d.formulation||m.formulation.toLowerCase()===d.formulation.toLowerCase()));
   return {id:d.id,medicationIds:comparable.length===1?[comparable[0].id]:[],meal:[d.meal_context.state,d.meal_context.type,d.meal_context.caffeine,d.meal_context.caffeine_mg&&d.meal_context.caffeine_mg+" mg de cafeína"].filter(Boolean).join(" · "),at:d.at,name:d.substance_name,substanceId:d.substance_id,dose:[d.is_unknown_dose?"Dose desconhecida":d.amount,d.is_unknown_dose?"":d.unit,d.formulation,d.route].filter(Boolean).join(" "),pk:[p?.productExposure,integration?.clinicalPkReady?p?.pkDisplay:"PK individual indeterminada",profile?"Fonte PK: "+sourceNature(profile.source):""].filter(Boolean).join(" · "),pd:[profile?"Fonte PD: "+sourceNature(profile.effectTimelineSource):"Perfil não resolvido",integration?.missing.join(" ")].filter(Boolean).join(" · ")+" · efeitos individuais requerem observação",pharmacologyEvidence:integration?{version:CLINICAL_EVIDENCE_VERSION,profileId:integration.profileId,pkSource:profile?.source??"",pdSource:profile?.effectTimelineSource??"",limitations:integration.missing}:undefined};}),
 interactions:[...result.pairs.filter(p=>p.rules.length).map(p=>[p.labelA+" + "+p.labelB,p.temporal.status,...p.rules.map(r=>[r.mechanism,r.timeRelation,r.source].filter(Boolean).join(" · "))].join(" · ")),...result.groups.map(g=>g.statement)],
 limitations:["Proveniência farmacológica capturada no momento do check-in. Um traçado ilustrativo não é evidência de resposta ou segurança.","Contexto inclui tomadas registradas nas 24 h anteriores, vínculos explícitos e exposições anteriores com persistência modelada. Um registro ausente deixa a exposição incerta.","A lista de tratamentos reflete o cadastro disponível ao preencher. Alterações anteriores ao primeiro registro comparável podem ser desconhecidas."],
 attributions:Object.fromEntries(Object.entries(attributions).filter(([id,n])=>meds.some(m=>m.id===id)&&n.trim())),readings};
}
