import { CLONIDINE_PRESSURE } from "@/lib/pharma/clonidine-reference";
import { ClonidinePressureStudy } from "./ClonidinePressureStudy";
import { useState } from "react";
import { Layers, Rows3 } from "lucide-react";
import { durationDiscrepancy, effectPhase, lastEffectMinute, type EffectWindow } from "@/lib/engine/effect-window";
import { schematicHeight, schematicPeakMinute } from "@/lib/engine/effect-schematic";
import { fitTimes, type TimeRange } from "@/lib/engine/chart-navigation";
import { PlotSurface, TimeAxis, TimeControls, TimeMarker, clock, stamp } from "./TimeNavigation";

export type EffectDose = { id:string; substanceId?:string; name:string; at:number; color:string; amount?:string; windows:EffectWindow[] };
const MIN = 60000;
const keyOf = (d:EffectDose) => d.substanceId??d.name;
const marker = (x:number,y:number,color:string,label:string) => <line x1={x} x2={x} y1={y-0.1} y2={y+0.1} strokeWidth="6" strokeLinecap="round" vectorEffect="non-scaling-stroke" stroke={color}><title>{label}</title></line>;
const visualExtent = (w:EffectWindow) => w.pressureStudy ? CLONIDINE_PRESSURE[2].minute : lastEffectMinute(w);
const timelineFit = (doses:EffectDose[],anchor:number,pick:(d:EffectDose)=>EffectWindow|undefined=(d)=>d.windows[0]) => fitTimes(doses.flatMap(d=>[d.at,...(pick(d)?[d.at+visualExtent(pick(d)!)*MIN]:[])]),anchor);
const noWindow = (d:EffectDose) => /venlafax/i.test(d.name) ? "Resposta antidepressiva acompanhada ao longo de semanas" : "Horário registrado · sem janela de efeito para esta apresentação";
const isCommunity = (w:EffectWindow|undefined) => w?.evidence==="community"||w?.schematic?.provenance==="referencia_comunitaria";
const curveOrigin = (w:EffectWindow) => isCommunity(w)?"Referência comunitária · índice temporal visual"
  :w.schematic?.provenance==="perfil_cadastrado"?"Fases pessoais cadastradas · índice temporal visual":"Exemplo visual · sem validação PK/PD";

