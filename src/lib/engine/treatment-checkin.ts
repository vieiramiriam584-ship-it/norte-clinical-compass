import type { PatientMedication } from "@/lib/db/medication-inventory";
import type { Workspace } from "@/lib/db/workspace";
import { CLINICAL_SCORE_FIELDS } from "./longitudinal-checkins";

export type Target={clinical?:Record<string,string>;conditionIds?:string[];conditions?:string[];key:string;label:string;direction:"up"|"down";question:string};
export type Question=Target & {targets:string[];monitor:string[];adverse:string[]};
export type TreatmentSnapshot={id:string;name:string;substanceId:string|null;regimen:string;pharmacology?:string[];diagnoses:string[];targets:string[]};
export type CheckinContextOptions={kind:"basal"|"livre";purpose?:string};
export type CheckinFrame={version:1;context?:CheckinContextOptions & {observedAt:string};meds:TreatmentSnapshot[];questions:Question[];exposures:{id:string;at:string;name:string;dose:string;pk:string;pd:string;meal?:string;medicationIds?:string[];substanceId:string|null}[];interactions:string[];limitations:string[];attributions:Record<string,string>;readings:{quote:string;meaning:string}[]};
const spec=(key:string,label:string,direction:"up"|"down",question:string):Target=>({key,label,direction,question});
export const catalogue:Target[]=[
 spec("inicio_tarefa","Iniciação de tarefas","up","Quando decidiu fazer algo necessário, quanto conseguiu dar o primeiro passo?"),
 spec("sustentar_tarefa","Persistência na tarefa","up","Quanto conseguiu continuar uma tarefa até a etapa planejada?"),
 spec("anedonia","Anedonia","down","Quanto faltou interesse ou prazer nas atividades de que costuma gostar?"),
 spec("foco","Foco / atenção","up","Quanto conseguiu manter a atenção na atividade que escolheu?"),
 spec("impulsividade","Impulsividade","down","Quanto a dificuldade de pausar antes de agir interferiu nas suas escolhas?"),
 spec("ansiedade","Ansiedade","down","Qual foi a intensidade da ansiedade no período avaliado?"),
 spec("panico_noturno","Pânico noturno","down","Qual foi a intensidade do medo súbito ou pânico durante a noite anterior?"),
 spec("insonia","Sintomas de insônia","down","Quanta dificuldade teve para adormecer ou voltar a dormir?"),
 spec("sonolencia","Sonolência","down","Quanto sono sentiu enquanto precisava ficar acordado?"),
 spec("cognicao","Lentificação cognitiva","down","Quanto sentiu o pensamento lento ou dificuldade para recordar algo recente?"),
 spec("agitacao","Agitação","down","Quanto sentiu inquietação ou agitação fora do habitual?"),
 spec("apetite","Redução de apetite","down","Quanto seu apetite diminuiu em relação ao habitual?"),
 spec("irritabilidade","Irritabilidade","down","Com que intensidade se sentiu irritável diante de situações habituais?"),
 spec("tontura","Tontura","down","Qual foi a intensidade da tontura?"),
 spec("nausea","Náusea","down","Qual foi a intensidade do enjoo?"),
 spec("relaxamento","Relaxamento percebido","up","Quanto conseguiu relaxar quando quis descansar?"),
 spec("abstinencia","Desconforto de abstinência","down","Qual foi a intensidade dos sintomas que reconhece como abstinência?"),
 spec("funcionamento","Funcionamento","up","Quanto conseguiu realizar as atividades importantes para você?"),
 spec("qualidade_vida","Qualidade de vida percebida","up","Como avaliaria seu bem-estar e sua qualidade de vida no período?")
];
const norm=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const aliases:Record<string,RegExp>={inicio_tarefa:/inici(ar|acao|o).*tarefa|comecar.*tarefa/,sustentar_tarefa:/sustentar.*tarefa|persistencia/,anedonia:/anedonia|perda de (interesse|prazer)|falta de prazer/,foco:/^(atencao|foco|concentracao)$/,ansiedade:/^ansiedade$/,panico_noturno:/panico noturno/};
export function targetFromText(text:string):Target{
 const n=norm(text),match=catalogue.find(t=>norm(t.label)===n||aliases[t.key]?.test(n));
 return match??spec("alvo_"+n.replace(/ /g,"_"),text.trim(),"down","Qual foi a intensidade de "+text.trim()+"?");
}
export function validTargets(v:unknown):Target[]{return Array.isArray(v)?v.filter((t):t is Target=>!!t&&typeof t.key==="string"&&typeof t.label==="string"&&typeof t.question==="string"&&["up","down"].includes(t.direction)):[];}
export const object=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
export function patientTargets(ws:Workspace,id:string){if(ws.scopedTargets)return ws.scopedTargets.patientId===id?validTargets(ws.scopedTargets.values):[];return validTargets(object(object(ws.profile?.settings).patientTreatmentTargets)[id]);}
export function treatmentQuestions(meds:PatientMedication[],personal:Target[],effects:Workspace["effects"],mode:string){
 const map=new Map<string,Question>();
 function add(t:Target,id:string,role:"targets"|"adverse"|"monitor"){
   const q=map.get(t.key)??{...t,targets:[],adverse:[],monitor:[]};
   if(id&&!q[role].includes(id))q[role].push(id);
   map.set(t.key,q);
 }
 const lookup=(k:string)=>catalogue.find(t=>t.key===k)!;
 for(const t of personal)add(t,"","targets");
 for(const m of meds){
   for(const t of validTargets(m.regimen?.targets))add(t,m.id,"targets");
   const name=norm(m.medication_name);
   const aim=/metilfenidat|methylphenidat/.test(name)?["foco","inicio_tarefa","sustentar_tarefa","impulsividade"]:
    /clonazepam/.test(name)?["ansiedade","relaxamento",...(mode==="basal"?["panico_noturno","insonia"]:[])]:
    /metadona|methadone/.test(name)&&/abstin|opio|tuo/i.test(m.indication)?["abstinencia"]:[];
   const adverse=/metilfenidat|methylphenidat/.test(name)?["ansiedade","apetite","irritabilidade","insonia"]:
    /clonazepam/.test(name)?["sonolencia","cognicao","agitacao","tontura"]:[];
   for(const k of aim)add(lookup(k),m.id,"monitor");
   for(const k of adverse)add(lookup(k),m.id,"adverse");
   for(const e of effects.filter(e=>e.substance_id===m.substance_id&&!e.dose_entry_id&&e.information_type==="referencia")){
     const t=catalogue.find(t=>norm(t.label)===norm(e.effect_name))??(/sedacao/i.test(norm(e.effect_name))?lookup("sonolencia"):null);
     if(t)add(t,m.id,"monitor");
   }
 }
 for(const k of ["sonolencia","tontura","nausea","cognicao","funcionamento","qualidade_vida"]){
   add(lookup(k),"","monitor");
   for(const m of meds)add(lookup(k),m.id,"monitor");
 }
 for(const [key,f] of Object.entries(CLINICAL_SCORE_FIELDS))if(!map.has(key))add(spec(key,f.label,f.improvedWhen,"Como avaliaria "+f.label.toLowerCase()+"?"),"","monitor");
 const waking:Record<string,string>={
   humor:"Como estava seu humor ao acordar?", energia:"Com quanta energia acordou?",
   motivacao:"Ao acordar, quanta vontade percebeu de começar o dia?",
   ansiedade:"Qual era a intensidade da ansiedade ao despertar?",
   sonolencia:"Ao despertar, quanta sonolência persistiu depois de se levantar?",
   tontura:"Quanta tontura sentiu ao se levantar?",
   funcionamento:"Nas primeiras atividades depois de acordar, quanto conseguiu fazer o que precisava? Se ainda não tentou, deixe sem avaliação.",
   inicio_tarefa:"Depois de acordar, quanto conseguiu dar o primeiro passo em uma tarefa? Se ainda não tentou, deixe sem avaliação.",
   sustentar_tarefa:"Depois de acordar, quanto conseguiu continuar uma tarefa? Se ainda não tentou, deixe sem avaliação.",
   foco:"Nas primeiras atividades depois de acordar, quanto conseguiu manter a atenção? Se ainda não tentou, deixe sem avaliação.",
   insonia:"No sono anterior a este despertar, quanta dificuldade teve para adormecer ou voltar a dormir?",
   qualidade_sono:"Como avalia a qualidade do sono que terminou neste despertar?",
 };
 const moment:Record<string,string>={
   humor:"Como está seu humor agora?", energia:"Quanta energia percebe neste momento?",
   motivacao:"Quanta vontade sente agora de iniciar ou continuar uma atividade?",
   ansiedade:"Qual é a intensidade da ansiedade agora?",
   sonolencia:"Quanto sono sente neste momento, enquanto está acordado?",
   funcionamento:"Na atividade que está fazendo ou acabou de fazer, quanto conseguiu realizar o que precisava?",
   inicio_tarefa:"Na tarefa mais recente, quanto conseguiu dar o primeiro passo? Avalie somente se teve oportunidade de tentar.",
   sustentar_tarefa:"Na tarefa mais recente, quanto conseguiu continuar até a etapa planejada?",
   foco:"Na atividade atual ou mais recente, quanto conseguiu manter a atenção?",
   insonia:"Se tentou dormir desde o último registro, quanta dificuldade teve? Caso contrário, deixe sem avaliação.",
   qualidade_sono:"Se houve um novo período de sono desde o último registro, como foi a qualidade? Caso contrário, deixe sem avaliação.",
 };
 const wording=mode==="basal"?waking:moment;
 const questions=[...map.values()].map(q=>{
   const field=CLINICAL_SCORE_FIELDS[q.key];
   const standard=catalogue.find(t=>t.key===q.key)?.question??(field?"Como avaliaria "+field.label.toLowerCase()+"?":"");
   return wording[q.key]&&q.question===standard?{...q,question:wording[q.key]}:q;
 });
 return questions;
}

