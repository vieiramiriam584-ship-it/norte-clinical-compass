import {useMemo,useState,type ComponentProps} from "react";
import type {DailyTimeline} from "./DailyTimeline";
import {buildDailyTimeline,dailyEffectValue,hasEffectCurve} from "@/lib/engine/daily-timeline";
import {fitTimes,hour,type TimeRange} from "@/lib/engine/chart-navigation";
import {clinicalDate,CLINICAL_ZONE} from "@/lib/engine/clinical-workbench";
import {lastEffectMinute} from "@/lib/engine/effect-window";
import {clock,PlotSurface,TimeMarker} from "./TimeNavigation";
import {quantity} from "./DailyDoseCard";
import {ActiveEffects} from "./ActiveEffects";
import {activeEffectGroups} from "@/lib/engine/active-effects";

export function JournalTimeline({data,doses,models,now,anchor,selectedTime,onSelectTime,colorFor,doseActions,observationAction}:ComponentProps<typeof DailyTimeline>){
 const [view,setView]=useState<TimeRange|null>(null);
 const [expanded,setExpanded]=useState("");
 const series=useMemo(()=>buildDailyTimeline(data,doses,models,{now}),[data,doses,models,now]);
 const day=clinicalDate(anchor);
 const entries=useMemo(()=>series.flatMap(s=>s.effects.map(trace=>({s,trace}))).sort((a,b)=>a.trace.at-b.trace.at),[series]);
 const today=entries.filter(({trace})=>clinicalDate(trace.at)===day);
 const endOf=(trace:typeof entries[number]["trace"])=>trace.at+(trace.window?lastEffectMinute(trace.window):0)*60000;
 const fit=today.length?fitTimes(today.flatMap(({trace})=>[trace.at,endOf(trace)]),anchor):{start:anchor-6*hour,end:anchor+2*hour};
 const range=view??fit, span=range.end-range.start, x=(t:number)=>1000*(t-range.start)/span;
 const visible=entries.filter(({trace})=>trace.at<=range.end&&endOf(trace)>=range.start);
 const cursor=selectedTime??anchor;
 const step=[.25,.5,1,2,3,6,12,24,48,168].find(h=>span/(h*hour)<=9)??168;
 const ticks=Array.from({length:10},(_,i)=>(Math.ceil(range.start/(step*hour))+i)*step*hour).filter(t=>t<=range.end);
 const recorded=entries.filter(({trace})=>trace.at>=range.start&&trace.at<=range.end);
 return <section className="mb-4 space-y-3">
   <div className="rounded-2xl border bg-card p-4">
     <header className="mb-4 flex items-center justify-between gap-2"><h2 className="font-semibold">Linha de efeitos</h2>
       {view&&<button className="text-xs text-primary" onClick={()=>setView(null)}>Enquadrar dia</button>}
       <span className="text-xs text-muted-foreground">{new Date(anchor).toLocaleDateString("pt-BR",{day:"numeric",month:"long",timeZone:CLINICAL_ZONE})}</span></header>
     <PlotSurface label="Linha de efeitos por tomada" range={range} fit={fit} cursor={cursor} onView={setView} onPick={onSelectTime} className="h-48 sm:h-60">
       <svg viewBox="0 0 1000 200" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-hidden" aria-hidden="true">
         {visible.map(({s,trace})=>{
           const w=trace.window;if(!w||!hasEffectCurve(w))return null;
           const end=endOf(trace),start=Math.max(range.start,trace.at),stop=Math.min(range.end,end);
           const knots=[start,stop,...[w.onset,w.peak,w.plateauEnd,w.end,...(w.schematic?.points.map(p=>p[0])??[])].flatMap(m=>m==null?[]:[trace.at+m*60000]),...Array.from({length:97},(_,i)=>start+(stop-start)*i/96)];
           const times=[...new Set(knots.filter(t=>t>=start&&t<=stop))].sort((a,b)=>a-b);
           const line=times.map((t,i)=>(i?"L":"M")+x(t).toFixed(2)+" "+(192-181*(dailyEffectValue(trace,t)??0)).toFixed(2)).join(" ");
           const color=colorFor(s.substanceId);
           return <g key={trace.dose.id} data-effect-dose={trace.dose.id}><path d={line+" L"+x(stop)+" 192 L"+x(start)+" 192 Z"} fill={color} fillOpacity=".18"/><path d={line} fill="none" stroke={color} strokeWidth="3" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round"/></g>;
         })}
       </svg>
       {recorded.map(({s,trace})=><span key={trace.dose.id} className="absolute bottom-[4%] size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full" style={{left:x(trace.at)/10+"%",background:colorFor(s.substanceId)}}/>)}
       <TimeMarker range={range} t={now} label="Agora"/>{selectedTime!==null&&<TimeMarker range={range} t={selectedTime}/>}
       {!visible.some(e=>hasEffectCurve(e.trace.window))&&<p className="absolute inset-x-4 top-1/3 text-center text-sm text-muted-foreground">{recorded.length?"Tomadas registradas sem curva de efeito completa.":"Sem curva de efeito neste período."}</p>}
     </PlotSurface>
     <div className="relative h-6 border-t text-[10px] tabular-nums text-muted-foreground">{ticks.map(t=><span key={t} className="absolute" style={{left:x(t)/10+"%",transform:"translateX(-"+x(t)/10+"%)"}}>{span>48*hour?new Date(t).toLocaleDateString("pt-BR",{timeZone:CLINICAL_ZONE,day:"2-digit",month:"2-digit"}):clock(t)}</span>)}</div>
     <details className="text-xs text-muted-foreground"><summary>Fontes e limites</summary><p>As linhas mostram as fases de efeito de cada tomada. A altura é relativa à referência da apresentação. Tomadas sem fases completas aparecem como pontos.</p>{[...new Set(visible.map(e=>e.trace.window?.source).filter(Boolean))].map(s=><p className="break-words" key={s}>{s}</p>)}</details>
   </div>
   <div className="divide-y rounded-xl border bg-card">{recorded.map(({s,trace})=><div key={trace.dose.id} className="p-3">
     <button type="button" aria-expanded={expanded===trace.dose.id} className="flex w-full items-center justify-between gap-3 border-l-4 pl-3 text-left" style={{borderColor:colorFor(s.substanceId)}} onClick={()=>{setExpanded(expanded===trace.dose.id?"":trace.dose.id);onSelectTime(trace.at);}}>
       <span><strong>{s.name}</strong><span className="block text-xs text-muted-foreground">{quantity(trace.dose)} · {s.route} · {s.formulation}</span></span><time dateTime={trace.dose.at} className="text-sm tabular-nums">{clinicalDate(trace.at)===day?clock(trace.at):new Date(trace.at).toLocaleString("pt-BR",{timeZone:CLINICAL_ZONE})}</time>
     </button>{expanded===trace.dose.id&&<div className="mt-3">{doseActions?.(trace.dose)}</div>}
   </div>)}</div>
   {observationAction&&cursor<=now&&observationAction(cursor,recorded.find(e=>e.trace.dose.id===expanded&&e.trace.at<=cursor)?.trace.dose)}
   <details><summary className="text-sm">Efeitos no horário selecionado · {clock(cursor)}</summary><ActiveEffects groups={activeEffectGroups(series,cursor)} substances={data.substances}/></details>
 </section>;
}
