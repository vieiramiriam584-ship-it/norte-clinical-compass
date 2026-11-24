import type {Workspace} from "@/lib/db/workspace";
import {canonicalExposureRoute} from "@/lib/pharma/dose-selection";
import {normalize} from "@/lib/domain";
import {curveRowToProfile} from "@/lib/db/adapter";
import {validateCurveProfile} from "@/lib/pharma/pharmacology-validation";

export type IntegrityIssue={code:string;kind:"vinculo"|"parametro"|"evidencia";substanceId:string;recordId:string;label:string;detail:string};
const route=(s:string)=>canonicalExposureRoute(s||"");
const key=(s:string)=>normalize(s||"");
const group=<T,>(rows:T[],keyOf:(r:T)=>string)=>{const m=new Map<string,T[]>();for(const r of rows){const k=keyOf(r);const a=m.get(k)??[];a.push(r);m.set(k,a);}return m;};

/** Audit persisted records, not just profiles which already passed a resolver.
 * No automatic edits, no invented data and no exposure-risk score. */
export function auditPharmacology(ws:Workspace):IntegrityIssue[]{
 const issues:IntegrityIssue[]=[];
 const active=new Map(ws.substances.filter(s=>!s.archived).map(s=>[s.id,s]));
 const forms=new Map(ws.formulations.map(f=>[f.id,f]));
 const curves=new Map(ws.curves.map(p=>[p.id,p]));
 const push=(code:string,kind:IntegrityIssue["kind"],substanceId:string,recordId:string,detail:string,label="")=>{
  if(active.has(substanceId))issues.push({code,kind,substanceId,recordId,label:[active.get(substanceId)?.name,label].filter(Boolean).join(" · "),detail});
 };
 for(const f of forms.values()){
  if(!f.route?.trim()||!(f.label||f.presentation)?.trim())push("form_identity","vinculo",f.substance_id,f.id,"Apresentação sem nome ou via identificável.",f.label);
 }
 for(const p of curves.values()){
  if(!active.has(p.substance_id))continue;
  const f=p.formulation_id?forms.get(p.formulation_id):undefined;
  if(p.formulation_id&&(!f||f.substance_id!==p.substance_id))push("curve_owner","vinculo",p.substance_id,p.id,"Perfil aponta para apresentação ausente ou de outra substância.",p.label);
  else if(f&&route(f.route)!==route(p.route))push("curve_route","vinculo",p.substance_id,p.id,"Via da apresentação difere da via do perfil.",p.label);
  else if(!p.formulation_id)push("curve_unbound","vinculo",p.substance_id,p.id,"Perfil histórico sem apresentação vinculada.",p.label);
  const errors=validateCurveProfile(curveRowToProfile(p));
  for(const e of errors)push("curve_invalid","parametro",p.substance_id,p.id,e,p.label);
  if(!p.source?.trim()&&!p.effect_timeline_source?.trim())push("curve_unsourced","evidencia",p.substance_id,p.id,"Nenhuma fonte PK ou PD declarada.",p.label);
 }
 for(const rows of group(ws.curves.filter(p=>!!p.formulation_id),p=>p.substance_id+":"+p.formulation_id).values()){
  if(rows.length>1)for(const p of rows)push("curve_ambiguous","vinculo",p.substance_id,p.id,"Há outros perfis vinculados à mesma apresentação; revisão manual necessária.",p.label);
 }
 for(const r of ws.pkParams){
  const f=r.formulation_id?forms.get(r.formulation_id):undefined;
  if(r.formulation_id&&(!f||f.substance_id!==r.substance_id))push("adme_owner","vinculo",r.substance_id,r.id,"Parâmetro ADME aponta para apresentação incompatível.",r.parameter);
  if(f&&r.route?.trim()&&route(f.route)!==route(r.route))push("adme_route","vinculo",r.substance_id,r.id,"Via ADME incompatível com apresentação.",r.parameter);
  const nums=[r.range_min,r.range_max,r.value_numeric].filter((n):n is number=>n!=null);
  if(nums.some(n=>!Number.isFinite(n)||n<0||(r.unit==="%"&&n>100))||(r.range_min!=null&&r.range_max!=null&&r.range_min>r.range_max))push("adme_range","parametro",r.substance_id,r.id,"Valor ou intervalo ADME inválido.",r.parameter);
  if(nums.length&&!r.source_text?.trim()&&!r.evidence_source_id)push("adme_unsourced","evidencia",r.substance_id,r.id,"Valor numérico sem fonte identificada.",r.parameter);
 }
 for(const r of ws.pdProfiles){
  const p=r.curve_profile_id?curves.get(r.curve_profile_id):undefined;
  if(r.curve_profile_id&&(!p||p.substance_id!==r.substance_id))push("pd_owner","vinculo",r.substance_id,r.id,"Perfil de efeito aponta para perfil farmacológico incompatível.",r.effect_name);
  if(r.peak_intensity!=null&&(!Number.isFinite(r.peak_intensity)||r.peak_intensity<0||r.peak_intensity>100))push("pd_intensity","parametro",r.substance_id,r.id,"Intensidade de referência fora de 0–100.",r.effect_name);
 }
 for(const rows of group(ws.pdProfiles,r=>r.substance_id+":"+String(r.curve_profile_id??"geral")+":"+key(r.effect_name)).values()){
  if(rows.length>1)for(const r of rows)push("pd_ambiguous","vinculo",r.substance_id,r.id,"Mais de um perfil para o mesmo efeito e apresentação.",r.effect_name);
 }
 return issues.sort((a,b)=>a.label.localeCompare(b.label)||a.code.localeCompare(b.code));
}
