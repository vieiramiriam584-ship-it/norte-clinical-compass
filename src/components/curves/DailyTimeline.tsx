import {useEffect,useId,useMemo,useState,type ReactNode} from "react";
import {Activity,CalendarDays,Layers,SlidersHorizontal} from "lucide-react";
import type {AppData} from "@/lib/pharma/types";
import type {PdModel} from "@/lib/engine/curves";
import {lastEffectMinute} from "@/lib/engine/effect-window";
import {fitTimes,type TimeRange} from "@/lib/engine/chart-navigation";
import {buildDailyTimeline,dailyDoseContext,dailyPkReading,dailyEffectEnvelope,dailyEffectValue,dailyPkSum,dailyPkValue,dailyRange,documentedEffectMarkers,hasEffectCurve,isCommunityEffectWindow,previousCivilDay,timelineSamples,windowProfileValue,type DailyDose,type DailyTimelineSeries,type FixedTimelineReference} from "@/lib/engine/daily-timeline";
import {CLINICAL_ZONE,clinicalInput,parseClinicalInput} from "@/lib/engine/clinical-workbench";
import {Button} from "@/components/ui/button";
import {PlotSurface,TimeAxis,TimeControls,TimeMarker,clock,stamp} from "./TimeNavigation";

export type TimelineObservation={id:string;at:number;label:string;detail:string;kind:string};
type Mode="day"|"effects"|"pk"|"observations";
type Props={doseActions?:(dose:DailyDose)=>ReactNode;data:AppData;doses:DailyDose[];models:PdModel[];observations:TimelineObservation[];now:number;anchor:number;selectedTime:number|null;onSelectTime:(time:number|null)=>void;onGoToNow?:()=>void;colorFor:(id:string)=>string};
type TimelineTrace={key:string;series:DailyTimelineSeries;color:string;label:string;kind:"effects"|"pk";minor:boolean;value:(time:number)=>number|null};
const MIN=60000,H=60*MIN;
const quantity=(d:DailyDose)=>d.is_unknown_dose?"quantidade desconhecida":[d.amount,d.unit].filter(Boolean).join(" ");
const percent=(value:number|null)=>value===null?"—":value>0&&value<.01?"<1%":Math.round(value*100)+"%";
const spanLabel=(span:number)=>Number((span/H).toFixed(1)).toLocaleString("pt-BR")+" h";
function layerForSeries(series:DailyTimelineSeries,mode:Mode):Exclude<Mode,"day">{
 if(mode!=="day")return mode;
 return series.effects.some(e=>hasEffectCurve(e.window))?"effects":series.pk.length?"pk":"effects";
}
function availabilityLabel(series:DailyTimelineSeries,mode:Mode){
 const layer=layerForSeries(series,mode);
 if(layer==="observations")return "Registro";
 if(layer==="pk")return series.pk.length?"PK":"Sem PK";
 if(series.effects.some(e=>isCommunityEffectWindow(e.window)))return "Ref. comunitária";
 return series.effects.some(e=>hasEffectCurve(e.window))?"Fases":series.effects.some(e=>e.window)?"Tempos":"Registro";
}

function segments(times:number[],values:Array<number|null>,range:TimeRange,top:number,base:number,maximum:number){
 const groups:Array<Array<[number,number]>>=[];let group:Array<[number,number]>=[];
 for(let i=0;i<times.length;i++){
   const value=values[i];
   if(value===null||!Number.isFinite(value)){if(group.length)groups.push(group);group=[];continue;}
   group.push([1000*(times[i]-range.start)/(range.end-range.start),base-(base-top)*value/maximum]);
 }
 if(group.length)groups.push(group);
 return groups.filter(g=>g.length>1).map(g=>({
   line:g.map(([x,y],i)=>(i?"L":"M")+x.toFixed(3)+","+y.toFixed(3)).join(" "),
   area:g.map(([x,y],i)=>(i?"L":"M")+x.toFixed(3)+","+y.toFixed(3)).join(" ")+` L${g.at(-1)![0]},${base} L${g[0][0]},${base} Z`,
 }));
}
const elapsedLabel=(minutes:number)=>minutes<1?"menos de 1 min":minutes<60?Math.floor(minutes)+" min":Math.floor(minutes/60)+" h "+Math.floor(minutes%60)+" min";

/** Shared daily view. Curve style distinguishes past trajectory from future projection,
 * while scientific provenance is always stated separately. Nothing here calibrates risk. */
