import { useState } from "react";
import { effectHeight, effectPhase, type EffectWindow } from "@/lib/engine/effect-window";

export type EffectDose = { id: string; name: string; at: number; color: string; windows: EffectWindow[] };
const MIN = 60000;
const time = (t: number) => new Date(t).toLocaleTimeString("pt-BR", {hour:"2-digit",minute:"2-digit"});
const date = (t: number) => new Date(t).toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"});
export function EffectTimeline({doses, anchor, now, select}: {doses: EffectDose[]; anchor: number; now: number; select: (t:number)=>void}) {
  const [hours,setHours] = useState(24);
  const [hover,setHover] = useState<number|null>(null);
  const [pinned,setPinned] = useState<number|null>(null);
  const [hidden,setHidden] = useState<string[]>([]);
  const start = anchor-hours*0.75*3600000, end = start+hours*3600000;
  const x = (t:number) => (t-start)/(end-start)*1000;
  const visible = doses.filter(d=>d.at<=end && (d.at>=start || d.windows.some(w=>d.at+(w.end??w.peakRange?.[1]??w.onset)*MIN>=start)));
  const names = [...new Set(visible.map(d=>d.name))];
  const shown = visible.filter(d=>!hidden.includes(d.name));
  const cursor = hover ?? (pinned!==null && pinned>=start && pinned<=end ? pinned : anchor);
  return <section className="mt-4 space-y-3 rounded-xl border bg-card p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-semibold">Janela de efeito clínico</h2><div className="flex gap-1">{[12,24,48].map(h=><button type="button" key={h} aria-pressed={hours===h} onClick={()=>setHours(h)} className={hours===h?"rounded bg-primary px-3 py-1 text-primary-foreground":"rounded border px-3 py-1"}>{h} h</button>)}</div></div>
    <p className="text-sm text-muted-foreground">Cada área acompanha um efeito desde o início até o declínio. A altura representa a fração do próprio pico de referência. Os traços na base indicam marcos com cronologia parcial.</p>
    <div className="flex flex-wrap gap-2">{names.map(n=><button key={n} type="button" aria-pressed={!hidden.includes(n)} onClick={()=>setHidden(hidden.includes(n)?hidden.filter(v=>v!==n):[...hidden,n])} className={"rounded-full border px-3 py-1 text-xs "+(hidden.includes(n)?"opacity-50":"")}><span style={{color:visible.find(d=>d.name===n)?.color}}>● </span>{n}</button>)}</div>
    <div className="relative rounded-lg border bg-muted/25" role="slider" tabIndex={0} aria-label="Horário da janela clínica" aria-valuemin={start} aria-valuemax={end} aria-valuenow={cursor} aria-valuetext={date(cursor)+" "+time(cursor)}
      onPointerMove={e=>{const b=e.currentTarget.getBoundingClientRect();setHover(start+Math.min(1,Math.max(0,(e.clientX-b.left)/b.width))*(end-start));}}
      onPointerLeave={()=>setHover(null)} onClick={e=>{const b=e.currentTarget.getBoundingClientRect();const t=start+(e.clientX-b.left)/b.width*(end-start);setPinned(t);setHover(t);select(t);}}
      onKeyDown={e=>{if(e.key==="Enter"){setPinned(cursor);select(cursor);return;}if(!["ArrowLeft","ArrowRight"].includes(e.key))return;e.preventDefault();setHover(Math.min(end,Math.max(start,cursor+(e.key==="ArrowLeft"?-1:1)*15*MIN)));}}>
      <svg width="100%" height="190" viewBox="0 0 1000 190" preserveAspectRatio="none" aria-hidden="true">
        {[30,90,150].map(y=><line key={y} x2="1000" y1={y} y2={y} stroke="currentColor" opacity=".14" strokeDasharray="3 6"/>)}
        {shown.flatMap(d=>d.windows.map((w,i)=>{
          const pos=(m:number)=>x(d.at+m*MIN);
          if(w.end===null || w.peak===null || w.plateauEnd===null) {
            const y=166+6*(names.indexOf(d.name)%3);
            return <g key={d.id+i} fill={d.color}><circle cx={pos(w.onset)} cy={y} r="4"/>{w.peakRange&&<rect x={pos(w.peakRange[0])} width={pos(w.peakRange[1])-pos(w.peakRange[0])} y={y-3} height="6" rx="3"/>}</g>;
          }
          const a=pos(w.onset), b=pos(w.peak), c=pos(w.plateauEnd), f=pos(w.end);
          const path="M "+a+" 150 C "+(a+(b-a)/3)+" 150 "+(b-(b-a)/3)+" 30 "+b+" 30 H "+c+" C "+(c+(f-c)/3)+" 30 "+(f-(f-c)/3)+" 150 "+f+" 150";
          return <g key={d.id+i}><path d={path+" Z"} fill={d.color} opacity=".13"/><path d={path} fill="none" stroke={d.color} strokeWidth="2.5" vectorEffect="non-scaling-stroke"/></g>;
        }))}
      </svg>
      {now>=start&&now<=end&&<div className="pointer-events-none absolute inset-y-0 border-l-2 border-foreground" style={{left:x(now)/10+"%"}}><span className="bg-background px-1 text-xs font-semibold">Agora</span></div>}
      {hover!==null&&<div className="pointer-events-none absolute inset-y-0 border-l border-dashed border-primary" style={{left:x(cursor)/10+"%"}}/>}
    </div>
    <div className="flex justify-between text-xs tabular-nums">{[0,1,2,3,4].map(i=>{const t=start+(end-start)*i/4;return <span key={i}>{i===0||date(t)!==date(t-(end-start)/4)?date(t)+" ":""}{time(t)}</span>})}</div>
    {shown.some(d=>d.windows.some(w=>w.label.startsWith("Analgesia ·")))&&<p className="text-xs text-muted-foreground">Metadona oral · A janela representa analgesia após dose única. Em tomadas repetidas pode haver acúmulo. A depressão respiratória pode atingir o máximo mais tarde e persistir além do alívio da dor.</p>}
    <h3 className="text-sm font-semibold">Leitura em {date(cursor)} às {time(cursor)} {pinned!==null&&<button type="button" className="ml-2 text-primary underline" onClick={()=>{setPinned(null);setHover(null);select(anchor);}}>Voltar à referência</button>}</h3>
    <div className="grid gap-2 sm:grid-cols-2">{shown.map(d=><div key={d.id} className="rounded border p-2 text-xs" style={{borderLeft:"3px solid "+d.color}}><strong>{d.name}</strong> · {date(d.at)} {time(d.at)}
      {d.windows.map((w,i)=>{const m=(cursor-d.at)/MIN,v=effectHeight(w,m);return <div key={i} className="mt-1"><p>{w.label} · {effectPhase(w,m)}{v===null?"":" · "+Math.round(100*v)+"% do pico ilustrativo"}</p><details><summary>Parâmetros e fonte</summary>{w.detail} {/^https?:\/\//.test(w.source)?<a href={w.source} target="_blank" rel="noreferrer" className="underline">Referência</a>:w.source}{w.label.startsWith("Analgesia ·")&&<a className="ml-1 underline" href="https://health.uconn.edu/pain-center/wp-content/uploads/sites/235/2021/08/Oral-and-Facial-Pain-Management-Toolkit_FINAL.pdf" target="_blank" rel="noreferrer">UConn</a>}</details></div>})}
      {!d.windows.length&&<p>{/venlafax/i.test(d.name)?"Resposta antidepressiva acompanhada ao longo de semanas. Veja abaixo a exposição por tomada.":"Sem cronologia clínica documentada para esta via e formulação."}</p>}</div>)}</div>
    {!shown.length&&<p className="text-sm text-muted-foreground">Nenhuma administração visível neste intervalo.</p>}
  </section>;
}
