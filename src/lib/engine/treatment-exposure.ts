import {canonicalExposureRoute} from "@/lib/pharma/dose-selection";
import {convertProductDose,productSpecOf} from "@/lib/pharma/product-spec";
import type {Regimen} from "@/lib/patients/regimen";

export type TreatmentMedication={id:string;patient_id?:string;substance_id:string|null;medication_name:string;formulation:string;route:string;start_date:string|null;end_date:string|null;status?:string;regimen?:Partial<Regimen>};
export type TreatmentDose={id?:string;substance_id?:string|null;substance_name?:string;formulation_id?:string|null;formulation?:string;route?:string;at?:string;amount?:string;unit?:string;archived?:boolean;demo?:boolean;is_unknown_dose?:boolean;is_dose_estimate?:boolean;effective_dose?:unknown;meal_context?:unknown;product_snapshot?:unknown};
export type TreatmentFormulation={id:string;substance_id:string;label:string;route:string;product_spec?:unknown};
export type TreatmentExposureContext={patientId:string;formulations?:readonly TreatmentFormulation[];now?:Date;timeZone?:string;days?:number};
export type TreatmentFinding={code:string;label:string;detail:string;doseIds:string[];medicationId:string|null;kind:"difference"|"uncertainty"};
export type TreatmentSelection={version:1;patientId:string;mode:"auto"|"manual"|"unlinked";medicationId:string|null;note:string};
export type TreatmentAmount={actual:number|null;expected:number|null;unit:string;status:"equal"|"above"|"below"|"unknown";reason:string};
export type TreatmentExposureMatch={doseId:string;status:"matched"|"ambiguous"|"unmatched"|"excluded";medicationId:string|null;source:"automatic"|"manual"|"none";candidateIds:string[];reasons:string[];findings:TreatmentFinding[];amount:TreatmentAmount|null};
export type TreatmentDay={day:string;expected:number|null;recorded:number;comparable:number;extra:number;complete:boolean|null;status:"complete"|"in_progress"|"review"|"unobserved"|"not_scheduled";doseIds:string[];findings:TreatmentFinding[];amountTotal:number;unknownAmounts:number;expectedAmountTotal:number|null;unit:string};
export type TreatmentExposureAnalysis={matches:TreatmentExposureMatch[];days:TreatmentDay[];streak:{daysInRow:number;todayComplete:boolean;recordedDaysInRow:number};findings:TreatmentFinding[];limitations:string[]};

