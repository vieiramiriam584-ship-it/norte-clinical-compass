import {TreatmentToday} from "./TreatmentToday";
import {useEffect,useMemo,useState} from "react";
import {Link} from "@tanstack/react-router";
import {Activity,ArrowUpRight,BookOpen,Brain,CalendarDays,LineChart,Moon,Sunrise} from "lucide-react";
import {Button} from "@/components/ui/button";
import {MoodCheckinDialog} from "@/components/journal/MoodCheckinDialog";
import type {Workspace} from "@/lib/db/workspace";
import {clinicalDayOverview} from "@/lib/engine/clinical-day-overview";
import {clinicalDateTime} from "@/lib/engine/clinical-workbench";
export function ClinicalDayHub({ws,patientId}:{ws:Workspace;patientId:string}){
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),60000);return()=>window.clearInterval(timer);},[]);
 const day=useMemo(()=>clinicalDayOverview(ws,now),[ws,now]);
 const [selected,setSelected]=useState<string|null>(null);
 const focus=day.calendar.find(d=>d.date===selected)??day.current;
 const at=focus.date===day.today?new Date(now).toISOString():focus.date+"T23:59:59-03:00";
 return <section className="mb-4 space-y-4" aria-label="Estação clínica de hoje">
  <div className="rounded-2xl border bg-card p-4 sm:p-6">
   <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-primary">Estação clínica · {clinicalDateTime(now)}</p><h2 className="mt-2 text-2xl font-semibold tracking-tight">Seu contexto clínico de hoje</h2><p className="mt-1 text-sm text-muted-foreground">Registre uma vez. Explore os mesmos dados em todos os módulos.</p></div><Button asChild><Link to="/interpretacao-clinica"><Brain className="size-4"/>Abrir copiloto<ArrowUpRight className="size-4"/></Link></Button></div>
   <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Exposições",day.current.doses],["Check-ins",day.current.basal+day.current.free],["Sono",day.current.sleep],["Sinais vitais",day.current.vitals]].map(([label,n])=><div key={label} className="rounded-xl border bg-background/50 p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{n}</p></div>)}</div>
   <div className="mt-4 flex flex-wrap gap-2">
    <MoodCheckinDialog patientId={patientId} initialMode="basal" trigger={<Button variant="outline" size="sm"><Sunrise className="size-4"/>{day.current.basal?"Novo check-in basal":"Check-in ao despertar"}</Button>}/>
    <MoodCheckinDialog patientId={patientId} initialMode="livre" trigger={<Button variant="outline" size="sm"><BookOpen className="size-4"/>Registrar momento</Button>}/>
    <Button asChild variant="outline" size="sm"><Link to="/diario-sono"><Moon className="size-4"/>Sono</Link></Button>
    <Button asChild variant="outline" size="sm"><Link to="/curvas"><LineChart className="size-4"/>Curvas</Link></Button>
   </div>
  </div>
  <TreatmentToday ws={ws} patientId={patientId} now={now}/>
  <div className="grid gap-3 lg:grid-cols-2">
   <div className="rounded-xl border bg-card p-4"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold"><CalendarDays className="mr-1 inline size-4"/>Continuidade dos registros</h3><span className="text-xs text-muted-foreground">{day.documentedDays}/14 dias</span></div>
    <div className="mt-4 grid grid-cols-7 gap-1.5">{day.calendar.map(d=>{const observed=d.basal+d.free+d.sleep+d.journal>0;return <button type="button" key={d.date} aria-pressed={focus.date===d.date} aria-label={d.date+" · "+(observed?"com documentação":"sem documentação")} onClick={()=>setSelected(d.date)} className={"min-h-10 rounded-lg border text-xs tabular-nums "+(focus.date===d.date?"ring-2 ring-primary ":"")+(observed?"bg-primary/15 text-primary":"bg-muted/40 text-muted-foreground")}>{d.date.slice(-2)}</button>})}</div>
    <p className="mt-3 text-xs text-muted-foreground">{day.streak} dia(s) consecutivos com documentação no período. Não mede adesão, melhora ou consumo de substâncias.</p>
    <div className="mt-3 rounded-lg bg-muted/30 p-3 text-sm"><strong>{focus.date.split("-").reverse().join("/")}</strong><p className="mt-1 text-xs">{focus.doses} exposições · {focus.basal} basais · {focus.free} livres · {focus.sleep} sono · {focus.vitals} sinais · {focus.journal} relatos</p><div className="mt-2 flex flex-wrap gap-3"><Link to="/interpretacao-clinica" search={{at}} className="text-xs underline">Interpretar dia</Link><Link to="/linha-do-tempo" search={{day:focus.date}} className="text-xs underline">Registros do dia</Link></div></div>
   </div>
   <div className="rounded-xl border bg-card p-4"><h3 className="font-semibold"><Activity className="mr-1 inline size-4"/>Últimas administrações registradas</h3><div className="mt-3 divide-y">{day.recentDoses.map(d=><div key={d.id} className="py-3 text-sm"><div className="flex justify-between gap-2"><strong>{d.substance_name}</strong><span className="text-xs text-muted-foreground">{clinicalDateTime(d.at)}</span></div><p className="text-xs">{d.is_unknown_dose?"Quantidade desconhecida":d.amount+" "+d.unit} · {d.route||"via não informada"}</p><Link to="/resposta-ao-tratamento" search={{tomada:d.id}} className="mt-1 inline-block text-xs underline">Revisar observações relacionadas</Link></div>)}{!day.recentDoses.length&&<p className="text-sm text-muted-foreground">Nenhuma administração elegível registrada.</p>}</div></div>
  </div>
 </section>;
}
