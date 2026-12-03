import {useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {Section} from "@/components/kit";
import {Button} from "@/components/ui/button";
import {useApp} from "@/lib/db/use-app";
import {displayDay,localDay,nightsFrom,sleepEvidence} from "@/lib/engine/night-diary";
import {reviewMoodJournal} from "@/lib/ai/interpret.functions";
import {observedCheckinText} from "@/lib/engine/checkin-narrative";

type Theme={topic:string;question:string;passages:{entry:number;quote:string}[]};
export function DiaryIntelligence({referenceTime=Date.now()}:{referenceTime?:number}={}){
 const {ws}=useApp();
 const nights=nightsFrom(ws.checkins.filter(c=>Date.parse(c.at)<=referenceTime)).slice(0,14);
 const {rows,streak}=sleepEvidence(nights,ws.doses.filter(d=>!d.archived&&!d.demo&&Date.parse(d.at)<=referenceTime),ws.effects);
 const compared=rows.filter(r=>r.bedKnown&&(r.poor||["sim","Sim"].includes(String(r.s.restorative))));
 const poor=compared.filter(r=>r.poor),good=compared.filter(r=>!r.poor);
 const entries=[
   ...ws.journal.filter(j=>!j.archived&&j.body.trim()).map(j=>({at:j.at,source:"Diário",text:j.title+"\n"+j.body})),
   ...ws.checkins.filter(c=>c.kind==="basal"||c.kind==="livre").map(c=>({at:c.at,source:c.kind==="basal"?"Check-in basal":"Check-in livre",text:observedCheckinText(c)})),
 ].filter(entry=>entry.text.trim()&&Date.parse(entry.at)<=referenceTime).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,20)
   .map(entry=>({day:localDay(new Date(entry.at)),source:entry.source,text:(entry.source+"\n"+entry.text).slice(0,2200)}));
 const ai=useServerFn(reviewMoodJournal);
 const [result,setResult]=useState<{key:string;themes:Theme[];message:string}|null>(null);
 const [busy,setBusy]=useState(false);
 const key=JSON.stringify(entries);
 const current=result?.key===key?result:null;
 const topics=[["Relacionamento e término",/\b(ex[- ]?(?:namorad[oa]|companheir[oa])|namorad[oa]|término|terminamos)\b/i],["Trabalho ou estudo",/\b(trabalho|emprego|estud[oa]|faculdade)\b/i],["Família",/\b(família|meu pai|minha mãe|irmã[oa]?)\b/i]] as const;
 async function run(){
   setBusy(true);
   try{const r=await ai({data:{entries:entries.map(({day,text})=>({day,text}))}});setResult({key,themes:r.themes,message:r.ok?(r.themes.length?"":"Sem recorrência sustentada por dois relatos. "):"IA indisponível. A contagem local permanece disponível."});}
   catch{setResult({key,themes:[],message:"Não foi possível consultar a IA."});}finally{setBusy(false);}
 }
 return <><Section title="Sono e exposições próximas de deitar" description="Até 14 noites registradas. A janela de oito horas organiza a entrevista e não representa a duração do efeito.">
 {streak>1&&<p className="mb-2 font-semibold">{streak} noites consecutivas com sono abaixo da duração desejada, não reparador, fragmentado ou com privação relatada, até {displayDay(rows[0]!.day)}.</p>}
 {compared.length>0&&<div className="mb-3 overflow-auto"><table className="w-full text-left text-sm"><caption className="text-left font-semibold">Coincidências antes de deitar</caption><thead><tr><th>Contexto registrado</th><th>Noites ruins</th><th>Reparadoras</th></tr></thead><tbody>
 {([["Cafeína próxima","caffeine"],["Exposição estimulante","stimulant"]] as const).map(([label,k])=><tr key={k}><td>{label}</td><td>{poor.filter(r=>r[k]).length} de {poor.length}</td><td>{good.filter(r=>r[k]).length} de {good.length}</td></tr>)}<tr><td>Dois ou mais sedativos</td><td>{poor.filter(r=>r.sedatives>=2).length} de {poor.length}</td><td>{good.filter(r=>r.sedatives>=2).length} de {good.length}</td></tr></tbody></table></div>}
 {rows.length?<div className="space-y-2">{rows.map(n=><details key={n.day} className="rounded border p-2 text-sm"><summary>{displayDay(n.day)} · {n.s.hours==null?"Duração não informada":String(n.s.hours)+" h"} · reparador: {String(n.s.restorative||"—")} · {n.events.length} registro(s) próximo(s) de deitar</summary>
 <p>Despertares: {String(n.s.awakenings??"—")} · terror noturno relatado: {String(n.s.terror||"—")}</p>
 <p>{n.bedKnown?(n.events.join(" · ")||"Sem exposição rastreada nessa janela."):"Informe o horário de deitar para comparar a cafeína e os medicamentos."}</p>
 {n.poor&&n.sedatives>=2&&<p>Sono ruim relatado em noite com múltiplos fármacos potencialmente sedativos. Revisar horários, sonolência ao despertar e relatos de ronco ou pausas respiratórias na consulta.</p>}
 </details>)}</div>:<p>Registre a primeira noite para iniciar a comparação.</p>}
 <p className="mt-2 text-xs text-muted-foreground">Rastreio por potenciais cadastrados e por nome de clonazepam, metadona, clonidina, metilfenidato, anfetaminas, modafinil e cafeína. Confira o intervalo entre cafeína ou estimulante e o horário de deitar nas noites boas e ruins. Cafeína sem horário estimável fica fora da comparação.</p></Section>
 <Section title="Temas recorrentes no diário e nos check-ins" description={"Amostra: "+entries.length+" relato(s) recente(s), até 20 entradas e 2.200 caracteres por entrada. Usa textos informados, sem recontar resumos automáticos."}>
 {topics.map(([name,pattern])=>{const matches=entries.filter(e=>pattern.test(e.text));return matches.length>=2?<details key={name} className="mb-2 rounded border p-2 text-sm"><summary>{name} · mencionado em {matches.length} relatos</summary>{matches.map((e,i)=>{const at=e.text.search(pattern);return <p key={i}>{displayDay(e.day)} · {e.source} · “{e.text.slice(Math.max(0,at-40),at+100)}”</p>;})}</details>:null;})}
 <p className="text-xs text-muted-foreground">Ao solicitar a análise, o serviço de IA recebe as datas e os textos da amostra. Revise os trechos e o impacto descrito antes de interpretar o tema.</p>
 <Button className="mt-2" disabled={busy||entries.length<2} onClick={run}>{busy?"Analisando…":"Analisar recorrências com IA"}</Button>
 {current?.message&&<p role="status">{current.message}</p>}
 {current?.themes.map((t,i)=><article key={i} className="mt-3 rounded border p-3"><strong>{t.topic}</strong> · {new Set(t.passages.map(p=>p.entry)).size} relatos
 {t.passages.map((p,j)=><blockquote key={j}>{displayDay(entries[p.entry]!.day)} · {entries[p.entry]!.source} · “{p.quote}”</blockquote>)}<p className="mt-1">Para explorar na consulta: {t.question}</p></article>)}
 </Section></>;
}
