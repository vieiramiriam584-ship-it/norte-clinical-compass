/**
 * Canonical storage in MINUTES; every field has its own persisted display unit.
 * Evidence categories are distinct: PK kinetics, subjective experience and chronic steady state.
 */
import type {CurveRow} from "@/lib/db/workspace";

export const TIME_UNITS = [
 {value:"s",label:"segundos",factor:1/60},
 {value:"min",label:"minutos",factor:1},
 {value:"h",label:"horas",factor:60},
 {value:"d",label:"dias",factor:1440},
] as const;
export type TimeUnit=typeof TIME_UNITS[number]["value"];
export type TemporalCategory="pk"|"subjective"|"chronic";
export interface TemporalField{
 key:string;label:string;group:TemporalCategory;optional:boolean;meaning:string;defaultUnit:TimeUnit;
}
export const TEMPORAL_FIELDS:TemporalField[]=[
 {key:"absorption_lag",label:"Lag de absorção",group:"pk",optional:true,defaultUnit:"min",meaning:"Tempo anterior à absorção plasmática quando medido; não é onset subjetivo."},
 {key:"tmax",label:"Tmax plasmático",group:"pk",optional:false,defaultUnit:"h",meaning:"Tempo desde a administração até o Cmax em estudo de PK."},
 {key:"half_life",label:"Meia-vida terminal (t½)",group:"pk",optional:false,defaultUnit:"h",meaning:"Eliminação terminal. Não representa duração dos efeitos."},
 {key:"steady_state",label:"Tempo para estado de equilíbrio",group:"chronic",optional:true,defaultUnit:"d",meaning:"Tempo sob regimen repetido; não entra na curva de dose única."},
 {key:"effect_onset",label:"Onset / primeiros efeitos",group:"subjective",optional:true,defaultUnit:"min",meaning:"Tempo até primeiros sinais subjetivos ou efeitos clínicos. Não é Tmax."},
 {key:"come_up",label:"Come-up (subida)",group:"subjective",optional:true,defaultUnit:"min",meaning:"Duração da subida após o onset, não tempo absoluto desde a administração."},
 {key:"peak_duration",label:"Peak (fase de pico)",group:"subjective",optional:true,defaultUnit:"min",meaning:"Duração do pico percebido, diferente do instante de Cmax plasmático."},
 {key:"plateau",label:"Platô adicional",group:"subjective",optional:true,defaultUnit:"min",meaning:"Somente quando a fonte descreve platô separado do pico; deixe vazio se não houver."},
 {key:"offset_duration",label:"Offset / declínio",group:"subjective",optional:true,defaultUnit:"min",meaning:"Duração do declínio subjetivo após o pico ou platô."},
 {key:"after_effects",label:"Cauda de efeitos residuais",group:"subjective",optional:true,defaultUnit:"h",meaning:"Efeitos após o fim da experiência principal; não equivale a 4–5 meias-vidas."},
 {key:"subjective_total",label:"Duração subjetiva total",group:"subjective",optional:true,defaultUnit:"h",meaning:"Duração total descrita na fonte, normalmente excluindo after-effects."},
 {key:"effect_duration",label:"Duração terapêutica observada",group:"subjective",optional:true,defaultUnit:"h",meaning:"Outra medida da duração clínica específica, sem equivaler à meia-vida."},
];

export function isTimeUnit(x:unknown):x is TimeUnit{
 return x==="s"||x==="min"||x==="h"||x==="d";
}
export function timeUnitsOf(json:unknown):Record<string,TimeUnit>{
 if(!json||typeof json!=="object"||Array.isArray(json))return {};
 const result:Record<string,TimeUnit>={};
 for(const [k,v] of Object.entries(json))if(isTimeUnit(v))result[k]=v;
 return result;
}
export function factorFor(unit:TimeUnit):number{
 return TIME_UNITS.find(x=>x.value===unit)!.factor;
}
export function convertToMinutes(value:number,unit:TimeUnit):number{return value*factorFor(unit);}
export function convertFromMinutes(value:number|null|undefined,unit:TimeUnit):number|null{
 return value==null?null:Number((value/factorFor(unit)).toPrecision(10));
}
/** Presence is inferred from documented numeric values, never from a guessed clinical effect. */
export function hasDocumentedTemporalInterval(row:Partial<CurveRow>,key:string):boolean{
 return temporalFieldValue(row,key,"min")!==null || temporalFieldValue(row,key,"max")!==null;
}
export function temporalDisplayPair(row:Partial<CurveRow>,key:string,unit:TimeUnit):{min:number|null;max:number|null}{
 return {min:convertFromMinutes(temporalFieldValue(row,key,"min"),unit),max:convertFromMinutes(temporalFieldValue(row,key,"max"),unit)};
}
export function isOptionalTemporalFieldActive(row:Partial<CurveRow>, field:TemporalField, explicitlyEnabled?:boolean):boolean{
 return !field.optional || Boolean(explicitlyEnabled ?? hasDocumentedTemporalInterval(row,field.key));
}

export function temporalFieldValue(row:Partial<CurveRow>,key:string,bound:"min"|"max"):number|null{
 const obj=row as unknown as Record<string,unknown>;
 const v=obj[key+"_"+bound];
 return typeof v==="number"&&Number.isFinite(v)?v:null;
}
/** Does not demand all phases—drafts without PK remain saved and have no quantitative curve. */
export function validateTemporalRanges(row:Partial<CurveRow>):string[]{
 const errors:string[]=[];
 const raw=row as Record<string,unknown>;
 for(const field of TEMPORAL_FIELDS){
  if(["min","max"].some(bound=>{const value=raw[field.key+"_"+bound];return value!=null&&(typeof value!=="number"||!Number.isFinite(value));}))errors.push(field.label+": valor numérico inválido.");
  const lo=temporalFieldValue(row,field.key,"min"),hi=temporalFieldValue(row,field.key,"max");
  if(lo!==null&&lo<0||hi!==null&&hi<0)errors.push(field.label+": tempo não pode ser negativo.");
  if(lo!==null&&hi!==null&&lo>hi)errors.push(field.label+": mínimo maior que máximo.");
  if((field.key==="tmax"||field.key==="half_life"||field.key==="steady_state")&&(lo===0||hi===0))
   errors.push(field.label+": tempo deve ser maior que zero.");
 }
 return errors;
}
export function describeTemporalCompleteness(row:Partial<CurveRow>){
 const complete=(key:string,positive=false)=>{
  const lo=temporalFieldValue(row,key,"min"),hi=temporalFieldValue(row,key,"max");
  return lo!==null&&hi!==null&&lo>=0&&hi>=lo&&(!positive||lo>0);
 };
 const hasPk=complete("tmax",true)&&complete("half_life",true)&&Boolean(row.source?.trim());
 const hasPd=["effect_onset","come_up","peak_duration","offset_duration"].every(k=>complete(k))
  &&Boolean(row.effect_timeline_source?.trim());
 return {pkReady:hasPk,pdReady:hasPd,missingPk:!hasPk?"Tmax, t½ e fonte PK requeridos para modelo de concentração relativa.":"",missingPd:!hasPd?"Onset, come-up, peak, offset e fonte cronológica requeridos para estimativa das fases subjetivas.":""};
}