function WindowTrace({w,minutes,base,top,color}:{w:EffectWindow;minutes:(m:number)=>number;base:number;top:number;color:string}) {
  const stroke={stroke:color,fill:"none",strokeWidth:2.6,vectorEffect:"non-scaling-stroke"} as const;
  if (w.pressureStudy) {
    // The small multiple has a local PAS scale from 80 to 120 mmHg.
    const y = (systolic:number) => base - (systolic-80)/40*(base-top);
    return <g aria-label="Pressão sistólica média do estudo da clonidina, em mmHg">
      <polyline data-study-series="systolic" points={CLONIDINE_PRESSURE.map(p=>minutes(p.minute)+","+y(p.systolic)).join(" ")} {...stroke} strokeDasharray="4 4"/>
      {CLONIDINE_PRESSURE.map(p=><circle key={p.minute} cx={minutes(p.minute)} cy={y(p.systolic)} r="3.6" fill={color}>
        <title>{p.minute/60} h após a tomada de referência · PAS média {p.systolic.toLocaleString("pt-BR")} mmHg</title>
      </circle>)}
    </g>;
  }
  if (w.schematic) {
    const anchors=w.schematic.points,last=anchors.at(-1)?.[0]??0;
    // Sample each documented phase, including short rises beside long residual tails.
    const samples = anchors.flatMap(([start], index) => {
      const next = anchors[index + 1];
      if (!next) return [start];
      return Array.from({length: 36}, (_, step) => start + (next[0] - start) * step / 36);
    });
    const values=samples.map(m=>({m,y:base-(base-top)*(schematicHeight(anchors,m)??0)}));
    const line=values.map((p,i)=>(i===0?"M ":"L ")+minutes(p.m)+" "+p.y).join(" ");
    const area=line+" L "+minutes(last)+" "+base+" L "+minutes(0)+" "+base+" Z";
    const peak=schematicPeakMinute(anchors);
    const peakX=minutes(peak);
    return <g data-schematic-curve={w.schematic.provenance==="exemplo_visual"?"illustrative":w.schematic.provenance} aria-label={curveOrigin(w)+" · "+w.label}>
      <title>{curveOrigin(w)+". "+w.schematic.explanation}</title>
      <path d={area} fill={color} opacity=".09"/>
      <path d={line} {...stroke} strokeWidth="2.8" strokeDasharray="6 3"/>
      <circle cx={peakX} cy={top} r="4" fill={color} stroke="var(--background)" strokeWidth="2" vectorEffect="non-scaling-stroke">
        <title>{"Ápice do desenho "+Math.floor(peak/60)+" h "+String(peak%60).padStart(2,"0")+" min após dose; NÃO é Tmax nem pico clínico medido"}</title>
      </circle>
    </g>;
  }
  if(w.observedAt?.length) {
    const y=(top+base)/2;
    return <g><line x1={minutes(w.observedAt[0])} x2={minutes(w.observedAt[w.observedAt.length-1])} y1={y} y2={y} {...stroke} strokeWidth="1" strokeDasharray="3 5"/>
      {w.observedAt.map(m=><g key={m}>{marker(minutes(m),y,color,"Avaliação do estudo · "+m/60+" h")}</g>)}</g>;
  }
  if(w.endRange && w.onsetRange) {
    // Each arch spans a time interval. Its height has no dose-response meaning.
    const arch = (start: number, end: number, crest: number) => {
      const a = minutes(start), b = minutes(end);
      const center = minutes(w.peakRange
        ? Math.max(start, Math.min(end, (w.peakRange[0] + w.peakRange[1]) / 2))
        : (start + end) / 2);
      return `M ${a} ${base} C ${a + (center-a)*.3} ${base} ${a + (center-a)*.55} ${crest} ${center} ${crest} C ${center+(b-center)*.45} ${crest} ${b - (b-center)*.3} ${base} ${b} ${base}`;
    };
    const [early, late] = w.onsetRange, [short, long] = w.endRange;
    const outer = arch(early, long, top);
    return <g data-clinical-interval="true" aria-label={w.label + " · intervalo de referência"}>
      <title>{w.detail + " O arco representa a janela temporal. A altura é ilustrativa."}</title>
      <path d={outer+" Z"} fill={color} opacity=".10"/>
      <path d={outer} {...stroke} strokeDasharray="4 3" opacity=".8"/>
      {short > late && <path d={arch(late, short, top+(base-top)*.20)} {...stroke}/>}
      {w.peakRange && <line x1={minutes(w.peakRange[0])} x2={minutes(w.peakRange[1])} y1={top-3} y2={top-3} {...stroke}><title>Intervalo de pico descrito na referência</title></line>}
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
  const [separate,setSeparate]=useState(true);
  const [endpoint,setEndpoint]=useState<Record<string,string>>({});
  const [viewMode,setViewMode]=useState<"curvas"|"faixas">("faixas");
  const groups=[...new Map(doses.map(d=>[keyOf(d),d])).values()];
  const labels=(d:EffectDose)=>{
    const chosen=d.windows.find(w=>w.label===endpoint[keyOf(d)]);
    if(chosen && (viewMode==="curvas"||chosen.schematic?.provenance!=="exemplo_visual"))return chosen;
    const personal=d.windows.find(w=>w.schematic?.provenance==="perfil_cadastrado");
    if(viewMode==="curvas")return personal??d.windows.find(w=>w.schematic)??d.windows[0];
    const reference=d.windows.find(w=>!w.schematic&&(w.onsetRange||w.observedAt));
    return reference??d.windows.find(w=>!w.schematic)??personal??d.windows.find(w=>isCommunity(w));
  };
  const shown=doses.filter(d=>!hidden.includes(keyOf(d))&&(!isolated||isolated===d.id));
  const fit=timelineFit(shown,isolated&&shown.length?shown[0].at:anchor,labels);
  const recent = shown.filter(d=>d.at>=anchor-24*60*MIN && d.at<=anchor);
  const clinicalFit = fit.end-fit.start>24*60*MIN && recent.length && !isolated && viewMode==="faixas"
    ? fitTimes(recent.flatMap(d=>[d.at, Math.min(anchor+8*60*MIN,d.at+(labels(d)?visualExtent(labels(d)!):0)*MIN)]),anchor) : fit;
  const range=manual??clinicalFit;
  const shownKeys=groups.filter(g=>shown.some(d=>keyOf(d)===keyOf(g))).map(keyOf);
  const cursor=hover??pinned??anchor;
  const n=shownKeys.length;
  const height=separate?Math.max(192,84*n+42):Math.max(192,Math.min(320,156+n*12));
  const x=(t:number)=>1000*(t-range.start)/(range.end-range.start);
  const onView=(r:TimeRange)=>{setHover(null);setManual(r);};
  const pick=(t:number)=>{setPinned(t);setHover(null);select(t);};
  return <section aria-label="Linha do tempo dos efeitos" className="mt-4 min-w-0 space-y-3 rounded-xl border bg-card p-3 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h2 className="text-xl font-semibold">Linha do tempo dos efeitos</h2><p className="mt-1 text-xs text-muted-foreground">{viewMode==="curvas"?"Traços pontilhados representam fases cadastradas, referências comunitárias ou exemplos visuais; a origem acompanha cada leitura.":"Cada arco acompanha uma tomada e seus intervalos de referência. Fases pessoais e referências comunitárias também podem aparecer como curvas identificadas."} A altura não mede a intensidade individual.</p></div>
      <div className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={viewMode==="curvas"} className="rounded border px-2 py-1.5 text-xs" onClick={()=>{setViewMode(viewMode==="curvas"?"faixas":"curvas");setEndpoint({});setManual(null);setHover(null);}}>
        {viewMode==="curvas"?"Ver janelas de referência":"Ver fases cadastradas e exemplos"}</button>
      <button type="button" aria-pressed={separate} className="flex items-center gap-1.5 rounded border px-2 py-1.5 text-xs" onClick={()=>setSeparate(!separate)}>
        {separate?<Layers size={14}/>:<Rows3 size={14}/>} {separate?"Sobrepor medicamentos":"Separar medicamentos"}</button></div>
    </div>
    <div className="flex flex-wrap gap-1.5">{groups.map(g=>{
      const k=keyOf(g),active=!hidden.includes(k);
      return <button key={k} type="button" aria-pressed={active} className={"inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs "+(active?"":"opacity-50 line-through")}
        onClick={()=>{setIsolated("");setManual(null);setHidden(active?[...hidden,k]:hidden.filter(i=>i!==k));}}>
        <i className="h-2.5 w-2.5 rounded-full" style={{background:g.color}}/>{g.name}</button>;
    })}</div>
    {doses.length>0&&<><TimeControls range={range} fit={fit} now={now} onView={onView} dayAnchor={anchor}/>
      <PlotSurface label="Horário da janela clínica" range={range} fit={fit} onView={onView} cursor={cursor} onHover={setHover} onPick={pick}
        className="curve-plot overflow-hidden rounded-xl border">
        <svg width="100%" height={height} viewBox={"0 0 1000 "+height} preserveAspectRatio="none" role="img" aria-label="Janelas de efeito por administração">
          {[0,.25,.5,.75,1].map(f=><line key={f} x1={1000*f} x2={1000*f} y2={height} stroke="var(--border)" strokeDasharray="2 4" vectorEffect="non-scaling-stroke"/>)}
          {shownKeys.map((k,i)=>{
            const group=shown.filter(d=>keyOf(d)===k),color=group[0].color;
            const base=separate?20+(i+1)*(height-36)/n:height-14-i*3;
            const top=separate?base-(height-36)/n*.72:23+i*(height*.47)/Math.max(1,n-1);
            const row=base-(base-top)*.5;
            return <g key={k} data-medication={group[0].name}>
              {separate&&<text x="8" y={top-3} fill={color} fontSize="12">{group[0].name}{group.some(d=>labels(d)?.pressureStudy) ? " · PAS média do estudo" : ""}</text>}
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
            onChange={e=>{const id=e.target.value,d=doses.find(x=>x.id===id);setIsolated(id);setManual(d?timelineFit([d],d.at,labels):null);setHover(null);}}>
            <option value="">Todas as tomadas</option>{doses.filter(d=>!hidden.includes(keyOf(d))).map(d=><option value={d.id} key={d.id}>{d.name} · {d.amount} · {stamp(d.at)}</option>)}</select></label>
        <span className="text-muted-foreground">Arraste para percorrer. Use a roda ou a pinça para ampliar.</span>
      </div></>}
    {shown.some(d=>labels(d)?.pressureStudy)&&<ClonidinePressureStudy/>}
    {shown.some(d=>d.windows.some(w=>w.label==="Analgesia · dose única"))&&<p className="text-xs text-muted-foreground"><strong>Metadona:</strong> a analgesia de dose única (4–8 h) difere da manutenção da abstinência com dose diária individualizada e estabilizada (objetivo de 24 h). O traço visual de 36 h não prediz eficácia de 10 mg, nem exclui depressão respiratória tardia.</p>}
    {shown.some(d=>Boolean(labels(d)?.schematic))&&<p className="text-xs font-medium text-muted-foreground" data-testid="schematic-disclaimer">Curvas pontilhadas representam fases cadastradas, referências comunitárias ou exemplos visuais, não parâmetros clínicos medidos. O ápice assinalado é gráfico; não estima Cmax, resposta individual nem segurança.</p>}
    {shown.some(d=>isCommunity(labels(d)))&&<p className="rounded-md border border-amber-500/40 bg-amber-500/5 p-2 text-xs" data-testid="community-reference-notice">Referência comunitária editorial: cronologia subjetiva para visualização, sem validação PK/PD individual. A dose não altera a altura desse desenho. A fonte e as limitações acompanham a leitura.</p>}
    {!shown.length?<p className="text-sm text-muted-foreground">{doses.length?"Selecione um medicamento para ver suas tomadas.":"Nenhuma tomada neste período."}</p>:<>
      <div className="flex flex-wrap items-center gap-2 border-t pt-3"><strong className="text-sm">Leitura em {stamp(cursor)}</strong>
        {pinned!==null&&<button type="button" className="text-xs text-primary underline" onClick={()=>{setPinned(null);setHover(null);if(onReset)onReset();else select(anchor);}}>Voltar à referência</button>}</div>
      <div className="grid gap-2 sm:grid-cols-2">{shownKeys.map(k=>{
        const group=shown.filter(d=>keyOf(d)===k).sort((a,b)=>b.at-a.at);
        const g=group[0],names=[...new Set(group.flatMap(d=>d.windows.map(w=>w.label)))];
        const windows=Array.from(new Map(group.flatMap(d=>d.windows.map(w=>[w.label,w] as const))).values());
        const active=group.filter(d=>{const w=labels(d),m=(cursor-d.at)/MIN;return w&&!w.observedAt&&m>=(w.onsetRange?.[0]??w.onset)&&m<=(w.endRange?.[1]??w.end??-1);});
        const primary=active[0]??group.find(d=>d.at<=cursor)??group[group.length-1];
        const discrepancy=durationDiscrepancy(primary.windows.find(w=>w.schematic?.provenance==="perfil_cadastrado")??null,primary.windows.find(w=>w.endRange));
        const window=labels(primary);
        const timeRange=(range:readonly number[])=>range.map(m=>clock(primary.at+m*MIN)).join("–");
        const read=(d:EffectDose)=>{const w=labels(d);return w?effectPhase(w,(cursor-d.at)/MIN):noWindow(d);};
        return <div key={k} className="min-w-0 rounded-md border px-3 py-2 text-xs" style={{borderLeft:"3px solid "+g.color}}>
          <div className="flex items-baseline justify-between gap-1"><strong>{g.name}</strong><span className="text-muted-foreground">{group.length} {group.length===1?"tomada":"tomadas"}</span></div>
          {names.length>1?<select aria-label={"Desfecho de "+g.name} value={labels(primary)?.label??""} onChange={e=>{setEndpoint(previous=>({...previous,[k]:e.target.value}));if(windows.find(w=>w.label===e.target.value)?.schematic?.provenance==="exemplo_visual")setViewMode("curvas");setManual(null);}}
            className="my-1 max-w-full rounded border bg-background">{names.map(s=><option key={s}>{s}</option>)}</select>:<p className="mt-1 font-medium">{names[0]??"Registro de administração"}</p>}
          <p>{clock(primary.at)} · {read(primary)}</p>
          {window?.schematic&&<p className="mt-1 font-medium">{curveOrigin(window)}</p>}
          {isCommunity(window)&&window&&<p className="mt-1 break-words text-muted-foreground">Fonte: {/^https?:\/\/\S+$/.test(window.source)?<a className="underline" href={window.source} target="_blank" rel="noreferrer">{/psychonautwiki/i.test(window.source)?"PsychonautWiki · cronologia editorial":"Fonte comunitária da cronologia"}</a>:window.source}</p>}
          {window?.onsetRange&&window.endRange&&<p className="mt-1 text-muted-foreground">Início {timeRange(window.onsetRange)} · término {timeRange(window.endRange)}</p>}
          
          {active.length>1&&<p className="mt-1 font-semibold">{active.length} janelas de referência coincidem neste horário.</p>}
          <details className="mt-1.5"><summary className="cursor-pointer text-primary">Tomadas e referências</summary>
            {discrepancy&&<p className="mt-1 text-sev-attention">{discrepancy}</p>}
            {group.map(d=><p key={d.id} className="mt-1">{stamp(d.at)} · {d.amount} · {read(d)}</p>)}
            {windows.map(w=><div key={w.label} className="mt-2 text-muted-foreground">{w.detail} {/^(https?):\/\//.test(w.source)?<a className="underline" href={w.source} target="_blank" rel="noreferrer">Fonte</a>:w.source}
              {w.otherSources?.map(s=><a className="ml-2 underline" key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.label}</a>)}</div>)}
          </details></div>;
      })}</div>
    </>}
  </section>;
}
