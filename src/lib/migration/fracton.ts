// Conversor de backup Fracton: importação privada, apenas após confirmação na conta autenticada.
// Nunca enviar backup com dados de saúde para código-fonte, bibliotecas globais ou telemetria.
import { emptyBundle, type CanonBundle } from "./parse";
import type { DoseLog, JournalSession } from "@/lib/pharma/types";
type Rec = Record<string, unknown>;
const rec = (x: unknown): x is Rec => !!x && typeof x === "object" && !Array.isArray(x);
const arr = (x: unknown): Rec[] => Array.isArray(x) ? x.filter(rec) : [];
const str = (x: unknown) => x == null ? "" : String(x);
const ROA: Record<string, string> = {oral:"Oral",insufflated:"Intranasal",intranasal:"Intranasal",intravenous:"Intravenosa",sublingual:"Sublingual",inhaled:"Inalatória",smoked:"Inalatória",rectal:"Retal",intramuscular:"Intramuscular"};
const NAMES: Record<string, string> = {cocaine:"Cocaína",methadone:"Metadona",clonidine:"Clonidina",clonazepam:"Clonazepam",alcohol:"Álcool",ethanol:"Álcool"};
const hasTZ = /(?:Z|[+-]\d{2}:\d{2})$/i;
const naive = /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?$/;
export function fractonDate(raw: unknown, offset: string): string | null {
  if (typeof raw === "number" && Number.isFinite(raw)) { const d=new Date(raw); return Number.isFinite(+d)?d.toISOString():null; }
  if (typeof raw !== "string") return null;
  const v=raw.trim();
  if (!/^[+-](?:0\d|1[0-4]):[0-5]\d$/.test(offset) || (!hasTZ.test(v) && !naive.test(v))) return null;
  const d=new Date(hasTZ.test(v)?v:v+offset);
  return Number.isFinite(+d)?d.toISOString():null;
}
export interface FractonSummary {
  sessions: number; administrations: number; timedNotes: number; checkIns: number;
  sourceNames: string[]; naiveTimes: number; invalidTimes: number; unverifiedTimings: number;
}
export function parseFractonBackup(raw: unknown, filename: string, naiveOffset: string): {bundle:CanonBundle; summary:FractonSummary} {
  if (!rec(raw) || raw.format!=="fracton-journal-backup" || raw.version!==1 || !rec(raw.journal))
    throw new Error("Não é um backup Fracton Journal versão 1.");
  if (!/^[+-](?:0\d|1[0-4]):[0-5]\d$/.test(naiveOffset))
    throw new Error("Selecione um offset válido para horários locais sem fuso.");
  const bundle=emptyBundle("fracton_journal_v1",[filename]);
  const sessions=arr(raw.journal.experiences);
  const names=new Set<string>();
  let administrations=0,timedNotes=0,checkIns=0,naiveTimes=0,invalidTimes=0,unverifiedTimings=0;
  for(const [si,s] of sessions.entries()){
    const sessionId=str(s.id)||"experience-"+si;
    const records=arr(s.entries);
    const first=fractonDate(s.creationDate,naiveOffset) || records.map(e=>fractonDate(e.time,naiveOffset)).find(Boolean);
    if(!first){ invalidTimes++;bundle.warnings.push("Sessão "+sessionId+": data inválida.");continue; }
    const notes:JournalSession["timedNotes"]=[];
    const ratings:JournalSession["ratings"]=[];
    for(const n of arr(s.timedNotes)){
      notes.push({at:fractonDate(n.time ?? n.creationDate,naiveOffset),text:str(n.note)});
      timedNotes++;
    }
    for(const c of arr(s.checkIns)){
      const at=fractonDate(c.timestamp,naiveOffset);
      const intensity=typeof c.intensity==="number"?c.intensity:null;
      const enjoyment=typeof c.enjoyment==="number"?c.enjoyment:null;
      notes.push({at,text:"[Check-in do Fracton; dado autorrelatado] "+
        [intensity==null?"":"intensidade "+intensity, enjoyment==null?"":"satisfação "+enjoyment, str(c.notesMarkdown)].filter(Boolean).join("; ")});
      if(intensity!=null) ratings.push({label:"intensidade "+(at||""),value:String(intensity)});
      if(enjoyment!=null) ratings.push({label:"satisfação "+(at||""),value:String(enjoyment)});
      checkIns++;
    }
    const journal:JournalSession={id:sessionId,title:str(s.name)||"Sessão Fracton",at:first,
      location:str(s.location),text:str(s.notesMarkdown),isFavorite:s.isFavorite===true,
      timedNotes:notes,ratings,sourceLabel:"Fracton Journal v1",externalSourceId:sessionId};
    bundle.journal.push({meta:{legacyId:sessionId,raw:s},value:journal});
    for(const [ei,e] of records.entries()){
      administrations++;
      const sourceAt=str(e.time);
      if(naive.test(sourceAt))naiveTimes++;
      const at=fractonDate(e.time,naiveOffset);
      if(!at){invalidTimes++;bundle.warnings.push("Evento "+(str(e.id)||ei)+": horário inválido.");continue;}
      const name=NAMES[str(e.substance).toLowerCase()] || str(e.substance);
      names.add(name);
      if(rec(e.timing))unverifiedTimings++;
      const id=str(e.id)||sessionId+"-"+ei;
      const value:DoseLog={
        id,demo:false,substanceId:null,sessionId,substanceName:name,
        amount:typeof e.dose==="number"&&Number.isFinite(e.dose)?String(e.dose):"",
        unit:/^(µg|μg|ug)$/i.test(str(e.unit))?"mcg":str(e.unit),
        formulation:"",route:ROA[str(e.roa).toLowerCase()]||str(e.roa),at,
        context:"Registro histórico do Fracton; horário original: "+sourceAt,
        notes:str(e.notes),effects:"",sourceLabel:"Fracton Journal (autorrelato)",
        externalSourceId:id,isDoseEstimate:e.isDoseAnEstimate===true,
        estimatedDoseStandardDeviation:typeof e.estimatedDoseStandardDeviation==="number"?e.estimatedDoseStandardDeviation:null,
        stomachFullness:str(e.stomachFullness)||null,
        hiddenInTimeline:e.isHiddenInTimeline===true,
        isUnknownDose:typeof e.dose!=="number"||!Number.isFinite(e.dose),
        tags:[],timeZone:hasTZ.test(sourceAt)?"offset explícito no arquivo":"offset de origem "+naiveOffset,
      };
      bundle.doses.push({meta:{legacyId:id,raw:{...e,_source_timing_unverified:rec(e.timing),_original_substance:e.substance}},value:{...value,sessionLegacyId:sessionId}});
    }
  }
  if(naiveTimes)bundle.warnings.push(naiveTimes+" registros com horário sem fuso foram interpretados usando "+naiveOffset+". Confirme antes de salvar.");
  if(unverifiedTimings)bundle.warnings.push(unverifiedTimings+" cronologias importadas foram preservadas no histórico, mas NÃO viraram parâmetros PK/PD verificados.");
  bundle.warnings.push("Check-ins e notas foram mantidos nas sessões. Campos originais permanecem no histórico privado da importação.");
  return {bundle,summary:{sessions:sessions.length,administrations,timedNotes,checkIns,
    sourceNames:[...names].sort(),naiveTimes,invalidTimes,unverifiedTimings}};
}
