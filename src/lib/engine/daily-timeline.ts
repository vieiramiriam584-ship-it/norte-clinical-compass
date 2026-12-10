import { CLONIDINE_STUDY_PROFILE, isClonidineName } from "@/lib/pharma/clonidine-reference";
import type {AppData,CurveProfile,DoseLog} from "@/lib/pharma/types";
import type {DoseRow} from "@/lib/db/workspace";
import {canonicalExposureRoute} from "@/lib/pharma/dose-selection";
import {estimateCurve,matchVisualCurveProfile,parseDoseNumber,relativeCurveAt} from "@/lib/pharma/curve-engine";
import {convertProductDose,productSpecOf} from "@/lib/pharma/product-spec";
import {modeledPeakMinutes,pkRiseEndMinutes} from "@/lib/pharma/pk-models";
import {curveUnavailableReason,sampleTimes,type PdModel} from "./curves";
import {effectHeight,effectPhase,effectWindows,lastEffectMinute,type EffectWindow} from "./effect-window";
import {schematicHeight} from "./effect-schematic";
import {visualPkProxyForDose} from "./visual-pk-proxy";
import type {TimeRange} from "./chart-navigation";
import {CLINICAL_ZONE,clinicalInput,parseClinicalInput} from "./clinical-workbench";

const MIN=60_000,H=60*MIN;
const norm=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
export type DailyDose=Pick<DoseRow,"id"|"substance_id"|"substance_name"|"formulation_id"|"formulation"|"route"|"amount"|"unit"|"at"|"is_unknown_dose"|"is_dose_estimate"|"archived"|"demo"|"hidden_in_timeline"|"product_snapshot">;
export type FixedTimelineReference={amount:number;unit:string;label:string;source:"perfil"|"registro";doseId?:string};
export type DailyPkTrace={dose:DailyDose;log:DoseLog;profile:CurveProfile;at:number;amplitude:number;kind:"modelo"|"proxy";scaled:boolean};
export type DailyEffectTrace={dose:DailyDose;at:number;window:EffectWindow|null;choices:EffectWindow[];pkIssue?:string;illustrative:boolean};
export type DailyTimelineSeries={
 key:string;substanceId:string;name:string;formulation:string;route:string;doses:DailyDose[];
 pk:DailyPkTrace[];effects:DailyEffectTrace[];reference:FixedTimelineReference|null;
 summed:boolean;exploratory:boolean;warnings:string[];referenceChoices:FixedTimelineReference[];
};
export type DailyTimelineOptions={now:number;includeIllustrations?:boolean;exploratoryPk?:boolean;references?:Record<string,string|FixedTimelineReference>;effects?:Record<string,string>};

const object=(value:unknown):Record<string,unknown>=>value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
function stableValue(value:unknown):string{
 if(Array.isArray(value))return "["+value.map(stableValue).join(",")+"]";
 if(value&&typeof value==="object")return "{"+Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+":"+stableValue(v)).join(",")+"}";
 return JSON.stringify(value)??"null";
}
const releaseFamily=(value:string)=>{
 const text=norm(value);
 if(/\boros\b|osmot/.test(text))return "oros";
 if(/\bdr\b|retard|enteric/.test(text))return "delayed";
 if(/\b(xr|er|xl|sr|cr|la)\b|prolongad|estendid|extended|modified|bifasic|pulsatil/.test(text))return "modified";
 if(/\bir\b|imediat|immediate/.test(text))return "immediate";
 return "";
};
function compatibleRecordedRelease(dose:DailyDose,profile:CurveProfile){
 const snapshot=object(dose.product_snapshot),product=object(snapshot.product_spec);
 const families=[...new Set([dose.formulation,snapshot.release_type,product.technology].filter((v):v is string=>typeof v==="string").map(releaseFamily).filter(Boolean))];
 if(families.length>1)return false;
 const recorded=families[0];
 const modeled=releaseFamily(profile.release||profile.formulation);
 return !recorded||!modeled||recorded===modeled;
}

