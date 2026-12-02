import { useId, useMemo, useState } from "react";
import { fractionAt, type TimeRange } from "@/lib/engine/chart-navigation";
import { PlotSurface, TimeAxis, TimeMarker, clock, stamp } from "./TimeNavigation";

export interface MedicationLane {
  id:string; name:string; color:string;
  lines:{key:string; dashed?:boolean; doseId?:string; at?:number}[];
  administrations:number[];
  events?:{id:string; at:number; label:string}[];
  peaks?:{start:number; end:number; label:string; doseId?:string}[];
  describe:(time:number,doseId?:string)=>string[];
}
interface Props {
  lanes:MedicationLane[]; rows:Record<string,number|number[]>[];
  start:number; end:number; now:number; cursor:number; onSelect:(time:number)=>void;
  onView?:(r:TimeRange)=>void; fit?:TimeRange;
}

export function MedicationLanes({lanes,rows,start,end,now,cursor,onSelect,onView,fit}:Props) {
  const gradientId = useId();
  const [hover,setHover]=useState<number|null>(null);
  const [isolated,setIsolated]=useState<Record<string,string>>({});
  const range={start,end}, time=hover??cursor, current=now>=start&&now<=end;
  const paths=useMemo(()=>{
    const paths=new Map<string,{line:string;fill:string}>();
    for(const lane of lanes) for(const series of lane.lines) {
      const points:string[]=[];
      let first=0,last=0;
      for(const r of rows) {
        const t=Number(r.t),v=r[series.key];
        if(typeof v!=="number"||!Number.isFinite(v)||t<(series.at??-Infinity)) continue;
        last=100*(t-start)/(end-start);
        if(!points.length) first=last;
        points.push(last.toFixed(3)+" "+(91-81*v).toFixed(2));
      }
      if(points.length) {
        const line="M "+points.join(" L ");
        paths.set(series.key,{line,fill:line+" L "+last+" 91 L "+first+" 91 Z"});
      }
    }
    return paths;
  },[lanes,rows,start,end]);
  return <div className="min-w-0">
    <div className="relative mb-1 h-5 text-xs text-muted-foreground">{current?
      <span className="absolute whitespace-nowrap font-semibold text-foreground" style={{left:fractionAt(range,now)*100+"%",transform:"translateX(-"+fractionAt(range,now)*100+"%)"}}>Agora {clock(now)}</span>:
      <span>Agora {stamp(now)} · fora da janela</span>}</div>
    <div className="space-y-2">{lanes.map((lane,index)=>{
      const selected=isolated[lane.id]??"", events=lane.events??[];
      const lines=lane.lines.filter(l=>!selected||l.doseId===selected);
      const present=lines.filter(l=>(l.at??-Infinity)<=end);
      const emphasized=present.reduce<typeof present[number]|undefined>((best,l)=>!best||(l.at??0)>=(best.at??0)?l:best,undefined);
      return <div key={lane.id}>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
          <div className="flex items-center gap-2 text-xs"><i className="h-2.5 w-2.5 rounded-full" style={{backgroundColor:lane.color}}/><strong>{lane.name}</strong>
            <span className="text-muted-foreground">{lane.administrations.length} {lane.administrations.length===1?"tomada":"tomadas"}</span></div>
          {events.length>1&&<select aria-label={"Isolar tomada de "+lane.name} value={selected} onChange={e=>setIsolated({...isolated,[lane.id]:e.target.value})}
            className="max-w-full rounded border bg-background px-1 text-[11px]"><option value="">Todas as tomadas</option>{events.map(d=><option key={d.id} value={d.id}>{d.label} · {stamp(d.at)}</option>)}</select>}
        </div>
        <PlotSurface label={"Explorar exposição de "+lane.name} range={range} fit={fit??range} cursor={time} onView={onView??(()=>{})} onHover={setHover} onPick={onSelect}
          className="curve-plot h-24 overflow-hidden rounded-xl border sm:h-32">
          <svg aria-label={lane.name} viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
            <defs><linearGradient id={gradientId + index} x2="0%" y2="100%">
              <stop offset="0%" stopColor={lane.color} stopOpacity=".34"/>
              <stop offset="100%" stopColor={lane.color} stopOpacity=".015"/>
            </linearGradient></defs>
            <g stroke="var(--border)">{[25,50,75].map(v=><line key={v} x1={v} x2={v} y2="100" vectorEffect="non-scaling-stroke"/>)}
              <line x2="100" y1="50.5" y2="50.5" strokeDasharray="2 5" vectorEffect="non-scaling-stroke"/>
              <line x2="100" y1="91" y2="91" strokeDasharray="2 4" vectorEffect="non-scaling-stroke"/></g>
            {(selected?lane.peaks?.filter(w=>w.doseId===selected):[])?.map((w,i)=><rect key={i} x={fractionAt(range,w.start)*100}
              width={Math.max(.12,100*(w.end-w.start)/(end-start))} height="100" fill={lane.color} opacity=".1"><title>{w.label}</title></rect>)}
            {emphasized&&<path d={paths.get(emphasized.key)?.fill} fill={"url(#" + gradientId + index + ")"}/>}
            {present.map(l=><path key={l.key} d={paths.get(l.key)?.line} fill="none" stroke={lane.color} vectorEffect="non-scaling-stroke"
              strokeWidth={l===emphasized?2.5:1.25} opacity={l===emphasized?1:.62} strokeDasharray={l.dashed?"5 3":undefined}><title>{lane.name} {l.at!=null?stamp(l.at):""}</title></path>)}
            {(events.length?events:lane.administrations.map((at,i)=>({id:String(i),at,label:lane.name}))).filter(d=>(!selected||d.id===selected)&&d.at>=start&&d.at<=end).map(d=>
              <line key={d.id} x1={fractionAt(range,d.at)*100} x2={fractionAt(range,d.at)*100} y1="91" y2="99" strokeWidth="3.5" stroke={lane.color} vectorEffect="non-scaling-stroke"><title>{d.label} · {stamp(d.at)}</title></line>)}
          </svg>
          {!lines.length&&<span className="absolute left-2 top-2 text-xs text-muted-foreground">Tomada registrada · sem perfil neste modo</span>}
          {time!==now&&<TimeMarker range={range} t={time}/>}
          {current&&<span className="pointer-events-none absolute inset-y-0 border-l-2 border-foreground" style={{left:fractionAt(range,now)*100+"%"}}/>}
        </PlotSurface>
      </div>;
    })}</div>
    <TimeAxis range={range}/>
    <div className="my-3 rounded-xl border bg-card p-4"><strong className="text-sm">Leitura em {stamp(time)}</strong>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">{lanes.map(l=>{
        const descriptions=l.describe(time,isolated[l.id]||undefined);
        return <div key={l.id} className="text-xs"><strong>{l.name}</strong>{descriptions.slice(0,2).map((s,i)=><p key={i}>{s}</p>)}
          {descriptions.length>2&&<details><summary>Mais {descriptions.length-2} registros</summary>{descriptions.slice(2).map((s,i)=><p key={i}>{s}</p>)}</details>}</div>;
      })}</div></div>
  </div>;
}
