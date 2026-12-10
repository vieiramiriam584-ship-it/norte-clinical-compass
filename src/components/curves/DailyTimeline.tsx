import { pkRiseEndMinutes } from "@/lib/pharma/pk-models";
import { ClonidinePressureStudy } from "./ClonidinePressureStudy";
import {useEffect,useId,useMemo,useRef,useState,type ReactNode} from "react";
import {Activity,CalendarDays,Layers,SlidersHorizontal} from "lucide-react";
import type {AppData} from "@/lib/pharma/types";
import type {PdModel} from "@/lib/engine/curves";
import {relativeCurveAt} from "@/lib/pharma/curve-engine";
import {DailyDoseCard,percent,quantity} from "./DailyDoseCard";
import {lastEffectMinute} from "@/lib/engine/effect-window";
import {fitTimes,type TimeRange} from "@/lib/engine/chart-navigation";
import {buildDailyTimeline,dailyEffectEnvelope,dailyEffectShape,dailyEffectValue,dailyPkShape,dailyPkSum,dailyPkValue,dailyRange,documentedEffectMarkers,hasEffectCurve,isCommunityEffectWindow,previousCivilDay,shiftCivilDay,timelineSamples,windowProfileValue,type DailyDose,type DailyTimelineSeries,type FixedTimelineReference} from "@/lib/engine/daily-timeline";
import {CLINICAL_ZONE,clinicalInput,parseClinicalInput} from "@/lib/engine/clinical-workbench";
import {Button} from "@/components/ui/button";
import {PlotSurface,TimeAxis,TimeControls,TimeMarker,clock,stamp} from "./TimeNavigation";

export type TimelineObservation={id:string;at:number;label:string;detail:string;kind:string};
type Mode="day"|"effects"|"pk"|"observations";
type Props={treatmentTolerance?:(dose:DailyDose,cursor:number)=>string|undefined;compact?:boolean;observationAction?:(time:number,dose?:DailyDose)=>ReactNode;doseActions?:(dose:DailyDose)=>ReactNode;data:AppData;doses:DailyDose[];models:PdModel[];observations:TimelineObservation[];now:number;anchor:number;selectedTime:number|null;onSelectTime:(time:number|null)=>void;onGoToNow?:()=>void;colorFor:(id:string)=>string};
type TimelineTrace={dose?:DailyDose;key:string;series:DailyTimelineSeries;color:string;label:string;kind:"effects"|"pk";minor:boolean;value:(time:number)=>number|null};
const MIN=60000,H=60*MIN;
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
/** Shared daily view. Curve style distinguishes past trajectory from future projection,
 * while scientific provenance is always stated separately. Nothing here calibrates risk. */