/** Scope is molecule + recorded product + actual route, never name alone or all routes together. */
export function dailySeriesKey(dose:Pick<DailyDose,"substance_id"|"substance_name"|"formulation_id"|"formulation"|"route">&{product_snapshot?:unknown}):string{
 const snapshot=object(dose.product_snapshot);
 // A formulation FK can survive a change in strength or release. Keep its frozen
 // scientific versions separate; equal tablet counts do not prove equal exposure.
 const version=Object.keys(snapshot).length?stableValue(snapshot):"sem_snapshot";
 return [dose.substance_id||norm(dose.substance_name),dose.formulation_id||norm(dose.formulation)||"apresentacao_ausente",canonicalExposureRoute(dose.route),version].join("::");
}
function quantity(dose:DailyDose,unit:string):number|null{
 if(dose.is_unknown_dose||dose.is_dose_estimate)return null;
 const amount=parseDoseNumber(dose.amount);
 if(amount===null||!unit||!dose.unit)return null;
 if(norm(dose.unit)===norm(unit))return amount;
 const snapshot=dose.product_snapshot as {product_spec?:unknown}|null;
 return convertProductDose(productSpecOf(snapshot?.product_spec),amount,dose.unit.replace(/[µμ]/g,"u").replace(/^ug$/,"mcg"),unit.replace(/[µμ]/g,"u").replace(/^ug$/,"mcg")).value;
}
export function hasEffectCurve(window:EffectWindow|null):boolean{
 if(!window)return false;
 if(window.schematic)return window.schematic.points.length>=2&&window.schematic.points.every(([time,height],i,points)=>
   Number.isFinite(time)&&time>=0&&Number.isFinite(height)&&height>=0&&height<=1&&(i===0||time>points[i-1][0]));
 return [window.onset,window.peak,window.plateauEnd,window.end].every(x=>typeof x==="number"&&Number.isFinite(x))&&
   window.peak!>window.onset&&window.plateauEnd!>=window.peak!&&window.end!>window.plateauEnd!;
}
export function isCommunityEffectWindow(window:EffectWindow|null|undefined):boolean{
 return window?.evidence==="community"||window?.schematic?.provenance==="referencia_comunitaria";
}
/** Partial documentary timings are separate facts, never a filled interval of presumed effect. */
export function documentedEffectMarkers(window:EffectWindow):Array<{kind:"onset"|"peak"|"end"|"observed";start:number;end:number;label:string}>{
 if(window.observedAt?.length)return window.observedAt.filter(Number.isFinite).map(t=>({kind:"observed",start:t,end:t,label:"Horário avaliado no estudo; não início ou término individual"}));
 const markers:Array<{kind:"onset"|"peak"|"end"|"observed";start:number;end:number;label:string}>=[];
 const add=(kind:"onset"|"peak"|"end",interval:[number,number]|undefined,point:number|null,label:string)=>{
   const bounds=interval??(point===null?null:[point,point]);
   if(bounds&&bounds.every(Number.isFinite)&&bounds[0]>=0&&bounds[1]>=bounds[0])markers.push({kind,start:bounds[0],end:bounds[1],label});
 };
 add("onset",window.onsetRange,window.onset,"Intervalo referido de início");
 add("peak",window.peakRange,window.peak,"Instante do máximo referido; a faixa não é um platô");
 add("end",window.endRange,window.end,"Intervalo referido de término/duração");
 return markers;
}
function sourced(window:EffectWindow){return Boolean(window.source.trim())&&!/não informada|não documentad|sem validação|desenho didático/i.test(window.source);}
function chooseEffect(choices:EffectWindow[],options:DailyTimelineOptions,key:string):EffectWindow|null{
 // Complete phases explicitly entered in the personal profile remain drawable
 // even while their literature source is pending. They are a configured visual
 // model, not a claim of validated PD. Built-in example drawings stay opt-in.
 const eligible=choices.filter(w=>w.schematic?.provenance==="perfil_cadastrado"||options.includeIllustrations||(w.schematic?.provenance!=="exemplo_visual"&&sourced(w)));
 const selected=eligible.find(w=>w.label===options.effects?.[key]);
 // A sourced community chronology is a route-specific visual fallback. Explicit
 // selections and complete personal/documented phases keep their precedence.
 return selected??eligible.find(w=>w.schematic?.provenance==="perfil_cadastrado")
   ??eligible.find(w=>!w.schematic&&!isCommunityEffectWindow(w)&&hasEffectCurve(w))
   ??eligible.find(w=>isCommunityEffectWindow(w)&&hasEffectCurve(w))
   ??eligible.find(w=>hasEffectCurve(w))??eligible[0]??null;
}

