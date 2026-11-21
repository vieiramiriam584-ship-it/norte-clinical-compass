import { useMemo, useState } from "react";
import { fitTimes, fractionAt, hour, type TimeRange } from "@/lib/engine/chart-navigation";
import { relativeCurveAt } from "@/lib/pharma/curve-engine";
import { modeledPeakMinutes } from "@/lib/pharma/pk-models";
import type { CurveProfile } from "@/lib/pharma/types";
import { PlotSurface, TimeAxis, TimeControls, TimeMarker, clock, stamp } from "./TimeNavigation";

export interface DailyDose {
  id: string; name: string; amount: string; color: string; at: number; profile?: CurveProfile;
}
const minute=60000;
function profileKind(p:CurveProfile) {
  return p.model==="first_order"?"Modelo de primeira ordem":"Aproximação temporal da ficha";
}

export function DailyExposure({doses,anchor,now,cursor,onPick}:{doses:DailyDose[];anchor:number;now:number;cursor:number;onPick:(t:number)=>void}) {
  const [selected,setSelected]=useState("");
  const [horizon,setHorizon]=useState(36);
  const [manual,setManual]=useState<TimeRange|null>(null);
  const [hover,setHover]=useState<number|null>(null);
  const primary=doses.find(d=>d.id===selected);
  const shown=primary?[primary]:doses;
  const focus=primary?.at??Math.max(anchor-12*hour,Math.min(anchor,...doses.map(d=>d.at)));
  const overview={start:focus-hour/3,end:focus+horizon*hour};
  const fit=fitTimes(shown.flatMap(d=>[d.at,d.at+horizon*hour]),primary?.at??anchor);
  const range=manual??overview;
  const time=hover??cursor;
  const x=(t:number)=>fractionAt(range,t)*1000;
  const curves=useMemo(()=>shown.flatMap(d=>{
    const p=d.profile;
    if(!p || d.at>range.end)return [];
    const from=Math.max(d.at,range.start);
    const peak=d.at+modeledPeakMinutes(p)*minute;
    const times=Array.from({length:321},(_,i)=>from+(range.end-from)*i/320);
    if(peak>=from && peak<=range.end)times.push(peak);
    const line=[...new Set(times)].sort((a,b)=>a-b).map((t,i)=>{
      const y=100-100*relativeCurveAt(p,(t-d.at)/minute);
      return (i?"L":"M")+(fractionAt(range,t)*1000).toFixed(2)+" "+y.toFixed(3);
    }).join(" ");
    return [{d,peak,from,line}];
  }),[shown,range.start,range.end]);
  const navigate=(r:TimeRange)=>{setManual(r);setHover(null);};
  return <section className="mt-2 min-w-0 space-y-3 rounded-xl border bg-card p-3 sm:p-5">
    <h2 className="text-xl font-semibold">Exposição ao longo do dia</h2>
    <p className="text-xs text-muted-foreground">100% marca o máximo estimado de cada tomada. A curva continua além da janela diária. A altura representa exposição relativa e cada traço acompanha uma administração.</p>
    {doses.length===0?<p className="text-sm">Nenhuma tomada neste período.</p>:<>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label>Tomada <select className="max-w-[59vw] rounded border bg-background p-1" value={primary?.id??""} onChange={e=>{setSelected(e.target.value);setManual(null);setHover(null);}}>
          <option value="">Todas as tomadas</option>{doses.map(d=><option key={d.id} value={d.id}>{d.name} · {d.amount} · {stamp(d.at)}</option>)}</select></label>
        {[24,36].map(h=><button key={h} type="button" aria-pressed={!manual&&horizon===h} className="rounded border px-2 py-1 aria-pressed:bg-secondary" onClick={()=>{setHorizon(h);setManual(null);setHover(null);}}>{h} h</button>)}
      </div>
      <TimeControls range={range} fit={fit} now={now} onView={navigate}/>
      <div className="grid grid-cols-[2.3rem_minmax(0,1fr)]">
        <div className="relative text-right text-[10px] tabular-nums text-muted-foreground">{[100,75,50,25,0].map(v=><span key={v} style={{top:(8+(100-v)*.84)+"%"}} className="absolute right-1 -translate-y-1/2">{v}%</span>)}</div>
        <PlotSurface range={range} fit={fit} cursor={time} onPick={onPick} onHover={setHover} onView={navigate} label="Horário da exposição diária" className="h-48 overflow-hidden rounded border bg-muted/20 sm:h-60">
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-label="Nível relativo ao pico de cada tomada">
            <g transform="translate(0 8) scale(1 .84)">
              {[0,25,50,75,100].map(y=><line key={y} y1={y} y2={y} x2="1000" stroke="var(--border)" strokeDasharray="2 4" vectorEffect="non-scaling-stroke"/>)}
              {curves.map(({d,line,from})=><g key={d.id}><title>{d.name} · {stamp(d.at)}</title>
                {(primary||curves.length===1)&&<path d={line+" L 1000 100 L "+x(from)+" 100 Z"} fill={d.color} opacity=".12"/>}
                <path d={line} fill="none" stroke={d.color} strokeWidth="2.4" vectorEffect="non-scaling-stroke"/>
              </g>)}
            </g>
          </svg>
          {curves.filter(c=>c.peak>=range.start&&c.peak<=range.end).map(({d,peak})=><span key={d.id} title={d.name+" · máximo modelado "+stamp(peak)} className="pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-background" style={{top:"8%",left:x(peak)/10+"%",background:d.color}}/>)}
          <TimeMarker range={range} t={now} label={"Agora "+clock(now)}/>{time!==now&&<TimeMarker range={range} t={time}/>}
        </PlotSurface>
        <div/><TimeAxis range={range}/>
      </div>
      <strong className="text-sm">Leitura em {stamp(time)}</strong>
      <div className="grid gap-2 sm:grid-cols-2">{shown.map(d=>{
        const p=d.profile,elapsed=(time-d.at)/minute,peak=p?modeledPeakMinutes(p):null;
        return <div key={d.id} className="rounded border px-3 py-2 text-xs" style={{borderLeft:"3px solid "+d.color}}><strong>{d.name}</strong> · {d.amount} · {stamp(d.at)}
          {p&&peak!==null?<><p>Máximo do traçado ≈ {stamp(d.at+peak*minute)}</p>
            <p>{elapsed<0?"Antes da tomada":Math.round(relativeCurveAt(p,elapsed)*100)+"% do próprio pico · "+(elapsed<peak?"subida":elapsed===peak?"máximo":"declínio")}</p>
            <details><summary>{profileKind(p)}</summary>Tmax da ficha {p.tmaxMin}–{p.tmaxMax} min. Meia-vida {p.halfLifeMin}–{p.halfLifeMax} min. Fonte · {p.modelSource||p.source}</details></>:<p>Perfil PK compatível indisponível para esta tomada.</p>}
        </div>;
      })}</div>
      {shown.some(d=>/metadona|methadone/i.test(d.name))&&<p className="text-xs text-muted-foreground">Metadona · a duração do alívio da abstinência depende do regime e da resposta clínica. A porcentagem da curva não determina quando os sintomas retornam.</p>}
    </>}
  </section>;
}