const record=(value:unknown):Record<string,unknown>=>value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
const norm=(value:string|undefined|null)=>(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const positive=(value:unknown):number|null=>{if(typeof value!=="string"&&typeof value!=="number")return null;if(!String(value).trim())return null;const n=Number(String(value).replace(",","."));return Number.isFinite(n)&&n>0?n:null;};
const rounded=(value:number)=>Math.round(value*1000)/1000;
const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
const route=(value:string|undefined)=>canonicalExposureRoute(value??"");
function dateParts(at:number,context:TreatmentExposureContext){
 const formatter=new Intl.DateTimeFormat("en-CA",{...(context.timeZone?{timeZone:context.timeZone}:{}),year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
 return Object.fromEntries(formatter.formatToParts(new Date(at)).map(p=>[p.type,p.value]));
}
export function treatmentDayKey(at:string|number|Date,context:TreatmentExposureContext):string{
 const stamp=at instanceof Date?+at:typeof at==="number"?at:Date.parse(at);
 if(!Number.isFinite(stamp))return "";
 const p=dateParts(stamp,context);return `${p.year}-${p.month}-${p.day}`;
}
function priorDay(day:string,offset=1){const at=new Date(day+"T12:00:00Z");at.setUTCDate(at.getUTCDate()-offset);return at.toISOString().slice(0,10);}
function period(m:TreatmentMedication,day:string){
 const start=typeof m.start_date==="string"&&dayPattern.test(m.start_date)?m.start_date:null;
 const end=typeof m.end_date==="string"&&dayPattern.test(m.end_date)?m.end_date:null;
 const status=m.status??"ativo";
 const within=Boolean(day)&&(!start||day>=start)&&(!end||day<=end);
 return {start,end,within,eligible:within&&(status==="ativo"||(status==="encerrado"&&Boolean(end)))};
}
function finding(code:string,label:string,detail:string,doseIds:string[],medicationId:string|null,kind:TreatmentFinding["kind"]="difference"):TreatmentFinding{
 return {code,label,detail,doseIds,medicationId,kind};
}
function scoped(medications:readonly TreatmentMedication[],context:TreatmentExposureContext){
 return context.patientId?medications.filter(m=>m.patient_id===context.patientId):[];
}
export function readTreatmentSelection(value:unknown):TreatmentSelection|null{
 const selected=record(record(value).treatment);
 if(selected.version!==1||typeof selected.patientId!=="string"||!["auto","manual","unlinked"].includes(String(selected.mode)))return null;
 if(selected.medicationId!==null&&selected.medicationId!==undefined&&typeof selected.medicationId!=="string")return null;
 return {version:1,patientId:selected.patientId,mode:selected.mode as TreatmentSelection["mode"],medicationId:typeof selected.medicationId==="string"?selected.medicationId:null,note:typeof selected.note==="string"?selected.note:""};
}
export function withTreatmentSelection(value:unknown,selection:TreatmentSelection):Record<string,unknown>&{treatment:TreatmentSelection}{return {...record(value),treatment:{...selection}};}
function identity(dose:TreatmentDose,m:TreatmentMedication){
 if(dose.substance_id&&m.substance_id)return dose.substance_id===m.substance_id;
 return Boolean(norm(dose.substance_name))&&norm(dose.substance_name)===norm(m.medication_name);
}
function formulationAgreement(dose:TreatmentDose,m:TreatmentMedication,context:TreatmentExposureContext):"equal"|"different"|"unknown"{
 const forms=context.formulations??[];
 const expectedId=m.regimen?.formulationId;
 if(expectedId&&dose.formulation_id)return expectedId===dose.formulation_id?"equal":"different";
 const actual=forms.find(f=>f.id===dose.formulation_id&&f.substance_id===dose.substance_id);
 const named=forms.filter(f=>f.substance_id===m.substance_id&&norm(f.label)===norm(m.formulation)&&route(f.route)===route(m.route));
 if(actual&&named.length===1)return actual.id===named[0].id?"equal":"different";
 const expected=forms.find(f=>f.id===expectedId&&f.substance_id===m.substance_id);
 const a=norm(actual?.label||dose.formulation),b=norm(expected?.label||m.formulation);
 return a&&b?a===b?"equal":"different":"unknown";
}
const massFactors:Record<string,number>={mg:1,g:1000,mcg:.001};
export function canonicalTreatmentUnit(value:string|undefined){
 const raw=(value??"").trim().replace(/[µμ]/g,"u"),u=norm(raw);
 if(["ug","mcg","micrograma","microgramas"].includes(u))return "mcg";
 if(["mg","miligrama","miligramas"].includes(u))return "mg";
 if(["g","grama","gramas"].includes(u))return "g";
 if(["ml","mililitro","mililitros"].includes(u))return "mL";
 if(["l","litro","litros"].includes(u))return "L";
 if(/^(?:unidades?|comprimidos?|capsulas?)(?: s)?$/.test(u))return "unidades";
 return raw;
}
export function treatmentDoseAmount(dose:TreatmentDose,m:TreatmentMedication,context:TreatmentExposureContext):TreatmentAmount{
 const expected=m.regimen?.variableDose?null:positive(m.regimen?.amount),unit=canonicalTreatmentUnit(m.regimen?.unit);
 const unknown=(reason:string):TreatmentAmount=>({actual:null,expected,unit,status:"unknown",reason});
 if(!unit)return unknown("Unidade do esquema não documentada; não há dimensão comum para somar ou comparar quantidades.");
 if(dose.is_unknown_dose||dose.is_dose_estimate)return unknown(dose.is_unknown_dose?"Quantidade não informada.":"Quantidade estimada; comparação exata não confirmada.");
 const raw=positive(dose.amount),from=canonicalTreatmentUnit(dose.unit);
 if(raw===null||!from)return unknown("Quantidade ou unidade registrada incompleta.");
 let actual:number|null=null,reason="";
 if(from===unit){actual=raw;reason="Mesma unidade registrada.";}
 else if(massFactors[from]&&massFactors[unit]){actual=raw*massFactors[from]/massFactors[unit];reason="Conversão exata de unidades de massa.";}
 else if((from==="L"&&unit==="mL")||(from==="mL"&&unit==="L")){actual=raw*(from==="L"?1000:.001);reason="Conversão exata de unidades de volume.";}
 else {
   const snapshot=record(dose.product_snapshot).product_spec;
   const current=(context.formulations??[]).find(f=>f.id===dose.formulation_id&&f.substance_id===dose.substance_id)?.product_spec;
   const converted=convertProductDose(productSpecOf(snapshot??current),raw,from,unit);
   if(converted.value!==null){actual=converted.value;reason=converted.reason;}
   else if(from==="unidades"&&positive(m.regimen?.strength)!==null&&formulationAgreement(dose,m,context)==="equal"){
     actual=raw*positive(m.regimen?.strength)!;reason="Força por unidade registrada no esquema da mesma apresentação.";
   } else return unknown("Unidades não comparáveis sem uma força documentada da apresentação.");
 }
 if(expected===null)return {actual,expected,unit,status:"unknown",reason:m.regimen?.variableDose?"O esquema informa doses variáveis; a quantidade de referência não foi tratada como meta de todas as tomadas.":"Dose prescrita não documentada para comparação."};
 const same=Math.abs(actual-expected)<=Math.max(expected,1)*1e-9;
 return {actual,expected,unit,status:same?"equal":actual>expected?"above":"below",reason};
}

/** Recognition does not depend on is_background_med and never rewrites a dose. */
export function matchTreatmentExposure(dose:TreatmentDose,medications:readonly TreatmentMedication[],context:TreatmentExposureContext):TreatmentExposureMatch{
 const doseId=dose.id??"",at=Date.parse(dose.at??""),now=+(context.now??new Date());
 const empty:TreatmentExposureMatch={doseId,status:"unmatched",medicationId:null,source:"none",candidateIds:[],reasons:[],findings:[],amount:null};
 if(dose.archived||dose.demo||!Number.isFinite(at)||at>now)return {...empty,status:"excluded",reasons:[dose.archived||dose.demo?"Registro arquivado ou demonstrativo.":!Number.isFinite(at)?"Horário não estimável.":"Registro futuro: não entra na contagem de tomadas realizadas."]};
 const selection=readTreatmentSelection(dose.meal_context)??readTreatmentSelection(dose.effective_dose);
 if(selection&&selection.patientId!==context.patientId)return {...empty,status:"excluded",reasons:["O contexto de tratamento pertence a outro prontuário; revise o vínculo."]};
 if(selection?.mode==="unlinked")return {...empty,source:"manual",reasons:["Registro explicitamente mantido fora de um tratamento cadastrado."]};
 const all=scoped(medications,context),day=treatmentDayKey(at,context);
 const identified=all.filter(m=>Boolean(dose.substance_id)&&Boolean(m.substance_id)&&dose.substance_id===m.substance_id);
 const identityMatches=identified.length?identified:all.filter(m=>identity(dose,m));
 const candidates=identityMatches.filter(m=>period(m,day).eligible);
 const compatible=candidates.filter(m=>(!dose.route||!m.route||route(dose.route)===route(m.route))&&formulationAgreement(dose,m,context)!=="different");
 let chosen:TreatmentMedication|undefined;
 if(selection?.mode==="manual"){
   chosen=all.find(m=>m.id===selection.medicationId);
   if(!chosen)return {...empty,source:"manual",candidateIds:identityMatches.map(m=>m.id),reasons:["O tratamento escolhido não está disponível neste prontuário."]};
 }else if(compatible.length===1)chosen=compatible[0];
 else if(candidates.length===1)chosen=candidates[0];
 else if(candidates.length>1)return {...empty,status:"ambiguous",candidateIds:candidates.map(m=>m.id),reasons:["Mais de um tratamento corresponde à substância; apresentação e via não resolvem o vínculo."],findings:[finding("ambiguous_match","Tratamento a confirmar","Selecione o esquema correspondente; a exposição ainda não é contada para nenhum deles.",[doseId],null,"uncertainty")]};
 if(!chosen)return {...empty,candidateIds:identityMatches.map(m=>m.id),reasons:[identityMatches.length?"Há tratamento da substância, mas o período ou o status vigente não permite associação automática.":"Sem tratamento inequívoco para esta substância."]};
 const findings:TreatmentFinding[]=[],p=period(chosen,day),form=formulationAgreement(dose,chosen,context);
 const add=(code:string,label:string,detail:string,kind:TreatmentFinding["kind"]="difference")=>findings.push(finding(code,label,detail,[doseId],chosen!.id,kind));
 if(!identity(dose,chosen))add("substance_difference","Substância divergente","O vínculo foi escolhido manualmente, mas a substância registrada não corresponde ao cadastro.");
 if(!p.eligible)add("period_difference","Período ou status a revisar","A exposição está fora do período documentado ou o status não confirma tratamento vigente.");
 if(!p.start)add("period_unknown","Início não documentado","O vínculo pode ser reconhecido, mas não há início documentado para confirmar uma sequência histórica de doses previstas.","uncertainty");
 if(!dose.route||!chosen.route)add("route_unknown","Via não comparável","Informe as vias da exposição e da prescrição para comparar.","uncertainty");
 else if(route(dose.route)!==route(chosen.route))add("route_difference","Via diferente da prescrita",`Registrada: ${dose.route}; no tratamento: ${chosen.route}. A identidade da substância foi preservada.`);
 if(form==="different")add("formulation_difference","Apresentação diferente",`Registrada: ${dose.formulation||dose.formulation_id||"não descrita"}; no tratamento: ${chosen.formulation||"não descrita"}.`);
 if(form==="unknown")add("formulation_unknown","Apresentação não comparável","A apresentação de uma das fichas está incompleta; não se presume equivalência.","uncertainty");
 const amount=treatmentDoseAmount(dose,chosen,context);
 if(amount.status==="unknown")add("amount_unknown","Quantidade não comparável",amount.reason,"uncertainty");
 if(amount.status==="above"||amount.status==="below")add("amount_"+amount.status,amount.status==="above"?"Quantidade acima da prescrita":"Quantidade abaixo da prescrita",`Registrada: ${rounded(amount.actual!)} ${amount.unit}; prevista por tomada: ${amount.expected} ${amount.unit}. ${amount.reason}`);
 return {...empty,status:"matched",source:selection?.mode==="manual"?"manual":"automatic",medicationId:chosen.id,candidateIds:identityMatches.map(m=>m.id),reasons:[selection?.mode==="manual"?"Vínculo revisado manualmente.":dose.substance_id&&chosen.substance_id?"Substância identificada e tratamento único compatível.":"Nome exato e único, com contexto compatível; vínculo sem identificador compartilhado."],findings,amount};
}

export function analyzeTreatmentExposure(medication:TreatmentMedication,doses:readonly TreatmentDose[],medications:readonly TreatmentMedication[],context:TreatmentExposureContext):TreatmentExposureAnalysis{
 if(!context.patientId||medication.patient_id!==context.patientId)return {matches:[],days:[],streak:{daysInRow:0,todayComplete:false,recordedDaysInRow:0},findings:[],limitations:["Tratamento fora do prontuário selecionado; análise não realizada."]};
 const now=context.now??new Date(),today=treatmentDayKey(now,context),r=medication.regimen??{};
 const rawFrequency=positive(r.dailyFrequency),fixed=r.scheduleType!=="as_needed";
 const frequency=fixed&&rawFrequency!==null&&Number.isInteger(rawFrequency)?rawFrequency:null;
 const expectedAmount=r.variableDose?null:positive(r.amount),unit=canonicalTreatmentUnit(r.unit),minInterval=positive(r.minIntervalHours);
 const results=doses.map(dose=>({dose,match:matchTreatmentExposure(dose,medications,context)}));
 const associated=results.filter(entry=>entry.match.status==="matched"&&entry.match.medicationId===medication.id).sort((a,b)=>Date.parse(a.dose.at!)-Date.parse(b.dose.at!));
 const findings=associated.flatMap(entry=>entry.match.findings);
 const grouped=new Map<string,typeof associated>();
 for(const entry of associated){const day=treatmentDayKey(entry.dose.at!,context);const list=grouped.get(day)??[];list.push(entry);grouped.set(day,list);}
 const extraByDay=new Map<string,TreatmentFinding[]>();
 const addDay=(day:string,item:TreatmentFinding)=>{const list=extraByDay.get(day)??[];list.push(item);extraByDay.set(day,list);findings.push(item);};
 if(minInterval!==null)for(let index=1;index<associated.length;index++){
   const prev=associated[index-1],current=associated[index],gap=(Date.parse(current.dose.at!)-Date.parse(prev.dose.at!))/3600000;
   if(gap<minInterval)addDay(treatmentDayKey(current.dose.at!,context),finding("interval_short","Intervalo abaixo do documentado",`${rounded(gap)} h entre registros; mínimo informado no esquema: ${minInterval} h. Revise os horários e o contexto.`,[prev.match.doseId,current.match.doseId],medication.id));
 }
 const listed=Array.isArray(r.scheduledTimes)?r.scheduledTimes.filter(t=>typeof t==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t)):[];
 const schedule=listed.length?listed:frequency===1&&typeof r.time==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)?[r.time]:[];
 const scheduleMinutes=[...new Set(schedule)].map(t=>Number(t.slice(0,2))*60+Number(t.slice(3)));
 const dayCache=new Map<string,TreatmentDay>();
 const buildDay=(day:string):TreatmentDay=>{
   const entries=grouped.get(day)??[],dayFindings=entries.flatMap(e=>e.match.findings).concat(extraByDay.get(day)??[]);
   const doseIds=entries.map(e=>e.match.doseId),times=new Set<number>(),duplicateIds:string[]=[];
   let comparable=0,amountTotal=0,unknownAmounts=0;
   for(const entry of entries){
     const stamp=Date.parse(entry.dose.at!),duplicate=times.has(stamp);times.add(stamp);
     if(duplicate)duplicateIds.push(entry.match.doseId);
     const valid=entry.match.amount?.status==="equal"&&!entry.match.findings.some(f=>["substance_difference","period_difference","route_unknown","route_difference","formulation_unknown","formulation_difference"].includes(f.code));
     if(valid&&!duplicate)comparable++;
     if(entry.match.amount?.actual!==null&&entry.match.amount?.actual!==undefined)amountTotal+=entry.match.amount.actual;else unknownAmounts++;
   }
   const add=(code:string,label:string,detail:string,kind:TreatmentFinding["kind"]="difference")=>{const item=finding(code,label,detail,doseIds,medication.id,kind);dayFindings.push(item);findings.push(item);};
   if(duplicateIds.length)add("same_timestamp","Horários repetidos","Há registros no mesmo instante. Revise se são tomadas simultâneas ou duplicação; não foram usados como tomadas independentes na sequência.","uncertainty");
   if(frequency!==null&&entries.length>frequency)add("frequency_above","Mais registros que o previsto",`${entries.length} administrações registradas para ${frequency} tomada(s) diária(s) confirmada(s). Isso pede revisão, sem diagnosticar uso problemático.`);
   if(frequency!==null&&day<today&&entries.length<frequency&&period(medication,day).eligible&&period(medication,day).start)add("coverage_incomplete","Cobertura documental incompleta",`${entries.length} de ${frequency} tomada(s) previstas possuem registro. Ausência de registro não comprova omissão de dose.`,"uncertainty");
   if(scheduleMinutes.length&&frequency!==null&&scheduleMinutes.length===frequency){
     const remaining=[...scheduleMinutes];
     for(const entry of entries){if(!remaining.length)break;const p=dateParts(Date.parse(entry.dose.at!),context),minute=Number(p.hour)*60+Number(p.minute);
       const index=remaining.reduce((best,time,i)=>Math.abs(time-minute)<Math.abs(remaining[best]-minute)?i:best,0),planned=remaining.splice(index,1)[0];
       if(planned!==minute){const plannedText=String(Math.floor(planned/60)).padStart(2,"0")+":"+String(planned%60).padStart(2,"0");
         const item=finding("scheduled_time_difference","Horário diferente do cadastrado",`Previsto ${plannedText}; registrado ${p.hour}:${p.minute} (diferença de ${minute-planned} min). Sem uma janela de tolerância documentada, a diferença é apenas descritiva.`,[entry.match.doseId],medication.id,"uncertainty");dayFindings.push(item);findings.push(item);}
     }
   }else if(scheduleMinutes.length&&frequency!==null)add("schedule_incomplete","Horários e frequência a conferir","A lista de horários não corresponde ao número diário confirmado; o motor não inventou os horários restantes.","uncertainty");
   const p=period(medication,day),canCompare=frequency!==null&&expectedAmount!==null&&Boolean(unit)&&Boolean(p.start)&&p.eligible;
   const complete=canCompare?comparable===frequency&&entries.length===frequency&&!duplicateIds.length:null;
   const extra=frequency!==null?Math.max(0,entries.length-frequency):0;
   const status:TreatmentDay["status"]=!fixed?"not_scheduled":complete===true?dayFindings.length?"review":"complete":entries.length?dayFindings.length||day<today?"review":"in_progress":day===today&&canCompare?"in_progress":"unobserved";
   return {day,expected:p.eligible?frequency:null,recorded:entries.length,comparable,extra,complete,status,doseIds,findings:dayFindings,amountTotal:rounded(amountTotal),unknownAmounts,expectedAmountTotal:p.eligible&&expectedAmount!==null&&frequency!==null?rounded(expectedAmount*frequency):null,unit};
 };
 const getDay=(day:string)=>{if(!dayCache.has(day))dayCache.set(day,buildDay(day));return dayCache.get(day)!;};
 const days=Array.from({length:Math.min(90,Math.max(1,context.days??14))},(_,index)=>getDay(priorDay(today,index)));
 const todayComplete=getDay(today).complete===true;
 let cursor=todayComplete?today:priorDay(today),daysInRow=0;
 for(let i=0;i<=grouped.size&&getDay(cursor).complete===true;i++){daysInRow++;cursor=priorDay(cursor);}
 cursor=getDay(today).recorded?today:priorDay(today);let recordedDaysInRow=0;
 for(let i=0;i<=grouped.size&&getDay(cursor).recorded>0;i++){recordedDaysInRow++;cursor=priorDay(cursor);}
 return {matches:results.map(entry=>entry.match).filter(match=>match.medicationId===medication.id||match.candidateIds.includes(medication.id)),days,streak:{daysInRow,todayComplete,recordedDaysInRow},findings,limitations:[
   "Reconhecimento independe da marcação de uso contínuo. Dias contam uma vez, e registros futuros, arquivados ou demonstrativos ficam fora da sequência.",
   "A sequência confirma cobertura documental de quantidades, apresentação, via e número de tomadas do esquema atual. Horários e intervalos são apresentados separadamente para revisão; não se presume uma tolerância horária.",
   "Um dia atual incompleto mantém a sequência encerrada ontem até o fechamento do dia. Falta de registro não confirma dose omitida; registros além do previsto não aumentam a sequência.",
   "O esquema usado é o cadastro atual. Mudanças históricas sem versão documentada, início ausente, uso SOS e parâmetros incompletos limitam a comparação; nenhuma divergência diagnostica abuso, dependência ou intoxicação.",
 ]};
}