export function initialCheckinQuestions(mode:string,questions:Question[],targetKeys:Set<string>){
 if(mode==="livre")return questions.filter(q=>q.key==="funcionamento"||q.key==="humor");
 return questions.filter(q=>targetKeys.has(q.key)||q.targets.length||q.adverse.length||q.monitor.length||["humor","funcionamento","energia","sonolencia"].includes(q.key));
}
export function readFrame(sleep:unknown):CheckinFrame|null{
 const f=object(object(object(sleep).clinical).unified);
 const strings=(value:unknown)=>Array.isArray(value)&&value.every(item=>typeof item==="string");
 const rows=(value:unknown,valid:(row:Record<string,unknown>)=>boolean)=>Array.isArray(value)&&value.every(item=>item!==null&&typeof item==="object"&&valid(object(item)));
 const fields=(row:Record<string,unknown>,keys:string[])=>keys.every(key=>typeof row[key]==="string");
 const context=object(f.context);
 const validContext=f.context===undefined||((context.kind==="basal"||context.kind==="livre")&&typeof context.observedAt==="string"&&Number.isFinite(Date.parse(context.observedAt))&&(context.purpose===undefined||typeof context.purpose==="string"));
 const valid=f.version===1&&validContext&&strings(f.interactions)&&strings(f.limitations)
   &&rows(f.meds,m=>fields(m,["id","name","regimen"])&&strings(m.targets)&&strings(m.diagnoses)&&(m.pharmacology===undefined||strings(m.pharmacology)))
   &&rows(f.questions,q=>fields(q,["key","label","question"])&&(q.direction==="up"||q.direction==="down")&&strings(q.targets)&&strings(q.adverse)&&strings(q.monitor))
   &&rows(f.exposures,d=>fields(d,["id","at","name","dose","pk","pd"])&&(d.medicationIds===undefined||strings(d.medicationIds)))
   &&rows(f.readings,r=>fields(r,["quote","meaning"]))
   &&f.attributions!==null&&typeof f.attributions==="object"&&!Array.isArray(f.attributions)&&Object.values(f.attributions).every(v=>typeof v==="string");
 return valid?f as unknown as CheckinFrame:null;
}

// Local extraction returns literal passages only. It never turns prose into a scale or a diagnosis.
export function readLocalSymptoms(text:string){
 const items:{quote:string;meaning:string}[]=[];
 for(const fragment of text.match(/[^.!?;\n]+/g)??[]){
   const quote=fragment.trim();if(!quote)continue;
   const words=norm(quote);
   const concepts=catalogue.filter(t=>words.includes(norm(t.label))||aliases[t.key]?.test(words));
   for(const t of concepts)items.push({quote,meaning:"Tema do relato · "+t.label+" (ver contexto e negativas)"});
 }
 return items.slice(0,20);
}