export function DailyTimeline({data,doses,models,observations,now,anchor,selectedTime,onSelectTime,onGoToNow,colorFor,doseActions}:Props){
 const id=useId().replace(/[^a-zA-Z0-9_-]/g,"");
 const [chosenMode,setChosenMode]=useState<Mode|null>(null);
 const [hours,setHours]=useState(24),[manual,setManual]=useState<TimeRange|null>(null);
 const [hidden,setHidden]=useState<string[]>([]),[hover,setHover]=useState<number|null>(null);
 const [illustrations,setIllustrations]=useState(false),[exploratoryPk,setExploratoryPk]=useState(false);
 const [individual,setIndividual]=useState(false),[compareYesterday,setCompareYesterday]=useState(false);
 const [normalization,setNormalization]=useState<"fixed"|"window">("fixed");
 const [references,setReferences]=useState<Record<string,string|FixedTimelineReference>>({}),[endpoints,setEndpoints]=useState<Record<string,string>>({});
 const [custom,setCustom]=useState(false),[customStart,setCustomStart]=useState(""),[customEnd,setCustomEnd]=useState(""),[rangeError,setRangeError]=useState("");
 const series=useMemo(()=>buildDailyTimeline(data,doses,models,{now,includeIllustrations:illustrations,exploratoryPk,references,effects:endpoints}),[data,doses,models,now,illustrations,exploratoryPk,references,endpoints]);
 useEffect(()=>{
   // Freeze an automatically selected graphical denominator while this view is open.
   // Backfilled/edited history must not silently renormalize every existing curve.
   const fresh=series.filter(s=>(references[s.key]===undefined||references[s.key]==="")&&s.reference?.source==="registro");
   if(fresh.length)setReferences(prior=>({...prior,...Object.fromEntries(fresh.map(s=>[s.key,{...s.reference!,label:s.reference!.amount+" "+s.reference!.unit+" · referência gráfica fixada nesta consulta"}]))}));
 },[series,references]);
 const hasEffects=series.some(s=>s.effects.some(e=>hasEffectCurve(e.window)));
 const mode=chosenMode??"day";
 const range=manual??dailyRange(anchor,hours),cursor=hover??selectedTime??anchor;
 const visible=useMemo(()=>series.filter(s=>!hidden.includes(s.key)),[series,hidden]);
 const inRange=(at:number)=>at>=range.start&&at<=range.end;
 const hiddenCount=series.length-visible.length;
 const latestRecorded=useMemo(()=>series.reduce<{series:DailyTimelineSeries;dose:DailyDose;at:number}|null>((latest,s)=>{
   const dose=s.doses.at(-1);if(!dose)return latest;
   const at=Date.parse(dose.at);return !latest||at>latest.at?{series:s,dose,at}:latest;
 },null),[series]);
 const fit=useMemo(()=>fitTimes(visible.flatMap(s=>{
   const recent=s.doses.filter(d=>Date.parse(d.at)>=anchor-72*H);
   return recent.map(d=>Date.parse(d.at)).concat(layerForSeries(s,mode)==="pk"?s.pk.filter(p=>p.at>=anchor-72*H||dailyPkValue(p,anchor)>.001).map(p=>p.at+((p.profile.tmaxMax??0)+4*(p.profile.halfLifeMax??0))*MIN):
     s.effects.filter(e=>e.window&&e.at>=anchor-72*H).map(e=>e.at+lastEffectMinute(e.window!)*MIN));
 }),anchor),[visible,mode,anchor]);
 const times=useMemo(()=>timelineSamples(range,now,visible,compareYesterday&&normalization==="fixed"),[range.start,range.end,now,visible,compareYesterday,normalization]);
 const traces=useMemo(()=>visible.flatMap<TimelineTrace>(s=>{
   const color=colorFor(s.substanceId);
   const layer=layerForSeries(s,mode),label=[s.name,s.route].filter(Boolean).join(" · ");
   if(layer==="effects"){
     if(!s.effects.some(e=>hasEffectCurve(e.window)))return [];
     const community=s.effects.some(e=>isCommunityEffectWindow(e.window));
     const group={key:s.key,series:s,color,label:label+(community?" · referência comunitária":" · fases de efeito"),kind:"effects" as const,minor:false,value:(t:number)=>dailyEffectEnvelope(s,t)};
     return [group,...(individual?s.effects.filter(e=>hasEffectCurve(e.window)).map(e=>({key:s.key+":"+e.dose.id,series:s,color,label:label+" · fases · "+clock(e.at),kind:"effects" as const,minor:true,value:(t:number)=>dailyEffectValue(e,t)})):[])];
   }
   if(layer!=="pk")return [];
   const aggregate=s.summed?[{key:s.key,series:s,color,label:label+" · PK",kind:"pk" as const,minor:false,value:(t:number)=>dailyPkSum(s,t)}]:[];
   return aggregate.concat((!s.summed||individual?s.pk:[]).map(p=>({key:s.key+":"+p.dose.id,series:s,color,label:label+" · PK · "+clock(p.at),kind:"pk" as const,minor:s.summed,value:(t:number)=>dailyPkValue(p,t)})));
 }),[visible,mode,individual,colorFor]);
 const previousTimes=useMemo(()=>compareYesterday&&normalization==="fixed"?times.map(previousCivilDay):[],[times,compareYesterday,normalization]);
 const plotted=useMemo(()=>traces.map(trace=>{
   const values=times.map(trace.value);
   const maximum=Math.max(0,...values.filter((v):v is number=>v!==null));
   const firstRecorded=Date.parse(trace.series.doses[0].at);
   const previous=!trace.minor?previousTimes.map(at=>at===null||at<firstRecorded?null:trace.value(at)):[];
   return {...trace,maximum,previous,values:trace.kind==="pk"&&normalization==="window"?values.map(v=>windowProfileValue(v,maximum)):values};
 }),[traces,times,mode,normalization,previousTimes]);
 const gradientId=(key:string)=>id+"g"+plotted.findIndex(p=>p.key===key);
 const ymax=Math.ceil(plotted.reduce((largest,p)=>[...p.values,...p.previous].reduce<number>((peak,value)=>value===null?peak:Math.max(peak,value),largest),1)*4)/4;
 const yTicks=ymax>1?[0,1,ymax]:[0,.5,1];
 const chartHeight=292,top=18,base=258;
 const nowX=Math.max(0,Math.min(1000,1000*(now-range.start)/(range.end-range.start)));
 const events=visible.flatMap((s,index)=>s.doses.filter(d=>inRange(Date.parse(d.at))).map(d=>({dose:d,series:s,index})));
 const [inspectedId,setInspectedId]=useState("");
 const inspect=(dose:DailyDose)=>{setInspectedId(dose.id);setHover(null);onSelectTime(Date.parse(dose.at));};
 const inspected=visible.flatMap((s,index)=>s.doses.filter(d=>d.id===inspectedId).map(dose=>({dose,series:s,index}))).at(0);
 const effectTrace=inspected?.series.effects.find(trace=>trace.dose.id===inspectedId);
 const effect=effectTrace?.window;
 const exposure=inspected?.series.pk.find(trace=>trace.dose.id===inspectedId);
 const showEffect=inspected&&layerForSeries(inspected.series,mode)==="effects";
 const source=showEffect?effect?.source:exposure?.profile.modelSource||exposure?.profile.source;
 const noted=observations.filter(o=>Number.isFinite(o.at)&&o.at<=now&&inRange(o.at));
 const projection=range.end>now;
 const changeView=(view:TimeRange)=>{setManual(view);setHover(null);};
 const pick=(time:number)=>{setHover(null);onSelectTime(time);};
 const goToNow=()=>{setHours(24);setHover(null);if(onGoToNow){setManual(null);onGoToNow();}else{setManual(dailyRange(now,24));onSelectTime(now);}};
 const revealLatest=()=>{if(!latestRecorded)return;setHidden(prior=>prior.filter(key=>key!==latestRecorded.series.key));setManual(dailyRange(latestRecorded.at,hours));setHover(null);onSelectTime(latestRecorded.at);};
 const selectHours=(next:number)=>{setHours(next);setManual(null);setRangeError("");setCustom(false);setHover(null);};
 const customApply=()=>{
   const startValue=parseClinicalInput(customStart),endValue=parseClinicalInput(customEnd),start=startValue===null?NaN:Date.parse(startValue),end=endValue===null?NaN:Date.parse(endValue);
   if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start<15*MIN){setRangeError("Informe início e fim válidos, com pelo menos 15 minutos.");return;}
   setRangeError("");changeView({start,end});setCustom(false);
 };

 return <section className="mb-5 min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-sm" aria-label="Linha do tempo diária">
   <header className="space-y-3 px-3 pb-3 pt-4 sm:px-5">
     <div className="flex items-start justify-between gap-3">
       <div><p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"><Activity size={13}/>Seu dia em curvas</p>
         <h2 className="text-lg font-semibold sm:text-xl">{new Date(anchor).toLocaleDateString("pt-BR",{timeZone:CLINICAL_ZONE,day:"numeric",month:"long"})}</h2>
       </div>
       <Button size="sm" variant="outline" onClick={goToNow}>Agora {clock(now)}</Button>
     </div>
     <div className="grid grid-cols-4 gap-1 rounded-xl bg-muted/60 p-1" aria-label="Camada da linha do tempo">
       {([["day","Dia"],["effects","Efeitos"],["pk","Exposição PK"],["observations","Observações"]] as const).map(([value,label])=><button type="button" key={value} aria-pressed={mode===value}
         className={"min-h-10 rounded-lg px-1 text-xs font-semibold transition sm:text-sm "+(mode===value?"bg-background text-foreground shadow-sm":"text-muted-foreground hover:text-foreground")}
         onClick={()=>{setChosenMode(value);setHover(null);}}>{label}</button>)}
     </div>
     <div className="flex flex-wrap items-center gap-1.5" aria-label="Janela diária">
       {[6,12,24,48,72].map(value=><button type="button" key={value} aria-pressed={!manual&&hours===value} onClick={()=>selectHours(value)}
         className={"min-h-8 rounded-lg border px-2.5 text-xs font-medium "+(!manual&&hours===value?"border-primary/40 bg-primary/10 text-primary":"border-transparent text-muted-foreground hover:bg-muted")}>{value} h</button>)}
       <button type="button" aria-expanded={custom} className="ml-auto flex min-h-8 items-center gap-1 rounded-lg border px-2 text-xs" onClick={()=>{setCustom(!custom);setCustomStart(clinicalInput(range.start));setCustomEnd(clinicalInput(range.end));}}><CalendarDays size={13}/>Personalizar</button>
     </div>
     {custom&&<div className="grid gap-2 rounded-xl border bg-muted/20 p-3 sm:grid-cols-2">
       <label className="text-xs">Início<input aria-label="Início da janela" type="datetime-local" className="mt-1 min-h-10 w-full rounded border bg-background px-2" value={customStart} onChange={e=>setCustomStart(e.target.value)}/></label>
       <label className="text-xs">Fim<input aria-label="Fim da janela" type="datetime-local" className="mt-1 min-h-10 w-full rounded border bg-background px-2" value={customEnd} onChange={e=>setCustomEnd(e.target.value)}/></label>
       {rangeError&&<p role="alert" className="text-xs text-destructive sm:col-span-2">{rangeError}</p>}
       <Button size="sm" onClick={customApply}>Aplicar janela</Button>
     </div>}
     <div className="flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap" aria-label="Selecionar séries">{series.map(s=><button type="button" key={s.key} aria-pressed={!hidden.includes(s.key)}
       onClick={()=>setHidden(hidden.includes(s.key)?hidden.filter(k=>k!==s.key):[...hidden,s.key])}
       className={"inline-flex min-h-8 max-w-full shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs "+(hidden.includes(s.key)?"opacity-45":"bg-background")}
       title={[s.name,s.formulation,s.route].filter(Boolean).join(" · ")}><span className="size-2.5 shrink-0 rounded-full" style={{background:colorFor(s.substanceId)}}/><span className="truncate">{s.name}</span><span className="rounded bg-muted px-1.5 text-[10px] text-muted-foreground">{s.route||"via não informada"} · {availabilityLabel(s,mode)}</span><span className="text-muted-foreground">{s.doses.filter(d=>inRange(Date.parse(d.at))).length}</span></button>)}</div>
     {hiddenCount>0&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-2.5 py-2 text-xs"><span>{hiddenCount} série(s) oculta(s) pela seleção.</span><button type="button" className="font-medium text-primary underline" onClick={()=>setHidden([])}>Mostrar todas as séries</button></div>}
     {latestRecorded&&!inRange(latestRecorded.at)&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs"><span>A última tomada está fora desta janela: {latestRecorded.series.name} · {stamp(latestRecorded.at)}.</span><button type="button" className="font-medium text-primary underline" onClick={revealLatest}>Ir à última tomada</button></div>}
     {mode==="pk"&&!hasEffects&&<p className="text-xs text-muted-foreground">Mostrando PK estimada: as fases completas de efeitos ainda não estão disponíveis. As janelas clínicas documentadas estão na aba Efeitos.</p>}
     <p className="text-xs leading-relaxed text-muted-foreground">{mode==="day"?"Cada série mostra suas fases de efeito ou, quando indisponíveis, uma trajetória PK compatível. A legenda identifica o tipo. Índices de substâncias ou camadas diferentes não são somados nem comparados como potência.":mode==="effects"?"Continuidade temporal de efeitos: a altura é um índice visual das fases. Redoses não são somadas como resposta clínica.":mode==="pk"?normalization==="fixed"?"Trajetórias PK estimadas. Referências fixas, hipóteses e tomadas permanecem identificadas; a escala pode ultrapassar 100%.":"Perfil de cada traço nesta janela: máximo = 100%, sem subtrair o mínimo. Amplitudes não são comparáveis entre dias.":"Observações no horário em que ocorreram. Relatos e medidas não ajustam automaticamente uma curva farmacológica."}</p>
     {(mode==="effects"||mode==="day")&&visible.some(s=>s.effects.some(e=>e.illustrative))&&<p className="rounded-lg border border-chart-2/40 bg-chart-2/5 p-2 text-xs">Inclui fases configuradas sem fonte ou desenhos ilustrativos. Confira a origem de cada série: a forma visual não estabelece duração ou intensidade clínica individual.</p>}
     {(mode==="effects"||mode==="day")&&visible.some(s=>s.effects.some(e=>isCommunityEffectWindow(e.window)))&&<p className="rounded-lg border bg-muted/25 p-2 text-xs">Referência comunitária: tempos editoriais, sem estimativa PK ou intensidade clínica. Confira a origem no cartão; fases pessoais completas têm prioridade.</p>}
   </header>

   {mode!=="observations"&&<>
     <div className="relative"><PlotSurface label="Explorar a linha do tempo diária" range={range} fit={fit} onView={changeView} cursor={cursor} onHover={setHover} onPick={pick} insetLeft={40} insetRight={12}
       className="mx-2 overflow-hidden rounded-xl border bg-background sm:mx-4">
       <div data-timeline-content className="relative ml-10 mr-3" style={{height:chartHeight}}>
         {projection&&<div aria-hidden="true" className="pointer-events-none absolute inset-y-0 bg-muted/40" style={{left:nowX/10+"%",right:0}}/>}
         <svg width="100%" height={chartHeight} viewBox={`0 0 1000 ${chartHeight}`} preserveAspectRatio="none" role="img" aria-label={mode==="day"?"Perfis temporais do dia · índice relativo por série":mode==="effects"?"Curvas conjuntas de fases dos efeitos":"Curvas conjuntas de exposição relativa PK"}>
           <defs><clipPath id={id+"past"}><rect x="0" y="0" width={nowX} height={chartHeight}/></clipPath><clipPath id={id+"future"}><rect x={nowX} y="0" width={1000-nowX} height={chartHeight}/></clipPath>
             {plotted.map(p=><linearGradient key={p.key} id={gradientId(p.key)} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={p.color} stopOpacity={p.minor ? .12 : .30}/><stop offset="100%" stopColor={p.color} stopOpacity={p.minor ? .02 : .05}/></linearGradient>)}
           </defs>
           {[0,.25,.5,.75,1].map(f=><line key={"v"+f} x1={1000*f} x2={1000*f} y1={top} y2={base} stroke="var(--border)" strokeOpacity=".5" vectorEffect="non-scaling-stroke"/>)}
           {[0,.5,1].map(f=><line key={"h"+f} x2="1000" y1={base-(base-top)*f} y2={base-(base-top)*f} stroke="var(--border)" strokeOpacity=".7" strokeDasharray={f?"2 6":undefined} vectorEffect="non-scaling-stroke"/>)}
           {ymax>1&&<line data-testid="fixed-reference-line" x2="1000" y1={base-(base-top)/ymax} y2={base-(base-top)/ymax} stroke="var(--muted-foreground)" strokeDasharray="5 5" strokeOpacity=".55" vectorEffect="non-scaling-stroke"/>}
           {plotted.map(p=>{
             const paths=segments(times,p.values,range,top,base,ymax);
             return <g key={p.key} data-series={p.key} data-curve-layer={p.kind}><title>{p.label}</title>{paths.map((path,index)=><g key={index}>
               <path d={path.area} fill={`url(#${gradientId(p.key)})`}/>
               <path data-timeline-part="past" d={path.line} clipPath={`url(#${id}past)`} fill="none" stroke={p.color} strokeWidth={p.minor?1.1:3} strokeOpacity={p.minor ? .38 : 1} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
               <path data-timeline-part="projection" d={path.line} clipPath={`url(#${id}future)`} fill="none" stroke={p.color} strokeWidth={p.minor?1:2.7} strokeOpacity={p.minor ? .28 : .8} strokeDasharray="7 6" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
             </g>)}</g>;
           })}
           {compareYesterday&&normalization==="fixed"&&plotted.filter(p=>!p.minor).map(p=>segments(times,p.previous,range,top,base,ymax).map((path,index)=><path key={p.key+":"+index} data-timeline-part="yesterday" d={path.line} fill="none" stroke={p.color} strokeWidth="1.4" strokeDasharray="2 5" strokeOpacity=".45" vectorEffect="non-scaling-stroke"/>))}
         </svg>

         <TimeMarker range={range} t={now} label={"Agora "+clock(now)}/>
         {Math.abs(cursor-now)>30000&&<TimeMarker range={range} t={cursor}/>}
       </div>
       {yTicks.map(value=><span key={value} aria-hidden="true" className="pointer-events-none absolute left-1 w-8 text-right text-[10px] tabular-nums text-muted-foreground" style={{top:base-(base-top)*value/ymax-7}}>{Math.round(value*100)}{mode==="pk"?"%":""}</span>)}
       {!plotted.length&&<div className="pointer-events-none absolute inset-x-14 top-16 rounded-xl bg-background/95 p-3 text-center text-sm text-muted-foreground">{visible.length?mode==="pk"?"Sem perfil PK compatível para estas exposições.":"Sem fases completas para uma curva. Confira abaixo as janelas documentadas e os registros.":series.length?"Selecione uma série acima.":"Nenhuma tomada disponível para esta linha do tempo."}</div>}
     </PlotSurface>
     <div className="pointer-events-none absolute inset-y-0 left-12 right-5 sm:left-14 sm:right-7">
       {events.map(({dose,series:s,index})=><button key={dose.id} type="button" data-dose-marker={dose.id}
         aria-label={"Inspecionar "+s.name+" · "+stamp(Date.parse(dose.at))+" · "+quantity(dose)} aria-pressed={inspectedId===dose.id}
         onClick={()=>inspect(dose)} className="pointer-events-auto absolute grid size-6 -translate-x-1/2 place-items-center rounded-full focus-visible:ring-2"
         style={{left:100*(Date.parse(dose.at)-range.start)/(range.end-range.start)+"%",bottom:13+(index%3)*6}}>
         <span className={"size-3 rounded-full border-2 border-background "+(inspectedId===dose.id?"ring-2 ring-foreground":"")} style={{background:colorFor(s.substanceId)}}/>
       </button>)}
     </div></div>
     <div className="ml-12 mr-5 sm:ml-14 sm:mr-7"><TimeAxis range={range}/></div>
     <div className="flex flex-wrap justify-between gap-1 px-3 pb-2 pt-1 text-[10px] text-muted-foreground sm:px-5"><span>{mode==="pk"?"Índice relativo PK":"Escala gráfica normalizada (100 = topo, não intensidade clínica)"} · ● tomada registrada · linha contínua até agora</span><span>– – Projeção a partir das tomadas registradas</span></div>
   </>}

   <div className="space-y-3 px-3 pb-4 sm:px-5">
     {mode!=="observations"&&events.length>0&&<label className="flex flex-wrap items-center gap-2 text-sm">Inspecionar tomada
       <select value={inspected?.dose.id??""} onChange={e=>{const hit=events.find(x=>x.dose.id===e.target.value);if(hit)inspect(hit.dose);else setInspectedId("");}} className="max-w-full rounded border bg-background p-2">
         <option value="">Escolher na janela</option>{inspected&&!events.some(e=>e.dose.id===inspectedId)&&<option value={inspectedId}>{stamp(Date.parse(inspected.dose.at))} · {inspected.series.name} · fora da janela</option>}{events.map(({dose,series:s})=><option key={dose.id} value={dose.id}>{stamp(Date.parse(dose.at))} · {s.name} · {quantity(dose)} · {dose.route} · {dose.formulation}</option>)}
       </select></label>}
     {inspected&&mode!=="observations"&&<section key={inspectedId} aria-label="Detalhes da tomada" className="space-y-2 rounded-xl border bg-card p-3 text-sm">
       <strong>{inspected.series.name} · {quantity(inspected.dose)} · {stamp(Date.parse(inspected.dose.at))}</strong>
       <p>{[inspected.dose.route,inspected.dose.formulation].filter(Boolean).join(" · ")}</p>
       <p className="text-xs text-muted-foreground">Horário consultado: {stamp(cursor)} · {cursor<Date.parse(inspected.dose.at)?"anterior à administração":elapsedLabel((cursor-Date.parse(inspected.dose.at))/MIN)+" após esta administração"}</p>
       <p>{showEffect?(effect?.label??"Somente registro da administração"):(exposure?exposure.kind==="proxy"?"Aproximação temporal PK":"Modelo PK":"PK indisponível")}</p>
       {showEffect&&effect&&<p className="text-xs">{effect.detail}</p>}
       {source&&<p className="break-words text-xs">Origem · {/^https?:\/\/\S+$/.test(source)?<a href={source} target="_blank" rel="noreferrer" className="underline">{source}</a>:source}</p>}
       {(!exposure||!effect)&&inspected.series.warnings.length>0&&<details><summary>Limitações desta série</summary>{inspected.series.warnings.map(w=><p key={w} className="mt-1 text-xs">{w}</p>)}</details>}
       {!exposure&&effectTrace?.pkIssue&&<p className="text-xs">PK desta tomada · {effectTrace.pkIssue}</p>}
       <Button size="sm" variant="outline" onClick={()=>{
         const current=Date.parse(inspected.dose.at);
         const near=inspected.series.doses.filter(d=>Math.abs(Date.parse(d.at)-current)<=2*H);
         const extent=near.flatMap(d=>{
           const at=Date.parse(d.at),window=inspected.series.effects.find(e=>e.dose.id===d.id)?.window;
           return [at,at+(window?lastEffectMinute(window):60)*MIN];
         });
         changeView(fitTimes(extent,current));
       }}>Ampliar este intervalo</Button>
       {doseActions?.(inspected.dose)}
     </section>}

     <TimeControls range={range} fit={fit} onView={changeView} now={now}/>
     <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground"><span>Arraste para navegar · pinça ou roda para ampliar · toque para fixar</span><span>{spanLabel(range.end-range.start)} · São Paulo (America/Sao_Paulo)</span></div>
     {mode!=="observations"&&visible.some(s=>s.effects.some(e=>e.window&&!hasEffectCurve(e.window)))&&<div className="space-y-2 rounded-xl border bg-muted/20 p-3" aria-label="Janelas clínicas documentadas">
       <h3 className="text-xs font-semibold">{mode==="pk"?"Referências de efeito · separadas da curva PK":"Janelas documentadas · sem intensidade ou pico inventados"}</h3>
       <p className="text-[10px] text-muted-foreground">Marcadores separados de início, instante do máximo e término, quando documentados. Faixa de horário do máximo não significa platô; pontos de estudo são somente avaliações.</p>
       {visible.map(s=>{
         const partial=s.effects.filter(e=>e.window&&!hasEffectCurve(e.window)&&e.at<=range.end&&(e.at+lastEffectMinute(e.window!)*MIN>=range.start||e.window!.end===null));
         if(!partial.length)return null;
         return <div key={s.key}><div className="mb-1 flex flex-wrap justify-between gap-2 text-[11px]"><strong style={{color:colorFor(s.substanceId)}}>{s.name} · {s.route||"via não informada"}</strong><span className="truncate text-muted-foreground">{partial.at(-1)?.window?.label}</span></div>
           <div className="relative h-5 overflow-hidden rounded bg-background" role="img" aria-label={"Intervalos documentados de "+s.name}>
             {partial.flatMap(e=>documentedEffectMarkers(e.window!).map((marker,index)=>{const start=e.at+marker.start*MIN,end=e.at+marker.end*MIN;
               return <span key={e.dose.id+":"+index} data-reference-marker={marker.kind} className="absolute top-1 h-3 rounded" style={{left:100*(start-range.start)/(range.end-range.start)+"%",width:Math.max(0,100*(end-start)/(range.end-range.start))+"%",minWidth:3,background:colorFor(s.substanceId),opacity:marker.kind==="peak"?.75:.4}} title={marker.label+" · "+e.window!.label+" · "+e.window!.detail}/>;}))}
           </div></div>;
       })}
     </div>}
     <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"><h3 className="text-sm font-semibold">{Math.abs(cursor-now)<30000?"Agora":"No horário selecionado"} · {stamp(cursor)}</h3>{Math.abs(cursor-now)>=30000&&<button type="button" className="text-xs text-primary underline" onClick={goToNow}>Voltar a agora</button>}</div>
     <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{visible.map(s=>{
       const before=previousCivilDay(cursor),layer=layerForSeries(s,mode);
       const context=layer==="observations"?null:dailyDoseContext(s,cursor,layer);
       const last=context?.dose??[...s.doses].reverse().find(d=>Date.parse(d.at)<=cursor);
       const previous=before===null||layer!=="pk"?null:dailyPkReading(s,before);
       const fixedReading=layer==="pk"?dailyPkReading(s,cursor):null;
       const pastKeys=new Set(s.pk.filter(p=>p.at<=cursor).map(p=>s.key+":"+p.dose.id));
       const displayed=plotted.filter(p=>p.series.key===s.key&&!p.minor&&(s.summed||pastKeys.has(p.key))).map(p=>windowProfileValue(p.value(cursor),p.maximum)).filter((v):v is number=>v!==null&&Number.isFinite(v));
       const reading=fixedReading===null?null:normalization==="window"?(displayed.length?Math.max(...displayed):null):fixedReading;
       const partial=Boolean(context&&context.modeledCount<context.recordedCount);
       const effectCurve=s.effects.some(e=>hasEffectCurve(e.window)),partialEffect=s.effects.some(e=>e.window&&!hasEffectCurve(e.window));
       const community=s.effects.find(e=>isCommunityEffectWindow(e.window))?.window;
       const curveMissing=layer==="pk"?!s.pk.length:layer==="effects"&&!effectCurve;
       const profileLink=data.substances.some(sub=>sub.id===s.substanceId)?"/substancias/"+encodeURIComponent(s.substanceId):"/exposicoes";
       return <article key={s.key} className="min-w-0 rounded-xl border bg-background p-3" style={{borderTopColor:colorFor(s.substanceId),borderTopWidth:3}}>
         <div className="flex items-start justify-between gap-2"><h4 className="text-sm font-semibold">{s.name}</h4>{layer==="pk"&&<div className="shrink-0 text-right"><span className="block text-lg font-semibold tabular-nums" data-testid="series-pk-reading">{percent(reading)}</span><span className="block text-[10px] text-muted-foreground">{normalization==="window"?"máx. na janela":s.summed?"soma da série":s.pk.length>1?"maior traço":"índice PK"}</span></div>}</div>
         <p className="text-[10px] text-muted-foreground">{[s.formulation,s.route].filter(Boolean).join(" · ")||"Apresentação e via não informadas"}</p>
         <p className="mt-1 text-[11px] text-muted-foreground">{layer==="pk"?!s.pk.length?"Tomada registrada · PK não calculada":s.summed?s.exploratory?"Soma PK estimada · hipótese linear":"Soma PK com superposição documentada":s.pk.length>1?"Maior contribuição individual · sem soma":"Índice PK da tomada":layer==="effects"?!effectCurve?partialEffect?"Referências temporais · intensidade indeterminada":"Tomada registrada · fases não calculadas":community?"Referência comunitária · índice temporal visual":"Envelope temporal de fases · não magnitude clínica":"Observações independentes do modelo"}{normalization==="window"&&layer==="pk"&&s.pk.length?" · % do máximo nesta janela":""}</p>
         {layer==="effects"&&community&&<div className="mt-2 space-y-1 text-[11px]">
           <div className="flex flex-wrap gap-x-3 gap-y-1">{/^https?:\/\/\S+$/.test(community.source)?<a className="text-primary underline" href={community.source} target="_blank" rel="noreferrer">{/psychonautwiki/i.test(community.source)?"Fonte: PsychonautWiki/Journal":"Fonte comunitária"}</a>:<span className="break-words text-muted-foreground">Fonte: {community.source}</span>}<a className="text-primary underline" href={profileLink}>Editar fases pessoais</a></div>
           <details><summary className="cursor-pointer text-muted-foreground">Tempos e limites desta referência</summary><p className="mt-1 break-words text-muted-foreground">{community.detail}</p>{community.schematic?.explanation&&<p className="mt-1 text-muted-foreground">{community.schematic.explanation}</p>}{community.otherSources?.filter(source=>/^https?:\/\/\S+$/.test(source.url)).map(source=><a key={source.url} className="mt-1 block text-primary underline" href={source.url} target="_blank" rel="noreferrer">{source.label}</a>)}</details>
         </div>}
         {curveMissing&&<div className="mt-2 space-y-2 rounded-lg bg-muted/40 p-2 text-[11px]" aria-label={"Disponibilidade de "+s.name+" · "+s.route}>
           <p>{layer==="pk"?(s.warnings[0]||"Sem perfil PK compatível com a via e a apresentação registradas."):partialEffect?"Os horários documentados estão na régua de referências acima; eles não definem uma curva contínua.":s.pk.length?"As fases de efeito desta apresentação ainda não estão completas.":s.warnings[0]||"As fases de efeito desta apresentação ainda não estão completas."}</p>
           <div className="flex flex-wrap gap-x-3 gap-y-1">
             {layer==="pk"&&(effectCurve||partialEffect)&&<button type="button" className="font-medium text-primary underline" onClick={()=>{setChosenMode("effects");setHover(null);}}>{effectCurve?"Ver curva de efeitos":"Ver tempos documentados"}</button>}
             {layer==="effects"&&!!s.pk.length&&<button type="button" className="font-medium text-primary underline" onClick={()=>{setChosenMode("pk");setHover(null);}}>Ver exposição PK</button>}
             <a className="font-medium text-primary underline" href={profileLink}>{profileLink==="/exposicoes"?"Revisar exposição":"Revisar perfil de curva"}</a>
           </div>
         </div>}
         {layer==="pk"&&reading!==null&&<p className="mt-1 text-[11px] text-muted-foreground">{normalization==="window"?"Normalização de cada traço na janela; não é o pico desta administração.":s.reference?"100% = pico da referência gráfica: "+s.reference.label+".":"100% = pico do modelo individual; sem escala de dose."} Não mede efeito clínico.</p>}
         {layer==="effects"&&<p className="mt-1 text-xs font-medium">Intensidade clínica não estimável pela altura da curva.</p>}
         {partial&&context&&<p className="mt-2 rounded border bg-muted/25 p-1.5 text-[11px]">Cobertura parcial: {context.modeledCount} de {context.recordedCount} tomadas com {layer==="pk"?"perfil PK":"cronologia"} até o cursor. Ausência de modelo não significa ausência de efeito.</p>}
         <div className="mt-3 border-t pt-2 text-[11px]" aria-label="Última tomada no horário consultado">
           <p className="font-semibold">{last?"Última tomada · "+quantity(last)+" · "+stamp(Date.parse(last.at)):"Sem tomada registrada até este instante."}</p>
           {context?.elapsed!=null&&<p className="mt-1 text-muted-foreground">{elapsedLabel(context.elapsed)} desde esta tomada · {stamp(cursor)}</p>}
           {context?.dose&&<p className="mt-1">Fase desta tomada: {context.phase??"não estimável com os dados desta administração"}</p>}
           {last&&doseActions&&<details className="mt-2"><summary className="cursor-pointer font-medium text-primary">Corrigir tomada e revisar parâmetros</summary><div className="mt-2">{doseActions(last)}</div></details>}
         </div>
         {layer==="pk"&&compareYesterday&&normalization==="fixed"&&<p className="mt-1 text-[11px] text-muted-foreground">Ontem neste horário: {previous!==null?percent(previous):"sem índice comparável"} · mesmo operador gráfico.</p>}
         {s.pk.length>1&&!s.summed&&layer==="pk"&&<details className="mt-2 text-[11px]"><summary>Contribuições das tomadas</summary>{s.pk.filter(p=>p.at<=cursor).slice(-8).reverse().map(p=><p key={p.dose.id} className="mt-1">{stamp(p.at)} · {quantity(p.dose)} · {percent(dailyPkValue(p,cursor))} do índice PK {p.scaled?"de referência":"do próprio traço"}</p>)}</details>}
       </article>;
     })}</div>

     <div className="rounded-xl border bg-muted/15 p-3" aria-label="Observações registradas">
       <div className="mb-2 flex items-center justify-between text-xs"><h3 className="font-semibold">Observações no período</h3><span className="text-muted-foreground">{noted.length} registro(s)</span></div>
       {noted.length?<div className={mode==="observations"?"grid gap-2 sm:grid-cols-2":"flex gap-2 overflow-x-auto pb-1"}>{noted.slice(0,mode==="observations"?80:10).map(note=><button type="button" key={note.id} onClick={()=>pick(note.at)} className={"rounded-lg border bg-background p-2 text-left text-xs "+(mode==="observations"?"":"min-w-44 max-w-64 shrink-0")}>
         <span className="mb-1 block text-[10px] font-medium text-muted-foreground">◆ {stamp(note.at)} · {note.kind}</span><strong>{note.label}</strong><span className={"mt-1 block text-muted-foreground "+(mode==="observations"?"":"line-clamp-2")}>{note.detail}</span>
       </button>)}</div>:<p className="text-xs text-muted-foreground">Sem observações registradas nesta janela. Ausência de registro não significa ausência de sintomas.</p>}
     </div>

     <details className="rounded-xl border p-3">
       <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-medium"><SlidersHorizontal size={14}/>Comparação, referências e modelos</summary>
       <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
         <label className="flex items-center gap-2"><input type="checkbox" checked={individual} onChange={e=>setIndividual(e.target.checked)}/><Layers size={14}/>Mostrar contribuições por tomada</label>
         <label className="flex items-center gap-2"><input type="checkbox" checked={compareYesterday} disabled={normalization==="window"} onChange={e=>setCompareYesterday(e.target.checked)}/>Comparar com ontem no mesmo horário</label>
         <label className="flex items-center gap-2"><input type="checkbox" checked={illustrations} onChange={e=>setIllustrations(e.target.checked)}/>Incluir modelos ilustrativos de efeitos</label>
         <label className="flex items-center gap-2"><input type="checkbox" checked={exploratoryPk} onChange={e=>setExploratoryPk(e.target.checked)}/>Soma PK estimada · hipótese linear</label>
         <label className="space-y-1">Escala PK<select aria-label="Escala PK" className="min-h-9 w-full rounded border bg-background px-2" value={normalization} onChange={e=>{setNormalization(e.target.value as "fixed"|"window");if(e.target.value==="window")setCompareYesterday(false);}}><option value="fixed">Referência fixa · permite mais de 100%</option><option value="window">Perfil da janela · máximo 100%</option></select></label>
         <p className="text-[11px] leading-relaxed text-muted-foreground">A soma exploratória assume proporcionalidade entre dose e índice e superposição linear; não estima concentração real ou soma de efeitos. O pico de referência não é recalculado ao mover ou ampliar a janela.</p>
       </div>
       {visible.map(s=><div key={s.key} className="mt-3 border-t pt-3 text-xs">
         <p className="font-semibold">{s.name} · {s.formulation||"apresentação não informada"} · {s.route||"via não informada"}</p>
         <div className="mt-2 grid gap-2 sm:grid-cols-2">
           <label>Referência do índice PK<select aria-label={"Referência PK de "+s.name} className="mt-1 min-h-9 w-full rounded border bg-background px-2" value={typeof references[s.key]==="object"?(references[s.key] as FixedTimelineReference).doseId??"perfil":references[s.key] as string??""} onChange={e=>{const selected=s.referenceChoices.find(r=>r.doseId===e.target.value);setReferences({...references,[s.key]:selected?{...selected,label:selected.amount+" "+selected.unit+" · referência gráfica selecionada"}:e.target.value});}}>
             <option value="">Do perfil; na ausência, primeira dose registrada</option><option value="perfil">Referência do perfil</option>{s.referenceChoices.map(r=><option key={r.doseId} value={r.doseId}>{r.label}</option>)}
           </select></label>
           <label>Desfecho / fases de efeito<select aria-label={"Efeito de "+s.name} className="mt-1 min-h-9 w-full rounded border bg-background px-2" value={endpoints[s.key]??""} onChange={e=>setEndpoints({...endpoints,[s.key]:e.target.value})}>
             <option value="">Melhor cronologia disponível</option>{[...new Set(s.effects.flatMap(e=>e.choices.filter(w=>illustrations||w.schematic?.provenance!=="exemplo_visual").map(w=>w.label)))].map(label=><option key={label}>{label}</option>)}
           </select></label>
         </div>
         <p className="mt-2 text-muted-foreground">{s.reference?"100% = pico modelado de "+s.reference.label+" para esta substância, apresentação e via.":"Sem escala de dose aplicada: cada tomada mostra somente seu formato temporal normalizado."}</p>
         {s.doses[0].product_snapshot&&<p className="mt-1 text-[11px] text-muted-foreground">Grupo da mesma versão histórica do produto; versões de teor ou liberação diferentes permanecem separadas.</p>}
         {s.warnings.map(w=><p className="mt-1 text-[11px] text-muted-foreground" key={w}>{w}</p>)}
         {[...new Set(s.effects.map(e=>e.window?.source).filter(Boolean)),...new Set(s.pk.map(p=>p.profile.modelSource||p.profile.source).filter(Boolean))].slice(0,5).map(source=><p key={source} className="mt-1 break-words text-[11px] text-muted-foreground">Fonte: {source?.startsWith("https://")?<a href={source} target="_blank" rel="noreferrer" className="underline">{source}</a>:source}</p>)}
       </div>)}
       <p className="mt-3 text-[11px] text-muted-foreground">O cálculo inclui apenas administrações registradas, inclusive as anteriores à janela. Exposição inicial não registrada, doses omitidas do diário, alimentação sem modelo específico e variabilidade individual permanecem desconhecidas. Não se aplica um atraso alimentar universal.</p>
     </details>

     {!!events.length&&<details className="rounded-xl border p-3 text-xs"><summary className="cursor-pointer font-medium">Tomadas na janela · {events.length}</summary><div className="mt-2 grid gap-1 sm:grid-cols-2">{[...events].sort((a,b)=>Date.parse(b.dose.at)-Date.parse(a.dose.at)).map(({dose,series:s})=><button type="button" key={dose.id} className="flex items-start gap-2 rounded-lg p-2 text-left hover:bg-muted" onClick={()=>inspect(dose)}><span className="mt-1 size-2 shrink-0 rounded-full" style={{background:colorFor(s.substanceId)}}/><span><strong>{clock(Date.parse(dose.at))} · {s.name}</strong><span className="block text-muted-foreground">{quantity(dose)} · {dose.route} · {dose.formulation}</span></span></button>)}</div></details>}
     <p className="text-[11px] leading-relaxed text-muted-foreground">Curvas são estimativas ou desenhos identificados, não medições plasmáticas. 100% não é limiar de segurança, eficácia ou saturação. Linhas futuras projetam apenas as tomadas já registradas; doses planejadas não são adicionadas aos registros reais.</p>
   </div>
 </section>;
}
