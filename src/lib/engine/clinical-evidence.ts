import type {Workspace} from "@/lib/db/workspace";
import type {AppData} from "@/lib/pharma/types";
import {exposureIntegration} from "./clinical-integration";
import {matchCurveProfile} from "@/lib/pharma/curve-engine";
import {canonicalExposureRoute} from "@/lib/pharma/dose-selection";
import {normalize} from "@/lib/domain";
export const CLINICAL_EVIDENCE_VERSION="pharmcore-evidence-1";
export type Observation={id:string;time:number;source:string;value:number;day:string};
const community=/psychonautwiki|erowid|tripsit|reddit/i;
export function sourceNature(source:string|undefined){
 if(!source?.trim())return "ausente";
 return community.test(source)?"relato comunitário":"referência declarada (não revalidada)";
}
/** Evidence inventory, not a prediction of concentrations or individual response. */
export function evidenceInventory(ws:Workspace,data:AppData){
 return ws.formulations.filter(f=>ws.substances.some(s=>s.id===f.substance_id&&!s.archived)).map(f=>{
  const sub=data.substances.find(s=>s.id===f.substance_id);
  const profiles=(sub?.curveProfiles??[]).filter(p=>p.formulationId===f.id&&canonicalExposureRoute(p.route)===canonicalExposureRoute(f.route));
  const p=profiles.length===1?profiles[0]:undefined;
  const rows=ws.pkParams.filter(r=>r.formulation_id===f.id&&r.substance_id===f.substance_id);
  const adme=rows.filter(r=>r.source_text?.trim()&&(r.value_numeric!=null||r.range_min!=null||r.range_max!=null||r.value_text?.trim()));
  const pd=p?ws.pdProfiles.filter(r=>r.substance_id===f.substance_id&&r.curve_profile_id===p.id):[];
  return {id:f.id,substanceId:f.substance_id,name:sub?.name??"",label:f.label||f.presentation,route:f.route,
   profileId:p?.id??null,profileCount:profiles.length,pkSource:sourceNature(p?.source),pdSource:sourceNature(p?.effectTimelineSource),
   sourcePk:p?.source??"",sourcePd:p?.effectTimelineSource??"",adme:adme.length,pdEffects:pd.length,
   missing:["bioavailability","protein_binding","vd","clearance"].filter(k=>!adme.some(r=>normalize(r.parameter)===k)),
   limitations:[p?.limitations,p?.effectTimelineLimitations].filter(Boolean).join(" · ")};
 });
}
/** Retrospective observation provenance. No future events, no causal attribution,
 * no unrecorded doses and no inference that missing history means abstinence.
 * The 24-hour window is only a record-search window, not a biological threshold. */
export function observationEvidence(ws:Workspace,data:AppData,observations:Observation[],selectedSubstance?:string){
 const owned=new Set(ws.doses.filter(d=>!d.archived&&!d.demo).map(d=>d.id));
 const subs=new Map(data.substances.map(s=>[s.id,s]));
 const logs=data.logs.filter(l=>owned.has(l.id)&&!l.demo&&Number.isFinite(Date.parse(l.at))).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
 return observations.filter(o=>Number.isFinite(o.time)&&Number.isFinite(o.value)).map(o=>{
  const prior=logs.filter(l=>Date.parse(l.at)<=o.time&&Date.parse(l.at)>=o.time-86400000);
  const selected=selectedSubstance?prior.filter(l=>l.substanceId===selectedSubstance):prior;
  return {observation:o,priorCount:prior.length,selectedCount:selected.length,records:selected.slice(0,8).map(l=>{
    const s=subs.get(l.substanceId??"");
    const e=exposureIntegration(l,s),p=s?matchCurveProfile(s,l):null;
    return {id:l.id,name:l.substanceName,at:l.at,route:l.route,formulation:l.formulation,
      elapsedMin:Math.floor((o.time-Date.parse(l.at))/60000),
      profileId:e.profileId,profileLabel:e.profileLabel,pkSource:sourceNature(p?.source),pdSource:sourceNature(p?.effectTimelineSource),
      missing:e.missing,clinicalPkReady:e.clinicalPkReady};
  }),otherRecorded:prior.filter(l=>selectedSubstance&&l.substanceId!==selectedSubstance).length};
 });
}
