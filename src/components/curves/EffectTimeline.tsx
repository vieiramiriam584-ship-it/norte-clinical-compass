import { useState } from "react";
import { Layers, Rows3 } from "lucide-react";
import { effectPhase, lastEffectMinute, type EffectWindow } from "@/lib/engine/effect-window";
import { fitTimes, fractionAt, type TimeRange } from "@/lib/engine/chart-navigation";
import { PlotSurface, TimeAxis, TimeControls, TimeMarker, clock, stamp } from "./TimeNavigation";

export type EffectDose = { id:string; substanceId?:string; name:string; at:number; color:string; amount?:string; windows:EffectWindow[] };
const MIN = 60000;
const keyOf = (d:EffectDose) => d.substanceId??d.name;
const marker = (x:number,y:number,color:string,label:string) => <line x1={x} x2={x} y1={y-0.1} y2={y+0.1} strokeWidth="6" strokeLinecap="round" vectorEffect="non-scaling-stroke" stroke={color}><title>{label}</title></line>;
const timelineFit = (doses:EffectDose[],anchor:number) => fitTimes(doses.flatMap(d=>[d.at,...d.windows.map(w=>d.at+lastEffectMinute(w)*MIN)]),anchor);
const noWindow = (d:EffectDose) => /venlafax/i.test(d.name) ? "Resposta antidepressiva acompanhada ao longo de semanas" : "Horário registrado · sem janela de efeito para esta apresentação";

function WindowTrace({w,minutes,base,top,color}:{w:EffectWindow;minutes:(m:number)=>number;base:number;top:number;color:string}) {
  const stroke={stroke:color,fill:"none",strokeWidth:2.6,vectorEffect:"non-scaling-stroke"} as const;
  if(w.observedAt?.length) {
    const y=(top+base)/2;
    return <g><line x1={minutes(w.observedAt[0])} x2={minutes(w.observedAt[w.observedAt.length-1])} y1={y} y2={y} {...stroke} strokeWidth="1" strokeDasharray="3 5"/>
      {w.observedAt.map(m=><g key={m}>{marker(minutes(m),y,color,"Avaliação do estudo · "+m/60+" h")}</g>)}</g>;
  }
  if(w.endRange && w.onsetRange) {
    // This trapezoid encodes a time interval with uncertain boundaries. Its top is not a clinical plateau.
    const a=minutes(w.onsetRange[0]), b=minutes(w.onsetRange[1]), c=minutes(w.endRange[0]), e=minutes(w.endRange[1]);
    const path="M "+a+" "+base+" L "+b+" "+top+" H "+c+" L "+e+" "+base;
    return <g><path d={path+" Z"} fill={color} opacity=".11"/>
      <path d={"M "+a+" "+base+" L "+b+" "+top+" M "+c+" "+top+" L "+e+" "+base} {...stroke} strokeDasharray="4 4"/>
      <path d={"M "+b+" "+top+" H "+c} {...stroke}/>
      {w.peakRange&&<line x1={minutes(w.peakRange[0])} x2={minutes(w.peakRange[1])} y1={top+5} y2={top+5} {...stroke} strokeWidth="5"><title>Horário de pico de referência</title></line>}
    </g>;
  }
  if(w.peak!==null && w.plateauEnd!==null && w.end!==null) {
    const a=minutes(w.onset),b=minutes(w.peak),c=minutes(w.plateauEnd),e=minutes(w.end);
    const path="M "+a+" "+base+" C "+(a+(b-a)/3)+" "+base+" "+(b-(b-a)/3)+" "+top+" "+b+" "+top+" H "+c+
      " C "+(c+(e-c)/3)+" "+top+" "+(e-(e-c)/3)+" "+base+" "+e+" "+base;
    return <g><path d={path+" Z"} fill={color} opacity=".12"/><path d={path} {...stroke}/></g>;
  }
  const a=minutes(w.onsetRange?.[0]??w.onset), b=minutes(w.onsetRange?.[1]??w.onset);
  const y=(base+top)/2;
  return <g>{marker(b,y,color,"Início de referência")}
    <line x1={a} x2={b} y1={y} y2={y} {...stroke} strokeWidth="6" opacity=".55"/>
    {w.peakRange&&<><line x1={b} x2={minutes(w.peakRange[0])} y1={y} y2={y} {...stroke} strokeWidth="1.5" strokeDasharray="3 4"/>
      <line x1={minutes(w.peakRange[0])} x2={minutes(w.peakRange[1])} y1={y} y2={y} {...stroke} strokeWidth="7" strokeLinecap="round"><title>Intervalo do pico documentado</title></line></>}
  </g>;
}

