import { useEffect, useRef, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Maximize, Minus, Plus } from "lucide-react";
import { atFraction, bindTimeGestures, fractionAt, transformRange, translateRange, widthOf, hour, type TimeRange } from "@/lib/engine/chart-navigation";
import {CLINICAL_ZONE} from "@/lib/engine/clinical-workbench";

export const clock = (t:number) => new Date(t).toLocaleTimeString("pt-BR",{timeZone:CLINICAL_ZONE,hour:"2-digit",minute:"2-digit"});
export const stamp = (t:number) => new Date(t).toLocaleString("pt-BR",{timeZone:CLINICAL_ZONE,day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
export interface Navigation {
  range: TimeRange;
  fit: TimeRange;
  onView: (range:TimeRange)=>void;
}
type SurfaceProps = Navigation & {
  children: ReactNode; label: string; className?: string; cursor: number;
  onHover?: (t:number|null)=>void; onPick: (t:number)=>void;
  insetLeft?: number; insetRight?: number;
};
export function PlotSurface(props:SurfaceProps) {
  const ref=useRef<HTMLDivElement>(null);
  const settings=useRef(props);
  settings.current=props;
  useEffect(()=>ref.current ? bindTimeGestures(ref.current,()=>settings.current) : undefined,[]);
  const {range,fit,onView,onHover,onPick,cursor}=props;
  return <div ref={ref} role="slider" aria-label={props.label} aria-valuemin={range.start} aria-valuemax={range.end}
    aria-valuenow={Math.min(range.end,Math.max(range.start,cursor))} aria-valuetext={stamp(cursor)} tabIndex={0}
    className={"relative min-w-0 select-none touch-none cursor-grab active:cursor-grabbing focus-visible:outline-primary "+(props.className??"")}
    onKeyDown={e=>{
      const direction=e.key==="ArrowLeft"?-1:e.key==="ArrowRight"?1:0;
      if(direction) {
        if(e.shiftKey) onView(translateRange(range,direction*0.25));
        else { const t=Math.min(range.end,Math.max(range.start,cursor+direction*Math.min(15*60000,widthOf(range)/12))); if(onHover) onHover(t); else onPick(t); }
      } else if(e.key==="+"||e.key==="="||e.key==="-") onView(transformRange(range,e.key==="-"?1.5:1/1.5,0.5,undefined,fit));
      else if(e.key==="Home") onView(fit);
      else if(e.key==="Enter"||e.key===" ") onPick(cursor);
      else return;
      e.preventDefault();
    }}>{props.children}</div>;
}
export function TimeControls({range,fit,onView,now,dayAnchor}:Navigation & {now:number;dayAnchor?:number}) {
  const button="inline-flex min-h-8 items-center justify-center gap-1 rounded border px-2 text-xs font-medium hover:bg-muted";
  return <div className="flex flex-wrap items-center justify-between gap-2">
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Navegar no tempo">
      <button type="button" className={button} title="Período anterior" aria-label="Período anterior" onClick={()=>onView(translateRange(range,-0.45))}><ChevronLeft size={15}/></button>
      <button type="button" className={button} title="Reduzir zoom" aria-label="Reduzir zoom" onClick={()=>onView(transformRange(range,1.6,0.5,undefined,fit))}><Minus size={15}/></button>
      <button type="button" className={button} onClick={()=>onView(fit)}><Maximize size={13}/>Ver tudo</button>
      <button type="button" className={button} title="Aumentar zoom" aria-label="Aumentar zoom" onClick={()=>onView(transformRange(range,1/1.6,0.5,undefined,fit))}><Plus size={15}/></button>
      <button type="button" className={button} title="Período seguinte" aria-label="Período seguinte" onClick={()=>onView(translateRange(range,0.45))}><ChevronRight size={15}/></button>
      {dayAnchor!=null&&<button type="button" className={button} onClick={()=>onView({start:dayAnchor-18*hour,end:dayAnchor+6*hour})}>24 h</button>}
      {(now<range.start||now>range.end)&&<button type="button" className={button} onClick={()=>onView(translateRange(range,(now-atFraction(range,0.5))/widthOf(range)))}>Localizar agora</button>}
    </div>
    <span className="text-[11px] tabular-nums text-muted-foreground">{stamp(range.start)} — {stamp(range.end)}</span>
  </div>;
}
export function TimeAxis({range}:{range:TimeRange}) {
  return <div className="relative mt-1 h-5 text-[10px] tabular-nums text-muted-foreground">
    {[0,0.25,0.5,0.75,1].map(f=><span key={f} className={"absolute whitespace-nowrap "+(f===.25||f===.75?"hidden sm:inline":"")} style={{left:f*100+"%",transform:"translateX(-"+f*100+"%)"}}>
      {widthOf(range)>=24*3600000||f===0||f===1?stamp(atFraction(range,f)):clock(atFraction(range,f))}
    </span>)}</div>;
}
export function TimeMarker({range,t,label}:{range:TimeRange;t:number;label?:string}) {
  const f=fractionAt(range,t);
  if(f<0||f>1||!Number.isFinite(f)) return null;
  return <div aria-hidden="true" className={"pointer-events-none absolute inset-y-0 z-10 "+(label?"border-l-2 border-foreground":"border-l border-dashed border-primary")} style={{left:f*100+"%"}}>
    {label&&<span className="absolute top-0 whitespace-nowrap rounded bg-background/95 px-1 text-[10px] font-semibold" style={{[f>0.68?"right":"left"]:2}}>{label}</span>}
  </div>;
}