/** Read-only display model. This module never supplies a value to interaction or risk engines. */
export function buildDailyTimeline(data:AppData,rows:readonly DailyDose[],pd:readonly PdModel[],options:DailyTimelineOptions):DailyTimelineSeries[]{
 const doses=rows.filter(d=>!d.archived&&!d.demo&&!d.hidden_in_timeline&&Number.isFinite(Date.parse(d.at))&&Date.parse(d.at)<=options.now)
   .sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||a.id.localeCompare(b.id));
 const groups=new Map<string,DailyDose[]>();
 for(const dose of doses){const key=dailySeriesKey(dose),group=groups.get(key)??[];group.push(dose);groups.set(key,group);}
 const logs=new Map(data.logs.map(l=>[l.id,l])),substances=new Map(data.substances.map(s=>[s.id,s]));
 return [...groups].map(([key,group])=>{
   const warnings:string[]=[],effects:DailyEffectTrace[]=[],pk:DailyPkTrace[]=[];
   const first=group[0],substanceId=first.substance_id||first.substance_name;
   let validated=true;
   for(const dose of group){
     const log=logs.get(dose.id),sub=log?substances.get(log.substanceId??""):undefined,at=Date.parse(dose.at);
     const matched=log&&sub?matchVisualCurveProfile(sub,log):null;
     const releaseCompatible=!matched||compatibleRecordedRelease(dose,matched);
     const available=log&&sub?effectWindows(log,sub,pd.filter(m=>m.doseId===dose.id)):[];
     const choices=releaseCompatible?available:available.filter(w=>!hasEffectCurve(w)&&!w.schematic);
     const window=chooseEffect(choices,options,key);
     effects.push({dose,at,window,choices,illustrative:Boolean(window?.schematic?.provenance==="exemplo_visual"||window&&!sourced(window))});
     if(!releaseCompatible)warnings.push("As fases da ficha atual não são aplicadas à versão histórica com outro tipo de liberação.");
     const reason=log?curveUnavailableReason(log,sub):"Registro sem vínculo de perfil.";
     const modeled=!reason&&sub&&log?estimateCurve(sub,log,options.now):null;
     const proxy=!modeled&&sub&&log?visualPkProxyForDose(sub,log):null;
     const profile=modeled?.profile??proxy?.profile;
     if(!profile||!log){const issue=sub && [sub.name,sub.generic].some(isClonidineName) ? "Confira a via, a apresentação e os parâmetros PK desta tomada. A referência oral convencional exige identificação compatível." : reason||"Sem parâmetros PK compatíveis para esta exposição.";effects[effects.length-1].pkIssue=issue;warnings.push(issue);continue;}
     if(!compatibleRecordedRelease(dose,profile)){const issue="O tipo de liberação registrado difere do perfil PK atual.";effects[effects.length-1].pkIssue=issue;warnings.push(issue+" A versão histórica não recebe a curva da apresentação alterada.");continue;}
     const valid=Boolean(modeled?.doseScaled&&profile.model==="first_order"&&profile.superpositionValidated&&profile.modelSource?.trim());
     validated=validated&&valid;
     pk.push({dose,log,profile,at,amplitude:1,kind:modeled?"modelo":"proxy",scaled:valid});
   }
   const profile=pk[0]?.profile;
   const profileReference=profile&&Number.isFinite(profile.referenceDose)&&profile.referenceDose!>0&&profile.doseRangeUnit
     ?{amount:profile.referenceDose!,unit:profile.doseRangeUnit,label:`${profile.referenceDose} ${profile.doseRangeUnit} · referência do perfil`,source:"perfil" as const}:null;
   // A recorded dose can be an explicit graphical denominator; it is not a therapeutic reference dose.
   const referenceChoices=group.flatMap(d=>{
     const amount=quantity(d,d.unit);return amount===null?[]:[{amount,unit:d.unit,label:`${d.amount} ${d.unit} · dose registrada em ${new Date(d.at).toLocaleString("pt-BR",{timeZone:CLINICAL_ZONE})}`,source:"registro" as const,doseId:d.id}];
   });
   const chosen=options.references?.[key];
   const fixed=chosen&&typeof chosen==="object"&&Number.isFinite(chosen.amount)&&chosen.amount>0&&chosen.unit.trim()?chosen:null;
   const explicitRecord=typeof chosen==="string"&&chosen!==""&&chosen!=="perfil";
   const reference=fixed??(chosen==="perfil"?profileReference:explicitRecord?referenceChoices.find(r=>r.doseId===chosen)??null:profileReference??referenceChoices[0]??null);
   if(chosen&&!reference)warnings.push("Referência escolhida indisponível. Selecione um denominador documentado; a escala não foi substituída silenciosamente.");
   const scaled=Boolean(reference&&pk.length&&pk.every(p=>quantity(p.dose,reference.unit)!==null));
   const sameProfile=new Set(pk.map(p=>p.profile.id)).size<=1;
   const studyOnly=pk.some(p=>p.profile.id===CLONIDINE_STUDY_PROFILE.id);
   const exploratory=Boolean(options.exploratoryPk&&!validated&&scaled&&sameProfile&&!studyOnly);
   if(studyOnly)warnings.push(CLONIDINE_STUDY_PROFILE.label+". "+CLONIDINE_STUDY_PROFILE.population+" Tomadas mostradas individualmente.");
   const doseScaling=Boolean(scaled&&sameProfile&&(validated||exploratory));
   for(const trace of pk){trace.amplitude=doseScaling?quantity(trace.dose,reference!.unit)!/reference!.amount:1;trace.scaled=doseScaling;}
   const summed=pk.length>1&&doseScaling;
   if(pk.length<group.length)warnings.push(`${group.length-pk.length} registro(s) sem curva PK; não contribuem com zero presumido.`);
   if(!scaled&&pk.length)warnings.push("Quantidade desconhecida, estimada ou unidade incompatível: sem escala de dose nem soma.");
   if(!sameProfile)warnings.push("Perfis farmacocinéticos diferentes nesta apresentação; as tomadas permanecem separadas.");
   if(pk.length>1&&!summed)warnings.push("Tomadas separadas: superposição não documentada. A hipótese linear exploratória pode ser ativada somente como visualização.");
   if(exploratory)warnings.push("Hipótese de superposição linear e proporcionalidade dose–índice. Não valida acúmulo individual, concentração ou resposta clínica.");
   if(pk.some(p=>p.kind==="proxy"))warnings.push("Proxy PK de Tmax/t½; subida interpolada sem inventar Ka, Vd ou biodisponibilidade.");
   if(effects.some(e=>e.illustrative))warnings.push("Inclui desenhos ilustrativos; não são cronologias clínicas validadas.");
   if(effects.some(e=>isCommunityEffectWindow(e.window)))warnings.push("Referência comunitária editorial: índice temporal visual, sem validação PK/PD individual nem escala de intensidade pela dose. Fases pessoais completas têm prioridade.");
   if(effects.some(e=>e.window?.end===null&&!e.window?.endRange&&!e.window?.observedAt))warnings.push("Término de efeito não documentado; não é inferido pela meia-vida plasmática.");
   return {key,substanceId,name:first.substance_name,formulation:first.formulation,route:first.route,doses:group,pk,effects,reference:doseScaling?reference:null,
     referenceChoices,summed,exploratory,warnings:[...new Set(warnings)]};
 });
}

