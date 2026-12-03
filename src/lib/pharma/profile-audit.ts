import type {CurveRow,FormulationRow} from "@/lib/db/workspace";
import {TEMPORAL_FIELDS,temporalFieldValue,temporalDisplayPair,timeUnitsOf} from "./temporal-ranges";
import {canonicalExposureRoute} from "./dose-selection";

export type ParameterState="ausente"|"parcial"|"revisar"|"registrado"|"opcional";
export type ProfileIssue={id:string;level:"conflito"|"lacuna"|"revisar";field:string;detail:string};
const community=/psychonautwiki|erowid|tripsit|reddit|bluelight|refer[eê]ncia comunit[aá]ria/i;
const text=(v:unknown)=>typeof v==="string"?v.trim():"";
const range=(row:Partial<CurveRow>,key:string):[number,number]|null=>{
 const a=temporalFieldValue(row,key,"min"),b=temporalFieldValue(row,key,"max");
 return a!==null&&b!==null&&a>=0&&b>=a?[a,b]:null;
};

/** Structural audit of saved values, not external verification of literature,
 * a risk score, a patient prediction or an automatic correction. */
export function auditCurveProfile(row:Partial<CurveRow>,form?:Pick<FormulationRow,"id"|"route"|"substance_id">){
 const issues:ProfileIssue[]=[];
 const add=(id:string,level:ProfileIssue["level"],field:string,detail:string)=>issues.push({id,level,field,detail});
 const units=timeUnitsOf(row.timeline_units);
 const raw=row as Record<string,unknown>;
 const required=new Set(["tmax","half_life","effect_onset","come_up","peak_duration","offset_duration"]);
 const fields=TEMPORAL_FIELDS.map(f=>{
   const min=temporalFieldValue(row,f.key,"min"),max=temporalFieldValue(row,f.key,"max");
   const unit=units[f.key]??f.defaultUnit;
   const source=text(f.group==="pk"?row.source:f.group==="subjective"?row.effect_timeline_source:row.steady_state_source);
   const confidence=text(f.group==="pk"?row.confidence:f.group==="subjective"?row.effect_timeline_confidence:"");
   const invalidRaw=["min","max"].some(k=>{const v=raw[f.key+"_"+k];return v!=null&&(typeof v!=="number"||!Number.isFinite(v));});
   let state:ParameterState="registrado",reason="Limites registrados; conteúdo da fonte não verificado por esta auditoria.";
   if(invalidRaw||min!==null&&min<0||max!==null&&max<0||min!==null&&max!==null&&min>max||
     ["tmax","half_life","steady_state"].includes(f.key)&&(min===0||max===0)){
     state="revisar";reason="Limites inválidos ou inconsistentes.";add(f.key+":invalid","conflito",f.label,reason);
   }else if(min===null&&max===null){
     state=required.has(f.key)?"ausente":"opcional";reason=state==="opcional"?"Não cadastrado; não equivale a zero.":"Nenhum limite registrado; aplicabilidade depende da via e do objetivo.";
     if(state==="ausente")add(f.key+":missing","lacuna",f.label,reason);
   }else if(min===null||max===null){
     state="parcial";reason="Apenas um limite disponível; não completar o outro automaticamente.";add(f.key+":partial","lacuna",f.label,reason);
   }else if(!source){
     state="revisar";reason="Intervalo preenchido sem fonte da categoria.";add(f.key+":source","revisar",f.label,reason);
   }else if(community.test(source)){
     state="revisar";reason=f.group==="pk"?"Fonte comunitária não comprova PK plasmática.":"Referência comunitária, não valida resposta individual.";
     add(f.key+":community","revisar",f.label,reason);
   }else if(f.group!=="chronic"&&!["verificado","alta"].includes(confidence)){
     state="revisar";reason="Confiança cadastrada não verificada ou parcial.";add(f.key+":confidence","revisar",f.label,reason);
   }
   return {key:f.key,label:f.label,group:f.group,state,reason,source,confidence,unit,...temporalDisplayPair(row,f.key,unit)};
 });
 if(!row.formulation_id)add("link","lacuna","Apresentação","Perfil não vinculado explicitamente à apresentação.");
 else if(form&&(form.id!==row.formulation_id||form.substance_id!==row.substance_id||
    canonicalExposureRoute(form.route)!==canonicalExposureRoute(row.route??"")))
   add("link-conflict","conflito","Apresentação","Via, substância ou vínculo da apresentação incompatível.");
 if(!text(row.route))add("route","lacuna","Via","Via não informada.");
 const lag=range(row,"absorption_lag"),tmax=range(row,"tmax"),half=range(row,"half_life");
 if(lag&&tmax&&lag[1]>=tmax[0])add("lag-tmax","conflito","Lag / Tmax","Os intervalos se sobrepõem ou estão invertidos; revise a origem e condições.");
 if(row.model==="first_order"){
   const ka=row.ka_per_min;
   if(typeof ka!=="number"||!Number.isFinite(ka)||ka<=0||!text(row.model_source))
     add("model","lacuna","Modelo de primeira ordem","Ka positiva e fonte do modelo são necessárias.");
   else if(tmax&&half&&half[0]>0){
     const ke=Math.LN2/((half[0]+half[1])/2);
     const ratio=(ka-ke)/ke;
     const central=(lag?(lag[0]+lag[1])/2:0)+(Math.abs(ratio)<1e-8?1/ke:Math.log1p(ratio)/(ka-ke));
     if(Number.isFinite(central)&&(central<tmax[0]-1e-6||central>tmax[1]+1e-6))
       add("peak-conflict","conflito","Ka / Tmax / meia-vida","O ápice matemático central do modelo não pertence ao intervalo de Tmax cadastrado. Revise condições e parametrização; nenhum valor foi alterado.");
   }
 }
 if(row.superposition_validated&&(row.model!=="first_order"||row.dose_scaling!=="proportional_in_range"||!text(row.model_source)))
   add("superposition","conflito","Superposição","A marcação de superposição não tem todos os pré-requisitos declarados.");
 if(row.dose_scaling==="proportional_in_range"){
   const a=row.dose_range_min,b=row.dose_range_max,r=row.reference_dose;
   if(typeof a!=="number"||typeof b!=="number"||typeof r!=="number"||![a,b,r].every(Number.isFinite)||a<0||b<a||r<=0||r<a||r>b||!text(row.dose_range_unit))
     add("dose-scale","conflito","Escala PK","Faixa publicada, unidade e referência dentro da faixa devem ser coerentes.");
 }
 const phases=["effect_onset","come_up","peak_duration","offset_duration"].map(k=>range(row,k));
 const plateau=range(row,"plateau");
 const plateauPartial=temporalFieldValue(row,"plateau","min")!==null||temporalFieldValue(row,"plateau","max")!==null;
 const total=range(row,"subjective_total");
 if(total&&phases.every((p):p is [number,number]=>p!==null)&&(!plateauPartial||plateau)){
   const intervals=plateau?[...phases,plateau]:phases;
   const min=intervals.reduce((s,p)=>s+p![0],0),max=intervals.reduce((s,p)=>s+p![1],0);
   if(min>total[1]||max<total[0])add("duration-conflict","conflito","Duração subjetiva total","A faixa do total não intersecta a soma dos intervalos das fases (sem cauda residual; platô adicional somente se cadastrado). Preserve ambas as referências e revise a definição do desfecho.");
 }
 return {fields,issues,conflicts:issues.filter(x=>x.level==="conflito").length,missing:issues.filter(x=>x.level==="lacuna").length};
}
export function auditCatalogProfiles(rows:readonly CurveRow[],forms:readonly FormulationRow[]){
 const byId=new Map(forms.map(f=>[f.id,f]));
 return rows.map(row=>({row,...auditCurveProfile(row,byId.get(row.formulation_id??""))}));
}
