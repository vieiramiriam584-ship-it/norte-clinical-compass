import type {Workspace} from "@/lib/db/workspace";
import type {AppData,DoseLog,Substance} from "@/lib/pharma/types";
import {matchVisualCurveProfile,matchCurveProfile,quantitativeProfileReason} from "@/lib/pharma/curve-engine";
import {validateCurveProfile} from "@/lib/pharma/pharmacology-validation";
import {configuredEffectWindow,referenceWindows,durationDiscrepancy} from "./effect-window";
import {visualPkProxyForDose} from "./visual-pk-proxy";
import {canonicalExposureRoute} from "@/lib/pharma/dose-selection";

export function exposureIntegration(log:DoseLog,substance:Substance|undefined){
 const profile=substance?matchVisualCurveProfile(substance,log):null;
 const strict=substance?matchCurveProfile(substance,log):null;
 const proxy=substance?visualPkProxyForDose(substance,log):null;
 const phases=profile?configuredEffectWindow(profile):null;
 const reference=substance?referenceWindows(log,substance).find(w=>w.endRange):undefined;
 const durationReview=durationDiscrepancy(phases, reference);
 const missing:string[]=[];
 if(!substance)missing.push("Substância não identificada.");
 else if(!log.route)missing.push("Via não informada.");
 else if(!profile)missing.push("Não há perfil único compatível com a apresentação e a via.");
 else{
  if(!proxy){
   if(profile.tmaxMin==null||profile.tmaxMax==null)missing.push("Tmax incompleto ou não aplicável à via.");
   if(profile.halfLifeMin==null||profile.halfLifeMax==null)missing.push("Meia-vida incompleta.");
   if(!missing.length)missing.push("Proxy PK não elegível; revise o modelo e a fonte.");
  }
  if(!phases)missing.push("Cronologia de efeitos incompleta.");
 }
 return {profileId:profile?.id??null,profileLabel:profile?.label??null,proxyReady:!!proxy,phaseReady:!!phases,
  clinicalPkReady:!!strict&&!quantitativeProfileReason(strict)&&!!strict.source?.trim()&&!validateCurveProfile(strict).length,
  durationReview,missing,hidden:!!log.hiddenInTimeline};
}
export function clinicalIntegration(ws:Workspace,data:AppData){
 const active=ws.substances.filter(s=>!s.archived);
 const forms=ws.formulations.filter(f=>active.some(s=>s.id===f.substance_id));
 const presentationStatus=forms.map(f=>{
  const own=ws.curves.filter(c=>c.substance_id===f.substance_id&&c.formulation_id===f.id);
  const correct=own.filter(c=>canonicalExposureRoute(c.route)===canonicalExposureRoute(f.route));
  return {id:f.id,substanceId:f.substance_id,name:active.find(s=>s.id===f.substance_id)?.name??"",label:f.label||f.presentation,route:f.route,linked:own.length===1&&correct.length===1,
   reason:own.length===0?"Sem perfil vinculado":own.length!==1?"Múltiplos perfis vinculados":correct.length!==1?"Via do perfil incompatível":""};
 });
 const byId=new Map(data.substances.map(s=>[s.id,s]));
 const administrations=data.logs.filter(l=>!l.demo).map(l=>({id:l.id,name:l.substanceName,at:l.at,route:l.route,formulation:l.formulation,substanceId:l.substanceId,...exposureIntegration(l,byId.get(l.substanceId??""))}));
 return {activeCards:active.length,presentationStatus,administrations,linked:administrations.filter(x=>x.profileId).length,visual:administrations.filter(x=>x.proxyReady||x.phaseReady).length};
}