export function dailyPkValue(trace:DailyPkTrace,t:number){return relativeCurveAt(trace.profile,(t-trace.at)/MIN,trace.amplitude);}
/** Visão diária simples: cada administração usa exclusivamente o próprio pico (100%).
 * A cauda farmacocinética longa e qualquer soma permanecem na análise avançada. */
export function dailyPkShape(trace:DailyPkTrace,t:number):number|null{
 const minutes=(t-trace.at)/MIN;
 if(minutes<0||minutes>pkRiseEndMinutes(trace.profile))return null;
 return relativeCurveAt(trace.profile,minutes,1);
}
export function dailyPkSum(series:DailyTimelineSeries,t:number):number|null{
 if(!series.pk.length||(!series.summed&&series.pk.length!==1))return null;
 return series.pk.reduce((sum,p)=>sum+dailyPkValue(p,t),0);
}
export function dailyEffectValue(trace:DailyEffectTrace,t:number):number|null{
 const w=trace.window;if(!hasEffectCurve(w)||!w)return null;
 const minute=(t-trace.at)/MIN;
 if(minute<0)return 0;
 if(w.schematic){
   const last=w.schematic.points.at(-1)!;
   if(minute>last[0])return last[1]===0?0:null;
   return schematicHeight(w.schematic.points,minute);
 }
 if(minute<w.onset||minute>w.end!)return 0;
 return effectHeight(w,minute);
}
/** Temporal continuity only: MAX is not a pharmacodynamic sum or receptor saturation. */
export function dailyEffectEnvelope(series:DailyTimelineSeries,t:number):number|null{
 const values=series.effects.map(e=>dailyEffectValue(e,t)).filter((v):v is number=>v!==null);
 return values.length?Math.max(...values):null;
}
export function dailyEffectShape(trace:DailyEffectTrace,t:number):number|null{
 const value=dailyEffectValue(trace,t),window=trace.window;
 if(value===null||!window)return null;
 const peak=window.schematic?Math.max(0,...window.schematic.points.map(point=>point[1])):1;
 return peak>0?value/peak:null;
}
/** Um evento sem cronologia continua no histórico, mas não é apresentado como ativo. */
export function dailyDoseActive(series:DailyTimelineSeries,doseId:string,time:number,layer:"effects"|"pk"):boolean{
 if(layer==="pk"){
   const trace=series.pk.find(item=>item.dose.id===doseId);
   return Boolean(trace&&(dailyPkShape(trace,time)??0)>0);
 }
 const trace=series.effects.find(item=>item.dose.id===doseId),window=trace?.window;
 if(!trace||!window)return false;
 const minutes=(time-trace.at)/MIN;
 if(hasEffectCurve(window)){
   const start=window.schematic?.points[0]?.[0]??window.onset;
   return minutes>=start&&minutes<=lastEffectMinute(window)&&(dailyEffectShape(trace,time)??0)>0;
 }
 // Faixas documentais parciais podem contextualizar o instante, sem criar amplitude.
 if(window.observedAt?.length)return false;
 const start=window.onsetRange?.[0]??window.onset,end=window.endRange?.[1]??window.end;
 return start!==null&&end!==null&&minutes>=start&&minutes<=end;
}
export function activeDailyDoseIds(series:DailyTimelineSeries,time:number):string[]{
 const layer=series.effects.some(e=>hasEffectCurve(e.window))?"effects":"pk";
 return series.doses.filter(dose=>dailyDoseActive(series,dose.id,time,layer)).map(dose=>dose.id);
}