export function DailyTimeline({treatmentTolerance,compact=false,data,doses,models,observations,now,anchor,selectedTime,onSelectTime,onGoToNow,colorFor,doseActions,observationAction}:Props){
 const [showDetails,setShowDetails]=useState(false);
 const summary=compact&&!showDetails;
 const id=useId().replace(/[^a-zA-Z0-9_-]/g,"");
 const [inspectedId,setInspectedId]=useState("");
 const inspectPanel=useRef<HTMLElement>(null);
 const [chosenMode,setChosenMode]=useState<Mode|null>(null);
 const [hours,setHours]=useState(24),[manual,setManual]=useState<TimeRange|null>(null);
 const [hidden,setHidden]=useState<string[]>([]),[hover,setHover]=useState<number|null>(null);
 const [illustrations,setIllustrations]=useState(false),[exploratoryPk,setExploratoryPk]=useState(true);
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
 const mode=summary?"day":chosenMode??"day";
 const visible=useMemo(()=>series.filter(s=>!hidden.includes(s.key)),[series,hidden]);
 const cursor=hover??selectedTime??anchor;
 const inRange=(at:number)=>at>=range.start&&at<=range.end;
 const hiddenCount=series.length-visible.length;
 const latestRecorded=useMemo(()=>series.reduce<{series:DailyTimelineSeries;dose:DailyDose;at:number}|null>((latest,s)=>{
   const dose=s.doses.at(-1);if(!dose)return latest;
   const at=Date.parse(dose.at);return !latest||at>latest.at?{series:s,dose,at}:latest;
 },null),[series]);
 const explorationFit=useMemo(()=>fitTimes(visible.flatMap(s=>{
   const recent=s.doses.filter(d=>Date.parse(d.at)>=anchor-72*H);
   return recent.map(d=>Date.parse(d.at)).concat(layerForSeries(s,mode)==="pk"?s.pk.filter(p=>p.at>=anchor-72*H||dailyPkValue(p,anchor)>.001).map(p=>p.at+((p.profile.tmaxMax??0)+4*(p.profile.halfLifeMax??0))*MIN):
     s.effects.filter(e=>e.window&&e.at>=anchor-72*H).map(e=>e.at+lastEffectMinute(e.window!)*MIN));
 }),anchor),[visible,mode,anchor]);
 const dayFit=useMemo(()=>{
   const localDay=clinicalInput(anchor).slice(0,10),startText=parseClinicalInput(localDay+"T00:00");
   const dayStart=startText?Date.parse(startText):anchor-12*H,dayEnd=shiftCivilDay(dayStart,1)??dayStart+24*H;
   const bounds:number[]=[dayStart,dayEnd,anchor];
   for(const s of visible)for(const dose of s.doses){
     const at=Date.parse(dose.at),effect=s.effects.find(e=>e.dose.id===dose.id),pk=s.pk.find(p=>p.dose.id===dose.id);
     const end=effect?.window?at+lastEffectMinute(effect.window)*MIN:pk?at+pkRiseEndMinutes(pk.profile)*MIN:at+60*MIN;
     if((at>=dayStart&&at<dayEnd)||(at<dayStart&&end>=dayStart))bounds.push(at,end);
   }
   return fitTimes(bounds,anchor);
 },[visible,anchor]);
 const fit=mode==="day"?dayFit:explorationFit;
 const range=manual??(mode==="day"?dayFit:dailyRange(anchor,hours));
 const times=useMemo(()=>timelineSamples(range,now,visible,compareYesterday&&normalization==="fixed"),[range.start,range.end,now,visible,compareYesterday,normalization]);
 const traces=useMemo(()=>visible.flatMap<TimelineTrace>(s=>{
   const color=colorFor(s.substanceId);
   const layer=layerForSeries(s,mode),label=[s.name,s.formulation,s.route].filter(Boolean).join(" · ");
   if(summary){
     return s.doses.flatMap<TimelineTrace>(dose=>{
       const effect=s.effects.find(e=>e.dose.id===dose.id);
       const pk=s.pk.find(p=>p.dose.id===dose.id);
       const base={dose,key:s.key+":"+dose.id,series:s,color,label:label+" · "+clock(Date.parse(dose.at)),minor:false};
       if(effect&&hasEffectCurve(effect.window))return [{...base,kind:"effects",value:t=>dailyEffectShape(effect,t)}];
       if(!pk)return [];
       return [{...base,kind:"pk",value:t=>{
         const minutes=(t-pk.at)/MIN;
         if(minutes<0)return null;
         const value=relativeCurveAt(pk.profile,minutes,1);
         // Render the terminal tail until it rounds to zero on the daily percent scale.
         return minutes>pkRiseEndMinutes(pk.profile)&&value<0.005?0:value;
       }}];
     });
   }
   if(mode==="day"){
     if(layer==="effects")return s.effects.filter(e=>hasEffectCurve(e.window)).map(e=>({key:s.key+":"+e.dose.id,series:s,color,label:label+" · "+clock(e.at),kind:"effects" as const,minor:false,value:(t:number)=>dailyEffectShape(e,t)}));
     return s.pk.map(p=>({key:s.key+":"+p.dose.id,series:s,color,label:label+" · PK · "+clock(p.at),kind:"pk" as const,minor:false,value:(t:number)=>dailyPkShape(p,t)}));
   }
   if(layer==="effects"){
     if(!s.effects.some(e=>hasEffectCurve(e.window)))return [];
     const community=s.effects.some(e=>isCommunityEffectWindow(e.window));
     const group={key:s.key,series:s,color,label:label+(community?" · referência comunitária":" · fases de efeito"),kind:"effects" as const,minor:false,value:(t:number)=>dailyEffectEnvelope(s,t)};
     return [group,...s.effects.filter(e=>hasEffectCurve(e.window)&&(individual||e.dose.id===inspectedId)).map(e=>({key:s.key+":"+e.dose.id,series:s,color,label:label+" · fases · "+clock(e.at),kind:"effects" as const,minor:true,value:(t:number)=>dailyEffectValue(e,t)}))];
   }
   if(layer!=="pk")return [];
   const aggregate=s.summed?[{key:s.key,series:s,color,label:label+" · PK",kind:"pk" as const,minor:false,value:(t:number)=>dailyPkSum(s,t)}]:[];
   return aggregate.concat(s.pk.filter(p=>!s.summed||individual||p.dose.id===inspectedId).map(p=>({key:s.key+":"+p.dose.id,series:s,color,label:label+" · PK · "+clock(p.at),kind:"pk" as const,minor:s.summed,value:(t:number)=>dailyPkValue(p,t)})));
 }),[visible,mode,individual,colorFor,inspectedId,summary]);
 const previousTimes=useMemo(()=>!summary&&compareYesterday&&normalization==="fixed"?times.map(previousCivilDay):[],[times,compareYesterday,normalization,summary]);
 const plotted=useMemo(()=>traces.map(trace=>{
   const values=times.map(trace.value);
   const maximum=Math.max(0,...values.filter((v):v is number=>v!==null));
   const firstRecorded=Date.parse(trace.series.doses[0].at);
   const previous=!trace.minor?previousTimes.map(at=>at===null||at<firstRecorded?null:trace.value(at)):[];
   return {...trace,maximum,previous,values:mode!=="day"&&trace.kind==="pk"&&normalization==="window"?values.map(v=>windowProfileValue(v,maximum)):values};
 }),[traces,times,mode,normalization,previousTimes]);
 const gradientId=(key:string)=>id+"g"+plotted.findIndex(p=>p.key===key);
 const ymax=mode==="day"?1:Math.ceil(plotted.reduce((largest,p)=>[...p.values,...p.previous].reduce<number>((peak,value)=>value===null?peak:Math.max(peak,value),largest),1)*4)/4;
 const yTicks=ymax>1?[0,1,ymax]:[0,.5,1];
 const chartHeight=292,top=18,base=258;
 const nowX=Math.max(0,Math.min(1000,1000*(now-range.start)/(range.end-range.start)));
 const events=visible.flatMap((s,index)=>s.doses.filter(d=>inRange(Date.parse(d.at))).map(d=>({dose:d,series:s,index})));
 const inspect=(dose:DailyDose)=>{setInspectedId(dose.id);setHover(null);};
 const inspectFromCard=(dose:DailyDose)=>{
   inspect(dose);
   requestAnimationFrame(()=>inspectPanel.current?.focus());
 };
 const inspectedSeries=visible.find(s=>s.doses.some(d=>d.id===inspectedId));
 const inspectedDose=inspectedSeries?.doses.find(d=>d.id===inspectedId);
 const inspected=inspectedSeries&&inspectedDose?{series:inspectedSeries,dose:inspectedDose}:null;
 const effectTrace=inspected?.series.effects.find(trace=>trace.dose.id===inspectedId);
 const effect=effectTrace?.window;
 const exposure=inspected?.series.pk.find(trace=>trace.dose.id===inspectedId);
 const showEffect=inspected&&layerForSeries(inspected.series,mode)==="effects";
 const source=showEffect?effect?.source:exposure?.profile.modelSource||exposure?.profile.source;
 const noted=observations.filter(o=>Number.isFinite(o.at)&&o.at<=now&&inRange(o.at));
 const pressureStudy = visible.some(s=>s.effects.some(e=>e.choices.some(w=>w.pressureStudy) &&
   e.at<=range.end && e.at+480*MIN>=range.start));
 const studyReplacesEmpty = mode==="effects" && !plotted.length && pressureStudy;
 const projection=range.end>now;
 const changeView=(view:TimeRange)=>{setManual(view);setHover(null);};
 const pick=(time:number)=>{setHover(null);onSelectTime(time);};
 const goToNow=()=>{setInspectedId("");setHours(24);setHover(null);if(onGoToNow){setManual(null);onGoToNow();}else{setManual(dailyRange(now,24));onSelectTime(now);}};
 const revealLatest=()=>{if(!latestRecorded)return;setHidden(prior=>prior.filter(key=>key!==latestRecorded.series.key));setInspectedId(latestRecorded.dose.id);setManual(dailyRange(latestRecorded.at,hours));setHover(null);onSelectTime(latestRecorded.at);};
 const selectHours=(next:number)=>{setHours(next);setManual(mode==="day"?dailyRange(anchor,next):null);setRangeError("");setCustom(false);setHover(null);};
 const activeSeries=visible;
 const activeReadings=summary?traces.flatMap(trace=>{
   const dose=trace.dose,value=trace.value(cursor);
   if(!dose||Date.parse(dose.at)>cursor||value===null||value<=0)return [];
   const next=trace.value(cursor+MIN/60);
   const direction=value>=1?"Pico":next===null?"":next>value?"Subindo":next<value?"Descendo":"Platô";
   return [{trace,dose,value,direction}];
 }).sort((a,b)=>Date.parse(b.dose.at)-Date.parse(a.dose.at)):[];
 function toleranceAt(series:DailyTimelineSeries,dose:DailyDose){
   const context=data.logs.find(log=>log.id===dose.id)?.toleranceContext?.trim();
   if(context)return context;
   const latest=new Map<string,string>();
   const records=(data.clinicalContext?.tolerances??[]).filter(r=>r.participant.kind==="substance"&&
     (r.participant.value===series.substanceId||r.participant.value.toLowerCase()===series.name.toLowerCase())&&Date.parse(r.recordedAt)<=cursor)
     .sort((a,b)=>Date.parse(b.recordedAt)-Date.parse(a.recordedAt));
   for(const r of records){
     const domain=r.effect||r.type;
     if(!latest.has(domain))latest.set(domain,[domain,r.status].filter(Boolean).join(" · "));
   }
   return [treatmentTolerance?.(dose,cursor),...latest.values()].filter(Boolean).join(" / ")||"não registrada";
 }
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
       <div className="flex flex-wrap justify-end gap-1.5"><Button size="sm" variant="outline" onClick={()=>{setManual(null);setHours(24);setHover(null);onSelectTime(anchor);}}>Enquadrar dia</Button><Button size="sm" variant="outline" onClick={goToNow}>Agora {clock(now)}</Button></div>
     </div>
     {!summary&&<div className="grid grid-cols-4 gap-1 rounded-xl bg-muted/60 p-1" aria-label="Camada da linha do tempo">
       {([["day","Dia"],["effects","Efeitos"],["pk","Exposição PK"],["observations","Observações"]] as const).map(([value,label])=><button type="button" key={value} aria-pressed={mode===value}
         className={"min-h-10 rounded-lg px-1 text-xs font-semibold transition sm:text-sm "+(mode===value?"bg-background text-foreground shadow-sm":"text-muted-foreground hover:text-foreground")}
         onClick={()=>{setChosenMode(value);setHover(null);}}>{label}</button>)}
     </div>}
     <div className="flex flex-wrap items-center gap-1.5" aria-label="Janela diária">
       {[6,12,24,48,72].map(value=><button type="button" key={value} aria-pressed={!manual&&hours===value} onClick={()=>selectHours(value)}
         className={"min-h-8 rounded-lg border px-2.5 text-xs font-medium "+(hours===value?"border-primary/40 bg-primary/10 text-primary":"border-transparent text-muted-foreground hover:bg-muted")}>{value} h</button>)}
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
     {!summary&&<>
     {mode==="pk"&&!hasEffects&&<p className="text-xs text-muted-foreground">Mostrando PK estimada: as fases completas de efeitos ainda não estão disponíveis. As janelas clínicas documentadas estão na aba Efeitos.</p>}
     <p className="text-xs leading-relaxed text-muted-foreground">{mode==="day"?"Cada tomada tem seu próprio traçado de 0 a 100% do próprio pico de referência, sem soma de porcentagens. A legenda identifica apresentação, via e origem; a intensidade sentida vem dos check-ins.":mode==="effects"?"100% é o pico do traçado de uma tomada. A linha conjunta acompanha a maior altura entre as tomadas da série. A intensidade percebida exige um relato.":mode==="pk"?normalization==="fixed"?"Trajetórias PK estimadas. Referências fixas, hipóteses e tomadas permanecem identificadas; a escala pode ultrapassar 100%.":"Perfil de cada traço nesta janela: máximo = 100%, sem subtrair o mínimo. Amplitudes não são comparáveis entre dias.":"Observações no horário em que ocorreram. Relatos e medidas não ajustam automaticamente uma curva farmacológica."}</p>
     {(mode==="effects"||mode==="day")&&visible.some(s=>s.effects.some(e=>e.illustrative))&&<p className="rounded-lg border border-chart-2/40 bg-chart-2/5 p-2 text-xs">Inclui fases configuradas sem fonte ou desenhos ilustrativos. Confira a origem de cada série: a forma visual não estabelece duração ou intensidade clínica individual.</p>}
     {(mode==="effects"||mode==="day")&&visible.some(s=>s.effects.some(e=>isCommunityEffectWindow(e.window)))&&<p className="rounded-lg border bg-muted/25 p-2 text-xs">Referência comunitária: tempos editoriais, sem estimativa PK ou intensidade clínica. Confira a origem no cartão; fases pessoais completas têm prioridade.</p>}
     </>}
   </header>

   {mode!=="observations"&&!studyReplacesEmpty&&<>
     <div className="relative"><PlotSurface label="Explorar a linha do tempo diária" range={range} fit={fit} onView={changeView} cursor={cursor} onHover={setHover} onPick={pick} insetLeft={40} insetRight={12}
       className="mx-2 overflow-hidden rounded-xl border bg-background sm:mx-4">
       <div data-timeline-content className="relative ml-10 mr-3" style={{height:chartHeight}}>
         {projection&&<div aria-hidden="true" className="pointer-events-none absolute inset-y-0 bg-muted/40" style={{left:nowX/10+"%",right:0}}/>}
         <svg width="100%" height={chartHeight} viewBox={`0 0 1000 ${chartHeight}`} preserveAspectRatio="none" role="img" aria-label={mode==="day"?"Perfis temporais do dia · cada tomada de 0 a 100% do próprio pico":mode==="effects"?"Curvas conjuntas de fases dos efeitos":"Curvas conjuntas de exposição relativa PK"}>
           <defs><clipPath id={id+"past"}><rect x="0" y="0" width={nowX} height={chartHeight}/></clipPath><clipPath id={id+"future"}><rect x={nowX} y="0" width={1000-nowX} height={chartHeight}/></clipPath>
             {plotted.map(p=><linearGradient key={p.key} id={gradientId(p.key)} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={p.color} stopOpacity={p.minor ? .12 : .30}/><stop offset="100%" stopColor={p.color} stopOpacity={p.minor ? .02 : .05}/></linearGradient>)}
           </defs>
           {[0,.25,.5,.75,1].map(f=><line key={"v"+f} x1={1000*f} x2={1000*f} y1={top} y2={base} stroke="var(--border)" strokeOpacity=".5" vectorEffect="non-scaling-stroke"/>)}
           {[0,.5,1].map(f=><line key={"h"+f} x2="1000" y1={base-(base-top)*f} y2={base-(base-top)*f} stroke="var(--border)" strokeOpacity=".7" strokeDasharray={f?"2 6":undefined} vectorEffect="non-scaling-stroke"/>)}
           {ymax>1&&<line data-testid="fixed-reference-line" x2="1000" y1={base-(base-top)/ymax} y2={base-(base-top)/ymax} stroke="var(--muted-foreground)" strokeDasharray="5 5" strokeOpacity=".55" vectorEffect="non-scaling-stroke"/>}
           {plotted.map(p=>{
             const paths=segments(times,p.values,range,top,base,ymax);
             const highlighted=!!inspectedId&&p.key===p.series.key+":"+inspectedId;
             return <g key={p.key} data-series={p.key} data-selected-dose={highlighted?inspectedId:undefined} data-curve-layer={p.kind}><title>{p.label}</title>{paths.map((path,index)=><g key={index}>
               <path d={path.area} fill={`url(#${gradientId(p.key)})`}/>
               <path data-timeline-part="past" d={path.line} clipPath={`url(#${id}past)`} fill="none" stroke={p.color} strokeWidth={highlighted?2.5:p.minor?1.1:3} strokeOpacity={highlighted?1:p.minor?.38:1} strokeDasharray={highlighted?"2 5":undefined} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
               <path data-timeline-part="projection" d={path.line} clipPath={`url(#${id}future)`} fill="none" stroke={p.color} strokeWidth={highlighted?2.5:p.minor?1:2.7} strokeOpacity={highlighted?1:p.minor?.28:.8} strokeDasharray={highlighted?"2 5":"7 6"} strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
             </g>)}</g>;
           })}
           {compareYesterday&&normalization==="fixed"&&plotted.filter(p=>!p.minor).map(p=>segments(times,p.previous,range,top,base,ymax).map((path,index)=><path key={p.key+":"+index} data-timeline-part="yesterday" d={path.line} fill="none" stroke={p.color} strokeWidth="1.4" strokeDasharray="2 5" strokeOpacity=".45" vectorEffect="non-scaling-stroke"/>))}
         </svg>

         <TimeMarker range={range} t={now} label={"Agora "+clock(now)}/>
         {Math.abs(cursor-now)>30000&&<TimeMarker range={range} t={cursor}/>}
       </div>
       {yTicks.map(value=><span key={value} aria-hidden="true" className="pointer-events-none absolute left-1 w-8 text-right text-[10px] tabular-nums text-muted-foreground" style={{top:base-(base-top)*value/ymax-7}}>{Math.round(value*100)}%</span>)}
       {!plotted.length&&<div className="pointer-events-none absolute inset-x-14 top-16 rounded-xl bg-background/95 p-3 text-center text-sm text-muted-foreground">{visible.length?mode==="pk"?"Sem perfil PK compatível para estas exposições.":"Sem fases completas para uma curva. Confira abaixo as janelas documentadas e os registros.":series.length?"Selecione uma série acima.":"Nenhuma tomada disponível para esta linha do tempo."}</div>}
     </PlotSurface>
     <div className="pointer-events-none absolute inset-y-0 left-12 right-5 sm:left-14 sm:right-7">
       {events.map(({dose,series:s,index})=><button key={dose.id} type="button" data-dose-marker={dose.id}
         aria-label={"Inspecionar "+s.name+" · "+stamp(Date.parse(dose.at))+" · "+quantity(dose)} aria-pressed={inspectedId===dose.id}
         onClick={()=>{if(summary)setShowDetails(true);inspect(dose);}} className="pointer-events-auto absolute grid size-6 -translate-x-1/2 place-items-center rounded-full focus-visible:ring-2"
         style={{left:100*(Date.parse(dose.at)-range.start)/(range.end-range.start)+"%",bottom:13+(index%3)*6}}>
         <span className={"size-3 rounded-full border-2 border-background "+(inspectedId===dose.id?"ring-2 ring-foreground":"")} style={{background:colorFor(s.substanceId)}}/>
       </button>)}
     </div></div>
     <div className="ml-12 mr-5 sm:ml-14 sm:mr-7"><TimeAxis range={range}/></div>
     <div className="flex flex-wrap justify-between gap-1 px-3 pb-2 pt-1 text-[10px] text-muted-foreground sm:px-5"><span>Curvas conjuntas · ● tomada registrada · linha contínua até agora</span><span>– – Projeção a partir das tomadas registradas</span></div>
   </>}

   {summary&&<section className="space-y-2 px-3 pb-3 sm:px-5" aria-label="Tomadas ativas">
     <h3 className="text-sm font-semibold">Tomadas ativas · {stamp(cursor)}</h3>
     <p className="text-xs text-muted-foreground">100% corresponde ao pico estimado de cada tomada.</p>
     {activeReadings.length===0&&<p className="text-sm text-muted-foreground">Sem tomada com curva ativa neste horário.</p>}
     {activeReadings.map(({trace,dose,value,direction})=><div key={dose.id} className="flex items-center justify-between gap-3 border-t py-2">
       <div className="min-w-0"><strong className="text-sm" style={{color:trace.color}}>{trace.series.name}</strong> · {dose.is_dose_estimate?"≈ ":""}{quantity(dose)}
         <p className="text-xs text-muted-foreground">{[stamp(Date.parse(dose.at)),dose.route,dose.formulation,trace.kind==="pk"?"PK":"Fases de efeito"].filter(Boolean).join(" · ")}</p>
         <p className="text-xs">Tolerância · {toleranceAt(trace.series,dose)}</p>
       </div>
       <div className="shrink-0 text-right"><strong className="tabular-nums">{percent(value)}</strong><p className="text-xs">{direction}</p></div>
     </div>)}
   </section>}
   {compact&&<Button className="mx-3 mb-3" size="sm" variant="outline" aria-expanded={showDetails} onClick={()=>setShowDetails(!showDetails)}>{showDetails?"Voltar ao resumo":"Detalhes do gráfico"}</Button>}
   {!summary&&<div className="space-y-3 px-3 pb-4 sm:px-5">
     {mode!=="observations"&&(events.length>0||inspected)&&<label className="flex flex-wrap items-center gap-2 text-sm">Inspecionar tomada
       <select aria-label="Inspecionar tomada" value={inspected?.dose.id??""} onChange={e=>{const hit=events.find(x=>x.dose.id===e.target.value);if(hit)inspect(hit.dose);else setInspectedId("");}} className="max-w-full rounded border bg-background p-2">
         <option value="">Última tomada de cada série</option>{inspected&&!inRange(Date.parse(inspected.dose.at))&&<option value={inspectedId}>{stamp(Date.parse(inspected.dose.at))} · {inspected.series.name} · fora da janela</option>}{events.map(({dose,series:s})=><option key={dose.id} value={dose.id}>{stamp(Date.parse(dose.at))} · {s.name} · {quantity(dose)} · {dose.route} · {dose.formulation}</option>)}
       </select></label>}
     {inspected&&mode!=="observations"&&<section key={inspectedId} ref={inspectPanel} tabIndex={-1} aria-label="Detalhes da tomada" className="space-y-2 rounded-xl border bg-card p-3 text-sm">
       <strong>{inspected.series.name} · {quantity(inspected.dose)} · {stamp(Date.parse(inspected.dose.at))}</strong>
       <p>{[inspected.dose.route,inspected.dose.formulation].filter(Boolean).join(" · ")}</p>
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
       <p className="text-xs text-muted-foreground">Leitura em {stamp(cursor)}. A linha pontilhada identifica a tomada selecionada quando há curva.</p>
       <div className="flex flex-wrap gap-3 text-xs text-primary">
         {exposure&&<button type="button" className="underline" onClick={()=>{
           setChosenMode("pk");changeView(fitTimes([exposure.at,exposure.at+pkRiseEndMinutes(exposure.profile)*MIN],exposure.at));
         }}>Ampliar subida e pico da PK</button>}
         <button type="button" className="underline" onClick={()=>pick(Date.parse(inspected.dose.at))}>Ler no instante da tomada</button>
         <button type="button" className="underline" onClick={()=>setInspectedId("")}>Voltar à última tomada de cada série</button>
       </div>
       {doseActions?.(inspected.dose)}
     </section>}

     {pressureStudy&&mode!=="observations"&&<ClonidinePressureStudy/>}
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
     {observationAction&&cursor<=now&&<div>{observationAction(cursor,inspectedDose&&Date.parse(inspectedDose.at)<=cursor?inspectedDose:undefined)}</div>}
     {!activeSeries.length&&mode!=="observations"&&<p className="rounded-xl border bg-background p-3 text-sm text-muted-foreground">Nenhum perfil com janela modelada ativa neste instante. Registros anteriores permanecem no histórico; resíduos e caudas longas estão na análise avançada.</p>}
     <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{activeSeries.map(s=>{
       const layer=layerForSeries(s,mode);
       const before=compareYesterday&&normalization==="fixed"&&layer!=="observations"?previousCivilDay(cursor):null;
       const yesterday=before===null?undefined:s.doses.some(d=>Date.parse(d.at)<=before)?(layer==="pk"?dailyPkSum(s,before):dailyEffectEnvelope(s,before)):null;
       const values=plotted.filter(p=>p.series.key===s.key&&!p.minor).map(p=>{
         const value=p.value(cursor);
         return p.kind==="pk"&&normalization==="window"?windowProfileValue(value,p.maximum):value;
       }).filter((value):value is number=>value!==null);
       return <DailyDoseCard key={s.key} series={s} substance={data.substances.find(sub=>sub.id===s.substanceId)}
         color={colorFor(s.substanceId)} cursor={cursor} layer={layer} inspectedId={inspectedId} onInspect={inspectFromCard} simple={mode==="day"}
         chartValue={mode==="day"?null:values.length?Math.max(...values):null} windowScale={normalization==="window"} yesterday={mode==="day"?undefined:yesterday}
         onLayer={next=>{setChosenMode(next);setHover(null);}}/>;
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
   </div>}
 </section>;
}
