import type {AppData} from "@/lib/pharma/types";
import {observationEvidence} from "@/lib/engine/clinical-evidence";
import {TreatmentCoursePanel} from "./TreatmentCoursePanel";
import {useMemo,useState} from "react";
import {Link} from "@tanstack/react-router";
import {Button} from "@/components/ui/button";
import {Section} from "@/components/kit";
import type {Workspace} from "@/lib/db/workspace";
import {courseSeries,dailyCourse,dayOffset,averageDay,metricLabel} from "@/lib/engine/patient-course";
import {localDay,displayDay} from "@/lib/engine/night-diary";
import {clinicianMedicationObservations} from "@/lib/engine/longitudinal-checkins";
import {fmtDateTime} from "@/lib/format";
import {toast} from "sonner";

const fmt=(v:number|null)=>v===null?"—":v.toLocaleString("pt-BR",{maximumFractionDigits:1});
export function PatientCourse({ws,data}:{ws:Workspace;data?:AppData}){
 const [windowDays,setDays]=useState(90),[choice,setChoice]=useState(""),[med,setMed]=useState(""),[end,setEnd]=useState(()=>localDay(new Date()));
 const now=Date.now();
 const series=useMemo(()=>courseSeries(ws,now),[ws,end,localDay(new Date(now))]);
 const earliest=[...series.values()].flatMap(ps=>ps.map(p=>p.day)).concat(ws.doses.filter(d=>!d.archived).map(d=>localDay(new Date(d.at))),ws.journal.filter(j=>!j.archived).map(j=>localDay(new Date(j.at))),end).filter(d=>d<=end).sort()[0]??end;
 const days=windowDays||Math.max(1,1+Math.round((Date.parse(end)-Date.parse(earliest))/86400000));
 const start=dayOffset(end,1-days),before=dayOffset(start,-days),priorEnd=dayOffset(start,-1);
 const notes=ws.journal.filter(j=>!j.archived && j.body.trim() && Date.parse(j.at)<=now && localDay(new Date(j.at))>=start && localDay(new Date(j.at))<=end).sort((a,b)=>b.at.localeCompare(a.at));
 const lastCheck=ws.checkins.filter(c=>c.overall && Date.parse(c.at)<=now && localDay(new Date(c.at))<=end).sort((a,b)=>b.at.localeCompare(a.at))[0];
 const keys=[...new Set(["humor","bem-estar","ansiedade","funcionamento","prejuizo nas atividades","sono",...series.keys()])];
 const metric=choice||keys.find(k=>series.has(k))||"humor",unit=metric==="sono"?" h":"/100";
 const points=series.get(metric)??[],daily=dailyCourse(points,start,end),previous=dailyCourse(points,before,priorEnd);
 const last=points.filter(p=>p.day<=end).at(-1);
 const mean=averageDay(daily),prior=averageDay(previous);
 const records=points.filter(p=>p.day>=start&&p.day<=end).slice().reverse();
 const doses=ws.doses.filter(d=>!d.archived&&Date.parse(d.at)<=now&&localDay(new Date(d.at))>=start&&localDay(new Date(d.at))<=end);
 const keyOf=(d:typeof doses[number])=>d.substance_id||d.substance_name;
 const meds=new Map(doses.map(d=>[keyOf(d),d.substance_name]));
 const selected=meds.has(med)?med:meds.keys().next().value;
 const selectedIdentity=selected?doses.find(d=>keyOf(d)===selected)?.substance_id??undefined:undefined;
 const evidence=useMemo(()=>data&&(!selected||selectedIdentity)?observationEvidence(ws,data,records.slice(0,60),selectedIdentity):[],[ws,data,records,selectedIdentity]);
 const selectedDoses=doses.filter(d=>keyOf(d)===selected);
 const doseDays=new Set(selectedDoses.map(d=>localDay(new Date(d.at))));
 const withDose=daily.filter(d=>doseDays.has(d.day)),other=daily.filter(d=>!doseDays.has(d.day));
 const observations=clinicianMedicationObservations(ws.checkins).filter(o=>Date.parse(o.at)<=now&&localDay(new Date(o.at))>=start&&localDay(new Date(o.at))<=end);
 const summary=[displayDay(start)+" a "+displayDay(end),metricLabel(metric)+" · último registro até a data final: "+(last?fmt(last.value)+unit+" em "+displayDay(last.day):"sem registro"),
   "Média diária: "+fmt(mean)+unit+" ("+daily.length+" dias observados de "+days+"). Período anterior: "+fmt(prior)+unit+" ("+previous.length+" dias).",
   ...(selected?[meds.get(selected)+" · "+selectedDoses.length+" administrações registradas; média em dias com registro: "+fmt(averageDay(withDose))+unit+" (n="+withDose.length+" dias), demais dias observados: "+fmt(averageDay(other))+unit+" (n="+other.length+" dias)."]:[]),
   ...observations.slice(0,3).map(o=>fmtDateTime(o.at)+" · "+o.statement)].join("\n");
 return <div className="course space-y-4">
 <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-semibold">Evolução longitudinal</h2><p className="text-sm text-muted-foreground">{displayDay(start)} a {displayDay(end)}</p></div>
 <div className="flex flex-wrap items-center gap-1">{[7,30,90,180,365,0].map(n=><Button key={n} size="sm" variant={windowDays===n?"secondary":"ghost"} aria-pressed={windowDays===n} onClick={()=>setDays(n)}>{n?n+" d":"Todo histórico"}</Button>)}
 <label className="text-xs">Até <input className="rounded border bg-background p-1" type="date" max={localDay(new Date())} value={end} onChange={e=>{if(e.target.value&&e.target.value<=localDay(new Date()))setEnd(e.target.value);}}/></label></div></div>
 <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{[series.has("humor")?"humor":"bem-estar","ansiedade",series.has("funcionamento")?"funcionamento":"prejuizo nas atividades","sono"].map(k=>{
 const point=series.get(k)?.filter(p=>p.day<=end).at(-1);
 return <button key={k} onClick={()=>setChoice(k)} aria-pressed={metric===k} className={"rounded border bg-card p-3 text-left "+(metric===k?"border-primary":"")}><span className="block text-xs text-muted-foreground">{metricLabel(k)}</span><strong className="block text-lg">{point?fmt(point.value)+(k==="sono"?" h":"/100"):"Sem avaliação"}</strong>{point&&<small>Último · {displayDay(point.day)}</small>}</button>;})}</div>
 <div className="flex flex-wrap items-center gap-2"><label className="text-sm font-medium">Indicador <select className="rounded border bg-background px-2 py-1" value={metric} onChange={e=>setChoice(e.target.value)}>{keys.map(k=><option key={k} value={k}>{metricLabel(k)}</option>)}</select></label></div>
 <div className="grid gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3">
 {[[last?"Último registro · "+displayDay(last.day):"Último registro",last?fmt(last.value)+unit:"—",last?.source??"Sem registro até esta data"],["Média no período",fmt(mean)+(mean===null?"":unit),daily.length+" de "+days+" dias com observação"],["Período anterior",fmt(prior)+(prior===null?"":unit),previous.length+" dias observados · "+(mean!==null&&prior!==null?"diferença "+fmt(mean-prior)+(metric==="sono"?" h":" pontos"):"comparação indisponível")]].map(([label,value,hint])=><div key={label} className="bg-card p-4"><div className="text-xs text-muted-foreground">{label}</div><strong className="block py-1 text-2xl tabular-nums">{value}</strong><small>{hint}</small></div>)}</div>
 <TreatmentCoursePanel ws={ws} start={start} end={end}/>
 <Section title={metricLabel(metric)+" ao longo do tempo"} description="Cada ponto é a média de um dia documentado. Espaços vazios indicam dias sem avaliação.">
 {daily.length?<div className="relative"><svg viewBox="0 0 620 146" preserveAspectRatio="none" className="h-36 w-full" role="img" aria-label={"Evolução de "+metricLabel(metric)+" em "+daily.length+" dias"}>
 {[10,65,120].map(y=><line key={y} x1={8} x2={612} y1={y} y2={y} stroke="var(--border)"/>)}
 {daily.map(d=>{const i=(Date.parse(d.day)-Date.parse(start))/86400000;return <circle key={d.day} cx={8+604*i/Math.max(1,days-1)} cy={120-110*d.value/(metric==="sono"?24:100)} r={3.8} fill="var(--primary)"><title>{displayDay(d.day)} · {fmt(d.value)}{unit}</title></circle>;})}
 {[...doseDays].map(day=>{const x=8+604*(Date.parse(day)-Date.parse(start))/86400000/Math.max(1,days-1);return <line key={day} x1={x} x2={x} y1={132} y2={142} stroke="var(--muted-foreground)" strokeWidth={2}><title>{displayDay(day)} · administração de {meds.get(selected!)}</title></line>;})}</svg>
 {selected&&<p className="my-1 text-xs text-muted-foreground">Traços na faixa inferior · dias com administração registrada de {meds.get(selected)}.</p>}
 <div className="flex justify-between text-xs text-muted-foreground"><span>{displayDay(start)}</span><span>Escala 0–{metric==="sono"?"24 h":"100"}</span><span>{displayDay(end)}</span></div></div>:<p className="text-sm">Sem avaliação deste indicador no período.</p>}
 <details className="mt-3 text-sm"><summary>Consultar registros de origem ({records.length})</summary><ul>{records.map(p=><li className="border-b py-1" key={p.source+p.id}>{fmtDateTime(new Date(p.time).toISOString())} · {p.source} · {fmt(p.value)}{unit}</li>)}</ul></details></Section>
 <Section title="Evidência temporal por avaliação" description="Relaciona o horário real de cada observação aos registros anteriores do mesmo paciente. Janela documental de 24 h, não janela de eficácia, eliminação ou segurança.">
 {evidence.length?evidence.map((e,i)=><details key={e.observation.id+":"+e.observation.source+":"+i} className="border-b py-2 text-sm"><summary>{fmtDateTime(new Date(e.observation.time).toISOString())} · {e.observation.source} · {fmt(e.observation.value)}{unit} · {e.selectedCount} registro(s) anterior(es){selectedIdentity?" do tratamento selecionado":""}</summary><p className="text-xs text-muted-foreground">{e.priorCount} registros anteriores no total. {e.otherRecorded?e.otherRecorded+" de outras substâncias. ":""}{!e.selectedCount?"Sem registro anterior na janela não significa ausência de uso.":""}</p>{e.records.map(r=><div key={r.id} className="mt-2 border-l pl-2 text-xs"><p>{r.name} · {fmtDateTime(r.at)} · {r.route||"via não informada"} · {r.formulation||"apresentação não informada"}</p><p>Perfil: {r.profileLabel??"não resolvido"} · PK: {r.pkSource} · PD: {r.pdSource}</p>{r.missing.length>0&&<p className="text-muted-foreground">{r.missing.join(" ")}</p>}</div>)}{e.selectedCount>8&&<p className="text-xs">Mostrados os 8 registros anteriores mais recentes.</p>}</details>):<p className="text-sm">Nenhuma avaliação disponível com identidade farmacológica confirmada neste período.</p>}<p className="mt-2 text-xs text-muted-foreground">Até 60 avaliações recentes. Perfil atual consultado retrospectivamente; não substitui a versão histórica nem prova causalidade.</p></Section>
 <Section title="Relação com medicamentos" description="Comparação descritiva do mesmo indicador. Uma tomada pode anteceder ou suceder a avaliação do dia. Dias sem tomada registrada podem incluir uso sem registro ou efeito residual.">
 {selected?<><label className="text-sm">Medicamento <select className="rounded border bg-background px-2 py-1" value={selected} onChange={e=>setMed(e.target.value)}>{[...meds].map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <table className="my-3 w-full text-left text-sm"><thead><tr><th>Dias avaliados</th><th>Dias</th><th>Média</th></tr></thead><tbody>{[withDose,other].map((list,i)=>{return <tr key={i} className="border-t"><td>{i?"Sem tomada registrada":"Com tomada registrada"}</td><td>{list.length}</td><td>{fmt(averageDay(list))}</td></tr>;})}</tbody></table>
 <details className="text-sm"><summary>Horários e doses ({selectedDoses.length})</summary>{selectedDoses.slice().sort((a,b)=>b.at.localeCompare(a.at)).map(d=><p key={d.id}>{fmtDateTime(d.at)} · {d.substance_name} · {d.is_unknown_dose?"quantidade desconhecida":d.amount+" "+d.unit} · {d.route}</p>)}</details></>:<p>Sem administrações registradas no período.</p>}
 {observations.length>0&&<details className="mt-3 text-sm"><summary>Impressões clínicas registradas sobre medicamentos ({observations.length})</summary>{observations.map((o,i)=><p key={i} className="border-b py-1">{fmtDateTime(o.at)} · {o.statement} {o.clinicianNote}</p>)}</details>}</Section>
 <Section title="Relato e estado geral">
 {lastCheck&&<p className="mb-2 text-sm"><strong>Último estado geral informado</strong> · {String(lastCheck.overall).replaceAll("_"," ")} · {fmtDateTime(lastCheck.at)}</p>}
 {notes[0]?<><h3 className="text-sm font-semibold">{notes[0].title||"Relato do diário"} · {fmtDateTime(notes[0].at)}</h3><p className="mt-1 whitespace-pre-wrap text-sm">{notes[0].body}</p>
 {notes.length>1&&<details className="mt-2"><summary>Outros relatos no período ({notes.length-1})</summary>{notes.slice(1).map(j=><details key={j.id} className="border-t py-1 text-sm"><summary>{fmtDateTime(j.at)} · {j.title||"Relato"}</summary><p className="whitespace-pre-wrap">{j.body}</p></details>)}</details>}</>:<p className="text-sm">Sem relato livre no período.</p>}
 </Section>
 <Section title="Resumo para consulta"><pre className="whitespace-pre-wrap font-sans text-sm">{summary}</pre><div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={async()=>{try{await navigator.clipboard.writeText(summary);toast.success("Resumo copiado.");}catch{toast.error("Selecione o texto acima para copiar.");}}}>Copiar resumo</Button><Button asChild size="sm" variant="ghost"><Link to="/diario">Abrir diário do humor</Link></Button><Button asChild size="sm" variant="ghost"><Link to="/diario-sono">Abrir diário do sono</Link></Button></div></Section>
 </div>;
}