/** All fields in a row refer to one administration at one instant. A null value
 * represents an unknown amplitude or an administration after the reading time. */
export function readDailyDoses(series:DailyTimelineSeries,time:number,layer:"effects"|"pk"){
 const pkByDose=new Map(series.pk.map(trace=>[trace.dose.id,trace]));
 return series.effects.map(effect=>{
   const {dose,at,window}=effect;
   const minutes=(time-at)/MIN;
   const pk=pkByDose.get(dose.id);
   let fraction:number|null=null, graphValue:number|null=null;
   let phase=layer==="pk"?"Fase PK indeterminada":"Fase de efeito indeterminada";
   if(minutes<0){
     phase="Tomada posterior ao horário de leitura";
   }else if(layer==="effects"&&window){
     phase=effectPhase(window,minutes);
     graphValue=dailyEffectValue(effect,time);
     const peak=window.schematic?Math.max(0,...window.schematic.points.map(point=>point[1])):1;
     if(graphValue!==null&&peak>0)fraction=graphValue/peak;
   }else if(layer==="pk"&&pk){
     const peak=modeledPeakMinutes(pk.profile);
     const lag=((pk.profile.absorptionLagMin??0)+(pk.profile.absorptionLagMax??pk.profile.absorptionLagMin??0))/2;
     if(minutes<lag)phase="Antes da absorção modelada";
     else if(Math.abs(minutes-peak)<1e-6)phase="Pico da curva PK";
     else if(minutes<peak)phase="Subida da curva PK";
     else phase=minutes>peak+(pk.profile.halfLifeMax??0)?"Cauda residual da curva PK":"Declínio da curva PK";
     fraction=relativeCurveAt(pk.profile,minutes,1);
     graphValue=dailyPkValue(pk,time);
   }
   return {dose,at,minutes,window,pk,fraction,graphValue,phase};
 }).reverse();
}
export function timelineSamples(range:TimeRange,now:number,series:readonly DailyTimelineSeries[],comparePreviousDay=false):number[]{
 const points=series.flatMap(s=>s.doses.map(d=>Date.parse(d.at)).concat(s.pk.flatMap(p=>{
   const peak=modeledPeakMinutes(p.profile),lag=p.profile.absorptionLagMin??0;
   return Array.from({length:17},(_,i)=>p.at+(lag+(peak-lag)*i/16)*MIN).concat([1,2,4].map(n=>p.at+(peak+n*(p.profile.halfLifeMax??0))*MIN));
 }),s.effects.flatMap(e=>e.window?[
   e.at+e.window.onset*MIN,...[e.window.peak,e.window.plateauEnd,e.window.end].filter((n):n is number=>n!==null).map(n=>e.at+n*MIN),
   ...(e.window.schematic?.points.map(([m])=>e.at+m*MIN)??[]),e.at+lastEffectMinute(e.window)*MIN,
 ]:[])));
 // Yesterday's short rise/peak needs its own knots shifted to today's wall clock.
 // Uniform sampling alone can miss those peaks in a 48–72 h display.
 const comparisonPoints=comparePreviousDay?points.filter(t=>t>=range.start-26*H&&t<=range.end-22*H).map(t=>shiftCivilDay(t,1)).filter((t):t is number=>t!==null):[];
 return [...new Set([...sampleTimes(range.start,range.end,Math.max(320,Math.min(900,(range.end-range.start)/90000))),range.start,range.end,now,...points,...comparisonPoints]
   .filter(t=>Number.isFinite(t)&&t>=range.start&&t<=range.end))].sort((a,b)=>a-b);
}
/** Window profile: divide by the maximum only. Never subtract the minimum or imply cross-day comparability. */
export function windowProfileValue(value:number|null,maximum:number):number|null{return value===null?null:maximum>0?value/maximum:value;}
export function dailyRange(anchor:number,hours=24):TimeRange{return {start:anchor-hours*.75*H,end:anchor+hours*.25*H};}
/** Same São Paulo wall-clock time on a different calendar day, not a hardcoded 24 h shift.
 * A nonexistent historical daylight-saving time remains unavailable. */
export function shiftCivilDay(t:number,days:number):number|null{
 if(!Number.isFinite(t)||!Number.isInteger(days))return null;
 const local=clinicalInput(t),calendar=new Date(local+":00Z");
 calendar.setUTCDate(calendar.getUTCDate()+days);
 const iso=parseClinicalInput(calendar.toISOString().slice(0,16));
 return iso===null?null:Date.parse(iso)+((t%MIN)+MIN)%MIN;
}
export function previousCivilDay(t:number):number|null{return shiftCivilDay(t,-1);}