export function EffectTimeline({doses,anchor,now,select,selectedTime,onReset}:{doses:EffectDose[];anchor:number;now:number;select:(t:number)=>void;selectedTime?:number|null;onReset?:()=>void}) {
  const [manual,setManual]=useState<TimeRange|null>(null);
  const [hover,setHover]=useState<number|null>(null),[localPin,setPinned]=useState<number|null>(null);
  const pinned=selectedTime===undefined?localPin:selectedTime;
  const [hidden,setHidden]=useState<string[]>([]),[isolated,setIsolated]=useState("");
  const [separate,setSeparate]=useState(false);
  const [endpoint,setEndpoint]=useState<Record<string,string>>({});
  const groups=[...new Map(doses.map(d=>[keyOf(d),d])).values()];
  const labels=(d:EffectDose)=>d.windows.find(w=>w.label===endpoint[keyOf(d)])??d.windows[0];
  const shown=doses.filter(d=>!hidden.includes(keyOf(d))&&(!isolated||isolated===d.id));
  const fit=timelineFit(shown,isolated&&shown.length?shown[0].at:anchor), range=manual??fit;
  const shownKeys=groups.filter(g=>shown.some(d=>keyOf(d)===keyOf(g))).map(keyOf);
  const cursor=hover??pinned??anchor;
  const n=shownKeys.length;
  const height=separate?Math.max(170,60*n+40):Math.max(192,Math.min(320,156+n*12));
  const x=(t:number)=>fractionAt(range,t)*1000;
  const onView=(r:TimeRange)=>{setHover(null);setManual(r);};
  const pick=(t:number)=>{setPinned(t);setHover(null);select(t);};
  return <section aria-label="Linha do tempo dos efeitos" className="mt-4 min-w-0 space-y-3 rounded-xl border bg-card p-3 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h2 className="text-xl font-semibold">Linha do tempo dos efeitos</h2><p className="mt-1 text-xs text-muted-foreground">Leia a duração pela largura. Nas faixas de referência, o trecho plano marca o intervalo entre o início e o término possíveis. As alturas separam os medicamentos.</p></div>
      <button type="button" aria-pressed={separate} className="flex items-center gap-1.5 rounded border px-2 py-1.5 text-xs" onClick={()=>setSeparate(!separate)}>
        {separate?<Layers size={14}/>:<Rows3 size={14}/>} {separate?"Sobrepor medicamentos":"Separar medicamentos"}</button>
    </div>
    <div className="flex flex-wrap gap-1.5">{groups.map(g=>{
      const k=keyOf(g),active=!hidden.includes(k);
      return <button key={k} type="button" aria-pressed={active} className={"inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs "+(active?"":"opacity-50 line-through")}
        onClick={()=>{setIsolated("");setManual(null);setHidden(active?[...hidden,k]:hidden.filter(i=>i!==k));}}>
        <i className="h-2.5 w-2.5 rounded-full" style={{background:g.color}}/>{g.name}</button>;
    })}</div>
    {doses.length>0&&<><TimeControls range={range} fit={fit} now={now} onView={onView} dayAnchor={anchor}/>
      <PlotSurface label="Horário da janela clínica" range={range} fit={fit} onView={onView} cursor={cursor} onHover={setHover} onPick={pick}
        className="overflow-hidden rounded-lg border bg-muted/25">
        <svg width="100%" height={height} viewBox={"0 0 1000 "+height} preserveAspectRatio="none" role="img" aria-label="Janelas de efeito por administração">
          {[0,.25,.5,.75,1].map(f=><line key={f} x1={1000*f} x2={1000*f} y2={height} stroke="var(--border)" strokeDasharray="2 4" vectorEffect="non-scaling-stroke"/>)}
          {shownKeys.map((k,i)=>{
            const group=shown.filter(d=>keyOf(d)===k),color=group[0].color;
            const base=separate?28+(i+1)*(height-36)/n:height-14-i*3;
            const top=separate?base-(height-36)/n*.72:23+i*(height*.47)/Math.max(1,n-1);
            const row=base-(base-top)*.5;
            return <g key={k} data-medication={group[0].name}>
              {separate&&<line x2="1000" y1={base+3} y2={base+3} stroke="var(--border)" vectorEffect="non-scaling-stroke"/>}
              {group.map(d=>{
                const w=labels(d);
                return <g key={d.id} data-dose={d.id}><title>{d.name+" · "+(d.amount??"")+" · "+stamp(d.at)}</title>
                  {w?<WindowTrace w={w} minutes={m=>x(d.at+m*MIN)} color={color} top={top} base={base}/>:
                    <line x1={x(d.at)} x2={x(d.at)} y1={row-8} y2={row+8} stroke={color} strokeWidth="4" vectorEffect="non-scaling-stroke"/>}
                  {marker(x(d.at),base,color,"Administração às "+clock(d.at))}</g>;
              })}
            </g>;
          })}
        </svg>
        <TimeMarker range={range} t={now} label={"Agora "+clock(now)}/>
        {cursor!==now&&<TimeMarker range={range} t={cursor}/>}
      </PlotSurface>
      <TimeAxis range={range}/>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <label className="flex min-w-0 items-center gap-2">Tomada
          <select className="max-w-[55vw] rounded border bg-background px-1 py-1 sm:max-w-80" value={isolated}
            onChange={e=>{const id=e.target.value,d=doses.find(x=>x.id===id);setIsolated(id);setManual(d?timelineFit([d],d.at):null);setHover(null);}}>
            <option value="">Todas as tomadas</option>{doses.filter(d=>!hidden.includes(keyOf(d))).map(d=><option value={d.id} key={d.id}>{d.name} · {d.amount} · {stamp(d.at)}</option>)}</select></label>
        <span className="text-muted-foreground">Arraste para percorrer. Use a roda ou a pinça para ampliar.</span>
      </div></>}
    {shown.some(d=>labels(d)?.label==="Analgesia · dose única")&&<p className="text-xs text-muted-foreground"><strong>Metadona.</strong> A faixa resume a analgesia de dose única. A depressão respiratória pode atingir o pico mais tarde e persistir além dessa janela.</p>}
    {!shown.length?<p className="text-sm text-muted-foreground">{doses.length?"Selecione um medicamento para ver suas tomadas.":"Nenhuma tomada neste período."}</p>:<>
      <div className="flex flex-wrap items-center gap-2 border-t pt-3"><strong className="text-sm">Leitura em {stamp(cursor)}</strong>
        {pinned!==null&&<button type="button" className="text-xs text-primary underline" onClick={()=>{setPinned(null);setHover(null);if(onReset)onReset();else select(anchor);}}>Voltar à referência</button>}</div>
      <div className="grid gap-2 sm:grid-cols-2">{shownKeys.map(k=>{
        const group=shown.filter(d=>keyOf(d)===k).sort((a,b)=>b.at-a.at);
        const g=group[0],names=[...new Set(group.flatMap(d=>d.windows.map(w=>w.label)))];
        const windows=Array.from(new Map(group.flatMap(d=>d.windows.map(w=>[w.label,w] as const))).values());
        const active=group.filter(d=>{const w=labels(d),m=(cursor-d.at)/MIN;return w&&!w.observedAt&&m>=(w.onsetRange?.[0]??w.onset)&&m<=(w.endRange?.[1]??w.end??-1);});
        const primary=active[0]??group.find(d=>d.at<=cursor)??group[group.length-1];
        const read=(d:EffectDose)=>{const w=labels(d);return w?effectPhase(w,(cursor-d.at)/MIN):noWindow(d);};
        return <div key={k} className="min-w-0 rounded-md border px-3 py-2 text-xs" style={{borderLeft:"3px solid "+g.color}}>
          <div className="flex items-baseline justify-between gap-1"><strong>{g.name}</strong><span className="text-muted-foreground">{group.length} {group.length===1?"tomada":"tomadas"}</span></div>
          {names.length>1?<select aria-label={"Desfecho de "+g.name} value={endpoint[k]??names[0]} onChange={e=>setEndpoint({...endpoint,[k]:e.target.value})}
            className="my-1 max-w-full rounded border bg-background">{names.map(s=><option key={s}>{s}</option>)}</select>:<p className="mt-1 font-medium">{names[0]??"Registro de administração"}</p>}
          <p>{clock(primary.at)} · {read(primary)}</p>
          {active.length>1&&<p className="mt-1 font-semibold">{active.length} janelas de referência coincidem neste horário.</p>}
          <details className="mt-1.5"><summary className="cursor-pointer text-primary">Tomadas e referências</summary>
            {group.map(d=><p key={d.id} className="mt-1">{stamp(d.at)} · {d.amount} · {read(d)}</p>)}
            {windows.map(w=><div key={w.label} className="mt-2 text-muted-foreground">{w.detail} {/^(https?):\/\//.test(w.source)?<a className="underline" href={w.source} target="_blank" rel="noreferrer">Fonte</a>:w.source}
              {w.otherSources?.map(s=><a className="ml-2 underline" key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.label}</a>)}</div>)}
          </details></div>;
      })}</div>
    </>}
  </section>;
}
