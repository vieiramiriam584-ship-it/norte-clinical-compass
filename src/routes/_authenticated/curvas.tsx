import { InteractionOverview } from "@/components/interactions/InteractionOverview";
import {DailyTimeline,type TimelineObservation} from "@/components/curves/DailyTimeline";
import {observedCheckinText} from "@/lib/engine/checkin-narrative";
import { DoseCurveOverview } from "@/components/curves/DoseCurveOverview";
import { ProductExposure } from "@/components/curves/ProductExposure";
import { PlotSurface, TimeControls, stamp as fmtTick } from "@/components/curves/TimeNavigation";
import { fitTimes, type TimeRange } from "@/lib/engine/chart-navigation";
import { EffectTimeline } from "@/components/curves/EffectTimeline";
import { effectWindows } from "@/lib/engine/effect-window";
import { visualPkProxyForDose } from "@/lib/engine/visual-pk-proxy";
import { PotentialSummary } from "@/components/curves/EffectAtlas";
import { effectsAt } from "@/lib/engine/effect-atlas";
import { MedicationLanes, type MedicationLane } from "@/components/curves/MedicationLanes";
import { cloneElement, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Area, Brush, CartesianGrid, ComposedChart, Legend, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";
import { ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Disclaimer, EmptyState, LoadingBlock, PageHeader, Section } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { PatientAnalysisGate } from "@/components/patients/PatientAnalysisGate";
import { buildPdModels, buildPkSeries, pdValueAt, phaseMarkers, pkValueAt, sampleTimes, type PkSeries } from "@/lib/engine/curves";
import { CLINICAL_ZONE } from "@/lib/engine/clinical-workbench";
import { Slider } from "@/components/ui/slider";
import { AssessmentView } from "@/components/interactions/AssessmentView";
import { assessCombination } from "@/lib/engine/interactions";
import { modeledPeakMinutes } from "@/lib/pharma/pk-models";
import { FormulationProfilePanel } from "@/components/substances/FormulationWorkspace";
import {canonicalExposureRoute} from "@/lib/pharma/dose-selection";
import { DoseDialog } from "@/components/doses/DoseDialog";
import { relativeCurveAt, phaseAt } from "@/lib/pharma/curve-engine";
import { exposureVisibility } from "@/lib/engine/exposure-visibility";
import { SubjectiveTimelineAtCursor } from "@/components/curves/SubjectiveTimelineAtCursor";
import { CoexposurePanel } from "@/components/interactions/CoexposurePanel";
import { planCurveViewport, type CurveWindowMode } from "@/lib/engine/curve-viewport";

export const Route = createFileRoute("/_authenticated/curvas")({
  head: () => ({ meta: [{ title: "Curvas PK/PD — Norte Clinical Sync" }, { name: "description", content: "Exposição relativa modelada e evolução de efeitos ligadas aos registros reais." }] }),
  component: CurvesLanding,
});

function CurvesLanding() {
  return <PatientAnalysisGate area="Curvas"><CurvesPage simpleLanding /></PatientAnalysisGate>;
}

const H = 3_600_000;
const PALETTE = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--pk)", "var(--pd)"];
const fmtDateTime = (iso: string | null | undefined) => iso
  ? new Date(iso).toLocaleString("pt-BR", { timeZone: CLINICAL_ZONE, dateStyle: "short", timeStyle: "short" }) : "—";

export function CurvesPage({ sessionId,simpleLanding=false }: { sessionId?: string;simpleLanding?:boolean } = {}) {
  const { ws, accountWs, patient, data, isLoading } = useApp();
  const [allDoses,setAllDoses]=useState(true);
  const [advanced,setAdvanced]=useState(false);
  const [overlay,setOverlay]=useState(false);
  const [expanded,setExpanded]=useState(false);
  useEffect(()=>{if(!expanded)return;const exit=(e:KeyboardEvent)=>{if(e.key==="Escape")setExpanded(false);};window.addEventListener("keydown",exit);return ()=>window.removeEventListener("keydown",exit);},[expanded]);
  const [hours, setHours] = useState(24);
  const [windowMode,setWindowModeState]=useState<CurveWindowMode>(simpleLanding?"evolucao":"residual");
  const [explored,setExplored]=useState<TimeRange|null>(null);
  const [showProduct,setShowProduct]=useState(false);
  function setWindowMode(mode:CurveWindowMode) { setExplored(null); setWindowModeState(mode); }
  const [cursorValue, setCursorValue] = useState<number | null>(null);
  const [cursorB, setCursorB] = useState<number | null>(null);
  const [endIso, setEndIso] = useState("");
  const [subFilter, setSubFilter] = useState<string[]>([]);
  const [mode, setMode] = useState<"pk" | "pd" | "ambos">("pk");
  const [effects, setEffects] = useState<string[]>([]);
  const [hiddenSeries, setHiddenSeries] = useState<string[]>([]);
  const [showVitals, setShowVitals] = useState(false);
  const [showAdvancedCharts, setShowAdvancedCharts] = useState(false);
  const [includeHistory, setIncludeHistory] = useState(false);
  const [phaseDose, setPhaseDose] = useState("");
  const [sessA, setSessA] = useState("");
  const [sessB, setSessB] = useState("");

  const sourceDoses = useMemo(()=>ws.doses.filter(d => !d.archived && !d.demo && !d.hidden_in_timeline && (!sessionId || d.session_id === sessionId)),[ws.doses,sessionId]);
  const sourceTimes = sourceDoses.map(d=>Date.parse(d.at)).filter(t=>Number.isFinite(t)&&t<=Date.now());
  const latest = sourceTimes.length ? Math.max(...sourceTimes) : Date.now();
  const earliest = sourceTimes.length ? Math.min(...sourceTimes) : latest;
  const requestedEnd = endIso ? Date.parse(endIso) : NaN;
  const [now, setNow] = useState(Date.now);
  useEffect(() => { setNow(Date.now()); }, [ws.doses]);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", onVisible); };
  }, []);
  // Choose display bounds from visible *recorded* exposures and documented effect durations.
  // In the default view, keep "NOW" as the clinical analysis cursor, independently of the future chart horizon.
  const referenceMs = sessionId || includeHistory ? latest : now;
  const latestEligibleMs = Number.isFinite(requestedEnd) && windowMode==="janela" ? Math.min(referenceMs,requestedEnd) : referenceMs;
  const focusDoses = useMemo(()=>sourceDoses.filter(d=>{
    const at=Date.parse(d.at);
    if(!Number.isFinite(at) || at>referenceMs) return false;
    if(sessionId) return true;
    if(includeHistory) return at>=referenceMs-72*H;
    if(at<now-72*H)return false;
    const log=data.logs.find(l=>l.id===d.id);
    const substance=data.substances.find(s=>s.id===log?.substanceId);
    const state=log?exposureVisibility(log,substance,now).state:"history";
    return ["current","uncertain"].includes(state)
      || (state==="residual"&&at>=now-24*H)
      || at>=now-12*H;
  }),[sourceDoses,referenceMs,now,sessionId,includeHistory,data]);
  const focusEvents=useMemo(()=>focusDoses.map(d=>{
    const at=Date.parse(d.at);
    const markers=phaseMarkers(data,d.id);
    return {administeredMs:at,clinicalEndMs:markers?.afterEffectsEndMs??markers?.offsetEndMs,
      pkTailEndMs:markers?.tailEndMs};
  }),[focusDoses,data]);
  const viewport=planCurveViewport(focusEvents,referenceMs,windowMode,
    {hours:sessionId?Math.max(hours,Math.min(720,Math.ceil((latest-earliest)/H)+12)):hours,
     endMs:Number.isFinite(requestedEnd)?requestedEnd:null});
  // Panning changes the display only. Dose membership and interaction screening use the selected records.
  const recordStart=windowMode==="janela"?viewport.startMs:referenceMs-72*H;
  const recordEnd=windowMode==="janela"?viewport.endMs:referenceMs;

  const candidates = useMemo(() => sourceDoses
    .filter(d => {const t=Date.parse(d.at);return Number.isFinite(t)&&t<=latestEligibleMs && (sessionId || !includeHistory || t>=recordStart-24*H);})
    .filter(d => !subFilter.length || (d.substance_id && subFilter.includes(d.substance_id)))
    .sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)),
    [ws.doses, sessionId, includeHistory, recordStart, latestEligibleMs, subFilter]); // eslint-disable-line react-hooks/exhaustive-deps
  const statusByDose = useMemo(()=>new Map(candidates.map(d=>{
    const log=data.logs.find(x=>x.id===d.id);
    const substance=data.substances.find(s=>s.id===log?.substanceId);
    return [d.id,log?exposureVisibility(log,substance,referenceMs):null] as const;
  })),[candidates,data,referenceMs]);
  const doseEffects = useMemo(() => buildPdModels(ws,data,candidates.map(d=>d.id)).models, [ws,data,candidates]);
  const dailyModels=useMemo(()=>buildPdModels(ws,data,sourceDoses.filter(d=>Date.parse(d.at)<=now).map(d=>d.id)).models,[ws,data,sourceDoses,now]);
  const timelineObservations=useMemo<TimelineObservation[]>(()=>[
    ...ws.checkins.map(c=>{
      const scores=c.scores&&typeof c.scores==="object"&&!Array.isArray(c.scores)?Object.entries(c.scores).filter(([,value])=>typeof value==="number"&&Number.isFinite(value)).map(([key,value])=>`${key}: ${value}/100`).join(" · "):"";
      return {id:"checkin:"+c.id,at:Date.parse(c.at),kind:c.kind==="basal"?"Check-in basal":c.kind==="livre"?"Check-in livre":"Diário",label:c.overall&&c.overall!=="nao_avaliado"?c.overall:"Observação registrada",detail:[observedCheckinText(c),scores].filter(Boolean).join(" · ")};
    }),
    ...ws.symptoms.map(s=>({id:"symptom:"+s.id,at:Date.parse(s.at),kind:"Sintoma",label:(s.negated?"Negado: ":"")+s.symptom,detail:[s.intensity==null?"":`Intensidade relatada: ${s.intensity}/100`,s.notes].filter(Boolean).join(" · ")})),
    ...ws.vitals.filter(v=>!v.demo).map(v=>({id:"vital:"+v.id,at:Date.parse(v.at),kind:"Medida",label:[v.sys!=null&&v.dia!=null?`PA ${v.sys}/${v.dia} mmHg`:"",v.hr!=null?`FC ${v.hr} bpm`:"",v.spo2!=null?`SpO₂ ${v.spo2}%`:""].filter(Boolean).join(" · ")||"Sinais vitais",detail:[v.position,v.notes].filter(Boolean).join(" · ")})),
  ].filter(o=>Number.isFinite(o.at)).sort((a,b)=>b.at-a.at),[ws.checkins,ws.symptoms,ws.vitals]);
  const activeEffects = new Set(doseEffects.filter(m=>referenceMs >= m.startMs && referenceMs <= m.startMs + (m.residualEnd ?? m.offsetEnd)*60_000).map(m=>m.doseId));
  const doses = candidates.filter(d=>sessionId || includeHistory || (Date.parse(d.at)>=recordStart && Date.parse(d.at)<=recordEnd && (windowMode==="janela" || Date.parse(d.at)>=referenceMs-24*H)) ||
    focusDoses.some(f=>f.id===d.id) || activeEffects.has(d.id) || ["current","uncertain","residual"].includes(statusByDose.get(d.id)?.state??"history"));
  const residualDoses = sessionId||includeHistory?[]:
    candidates.filter(d=>statusByDose.get(d.id)?.state==="residual");
  const ids = doses.map(d=>d.id);
  const fullPkFit=useMemo(()=>{
    const bounds:number[]=[];
    for(const d of doses){
      const at=Date.parse(d.at), phases=phaseMarkers(data,d.id);
      bounds.push(at);
      if(phases?.tailEndMs!=null) bounds.push(phases.tailEndMs);
      // Display framing only: include the visual Tmax/t½ proxy tail even when
      // the strict clinical model is unavailable. Never use this as a risk estimate.
      const log=data.logs.find(l=>l.id===d.id);
      const substance=data.substances.find(x=>x.id===log?.substanceId);
      const proxy=log&&substance?visualPkProxyForDose(substance,log):null;
      if(proxy)bounds.push(at+(proxy.profile.tmaxMax!+4*proxy.profile.halfLifeMax!)*60_000);
      if(phases?.afterEffectsEndMs!=null) bounds.push(phases.afterEffectsEndMs);
      if(phases?.offsetEndMs!=null) bounds.push(phases.offsetEndMs);
    }
    return fitTimes(bounds,latestEligibleMs);
  },[data,ids.join(","),latestEligibleMs]); // eslint-disable-line react-hooks/exhaustive-deps
  const range=explored??(windowMode==="residual"?fullPkFit:{start:viewport.startMs,end:viewport.endMs});
  const startMs=range.start, endMs=range.end;
  const cursorMs=cursorValue??referenceMs;
  const sliderCursor=Math.max(startMs,Math.min(cursorMs,endMs));
  const navigatePk=(next:TimeRange)=>setExplored(windowMode==="residual"&&next===fullPkFit?null:next);
  // Hide stale history from the plotted legend, never from clinically relevant residual screening.
  const cursorDoseIds = [...doses,...residualDoses]
    .filter(d=>Date.parse(d.at)<=cursorMs).map(d=>d.id)
    .filter((v,i,a)=>a.indexOf(v)===i);
  const assessment = useMemo(() => assessCombination(ws, data, { doseIds: cursorDoseIds, referenceTime: cursorMs }), [ws, data, cursorDoseIds.join(","), cursorMs]); // eslint-disable-line react-hooks/exhaustive-deps
  const pk = useMemo(() => buildPkSeries(data, ids, latestEligibleMs), [data, ids.join(","), latestEligibleMs]); // eslint-disable-line react-hooks/exhaustive-deps
  const allEffects = useMemo(() => [...new Set(buildPdModels(ws, data, ids).models.map((m) => m.effect))].sort(), [ws, data, ids.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const pd = useMemo(() => buildPdModels(ws, data, ids, effects.length ? effects : undefined), [ws, data, ids.join(","), effects]); // eslint-disable-line react-hooks/exhaustive-deps

  const doseCurves = new Map(pk.series.flatMap(series=>series.doseIds.map(id=>[id,series] as const)));
  const approximations = doses.flatMap(d=>{
    if (doseCurves.has(d.id)) return [];
    const log = data.logs.find(l=>l.id===d.id);
    const sub = data.substances.find(s=>s.id===log?.substanceId);
    const est=log && sub ? visualPkProxyForDose(sub,log) : null;
    if (!est || est.startMs>latestEligibleMs) return [];
    return [{id:d.id, key:"proxy:"+d.id, est}];
  });
  const peakTimes = [
    ...[...pk.series, ...approximations.map(a=>a.est)].flatMap(series => {
      const peak = modeledPeakMinutes(series.profile);
      const lag = ((series.profile.absorptionLagMin ?? 0) + (series.profile.absorptionLagMax ?? series.profile.absorptionLagMin ?? 0)) / 2;
      const halfLife = ((series.profile.halfLifeMin ?? 0) + (series.profile.halfLifeMax ?? 0)) / 2;
      // Preserve model detail when a short absorption phase shares a viewport with a long tail.
      const rise = Array.from({length: 17}, (_, i) => lag + (peak - lag) * i / 16);
      const tail = [0.0625, 0.125, 0.25, 0.5, 1, 2, 3, 4].map(n => peak + n * halfLife);
      return [...rise, ...tail].map(minutes => series.startMs + minutes * 60_000);
    }),
    ...pd.models.flatMap(m=>[m.comeUpEnd,m.peakEnd,m.offsetEnd].map(minutes=>m.startMs + minutes*60_000)),
  ];
  const sampled=Math.min(860,Math.max(320,Math.ceil((endMs-startMs)/120_000)));
  const administered=doses.map(d=>Date.parse(d.at));
  const pdTransitions=pd.models.flatMap(m=>[m.onset,m.comeUpEnd,m.peakEnd,m.offsetEnd].map(x=>m.startMs+x*60_000));
  const times=[...new Set([...sampleTimes(startMs,endMs,sampled),startMs,endMs,
    ...[...peakTimes,...administered,...pdTransitions].filter(t=>t>=startMs&&t<=endMs)])].sort((a,b)=>a-b);
  const visiblePk = pk.series.filter((s) => !hiddenSeries.includes(s.key));
  const visibleAggregates=pk.aggregates.filter(s=>!hiddenSeries.includes(s.key));
  const visiblePd = pd.models.filter((m) => !hiddenSeries.includes(m.key));
  // Non-additive MAX envelope: an illustration of continuity of documented PD windows,
  // NOT an Emax prediction, concentration, or linear accumulation of clinical effects.
  const repeatedEffects = new Map<string, typeof visiblePd>();
  for(const m of visiblePd){
    const key=m.substanceId+"::"+m.effect;
    const list=repeatedEffects.get(key)??[];
    list.push(m);
    repeatedEffects.set(key,list);
  }
  const continuity=[...repeatedEffects].filter(([,group])=>group.length>=2).map(([key,group])=>({
    key:"continuity:"+key,group,substanceId:group[0]!.substanceId,
    label:group[0]!.substanceName+" · "+group[0]!.effect+" · continuidade temporal (PD)",
  }));
  const rows = useMemo(() => times.map((t) => {
    const r: Record<string, number | number[]> = { t };
    for (const s of [...visiblePk,...visibleAggregates]) {
      r[s.key]=+pkValueAt(s,data,t).toFixed(4);
      if(overlay || showAdvancedCharts || (simpleLanding && allDoses)) r[`${s.key}:band`]=[+pkValueAt(s,data,t,"low").toFixed(4),+pkValueAt(s,data,t,"high").toFixed(4)];
    }
    for (const a of approximations) r[a.key]=relativeCurveAt(a.est.profile,(t-a.est.startMs)/60_000);
    for (const m of visiblePd) {
      r[m.key] = +pdValueAt(m, t).toFixed(1);
      r[m.key+":relative"] = pdValueAt(m,t) / m.intensity;
    }
    for(const layer of continuity){
      r[layer.key]=+Math.max(...layer.group.map(m=>pdValueAt(m,t)/m.intensity)).toFixed(4);
    }
    return r;
  }), [times, visiblePk, visibleAggregates, visiblePd, data, approximations,overlay,showAdvancedCharts,simpleLanding,allDoses]); // eslint-disable-line react-hooks/exhaustive-deps
  const relativeYMax=mode==="pd"?1:rows.reduce((largest,r)=>
    visibleAggregates.reduce((peak,layer)=>Math.max(peak,Number(r[layer.key]??0)),largest),1);
  const chartYMax=Math.ceil(relativeYMax*4)/4;

  const vitals = ws.vitals.filter((v) => { const t = Date.parse(v.at); return t >= startMs && t <= endMs; }).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const symptoms = ws.symptoms.filter((s) => { const t = Date.parse(s.at); return t >= startMs && t <= endMs && !s.negated; });
  const visibleDoses = doses.filter((d) => Date.parse(d.at) >= startMs && Date.parse(d.at) <= endMs);
  const keyOf = (d: typeof doses[number]) => (data.logs.find(l=>l.id===d.id)?.substanceId ?? d.substance_name);
  const keysBySubstance = [...new Set(doses.map(keyOf))];
  const vivid = ["#60b5ff","#ffab6b","#c49aff","#ff8291","#6bdd9a","#f3cf62","#57dcd4","#f592ce"];
  const allKeys = [...new Set(ws.doses.map(keyOf))].sort();
  const colorBySubstance = (key:string) => {
    const i = Math.max(0,allKeys.indexOf(key));
    return vivid[i] ?? `hsl(${(i*137.508)%360} 75% 58%)`;
  };
  const colorOf = (i: number) => colorBySubstance(pk.series[i]?.substanceId ?? "");
  const colorForSeries=(s:PkSeries)=>colorBySubstance(keyOf(doses.find(d=>s.doseIds.includes(d.id)) ?? doses[0]!));
  const lanes: MedicationLane[] = keysBySubstance.map(key=>{
    const group = doses.filter(d=>keyOf(d)===key);
    const groupIds = new Set(group.map(d=>d.id));
    const pkLines = visiblePk.filter(s=>s.doseIds.some(id=>groupIds.has(id)));
    const proxies = approximations.filter(a=>groupIds.has(a.id));
    const effects = visiblePd.filter(m=>groupIds.has(m.doseId));
    return { id:key, name:group[0]!.substance_name, color:colorBySubstance(key),
      peaks:group.flatMap(d=>{
        const profile=doseCurves.get(d.id)?.profile??proxies.find(a=>a.id===d.id)?.est.profile;
        if(mode==="pd"||profile?.tmaxMin==null||profile.tmaxMax==null)return [];
        const at=Date.parse(d.at);
        return [{doseId:d.id,start:at+60000*profile.tmaxMin,end:at+60000*profile.tmaxMax,label:"Tmax da ficha: "+fmtTick(at+60000*profile.tmaxMin)+" a "+fmtTick(at+60000*profile.tmaxMax)}];
      }),
      administrations:group.map(d=>Date.parse(d.at)),
      events:group.map(d=>({id:d.id,at:Date.parse(d.at),label:d.is_unknown_dose?"Dose desconhecida":[d.amount,d.unit].filter(Boolean).join(" ")})),
      lines:[...(mode==="pd"?[]:[...pkLines.map(s=>({key:s.key,at:s.startMs,doseId:s.doseIds[0]})),...proxies.map(a=>({key:a.key,dashed:true,at:a.est.startMs,doseId:a.id}))]),
        ...(mode==="pk"?[]:effects.map(m=>({key:m.key+":relative",dashed:true,at:m.startMs,doseId:m.doseId})))],
      describe:(time:number,selected?:string)=>group.filter(d=>!selected||d.id===selected).slice().sort((a,b)=>{
        const ta=Date.parse(a.at),tb=Date.parse(b.at);
        return (ta>time)===(tb>time)?(ta>time?ta-tb:tb-ta):ta>time?1:-1;
      }).flatMap(d=>{
        const minutes=(time-Date.parse(d.at))/60000;
        const label=fmtTick(Date.parse(d.at))+" · "+(d.is_unknown_dose?"dose desconhecida":[d.amount,d.unit].filter(Boolean).join(" "))+" · ";
        if(minutes<0)return [label+"antes da administração"];
        const result:string[]=[];
        const pkProfile=pkLines.find(s=>s.doseIds.includes(d.id))?.profile;
        const profile=pkProfile??proxies.find(a=>a.id===d.id)?.est.profile;
        if(profile && mode!=="pd"){
          const value=relativeCurveAt(profile,minutes);
          const phase=phaseAt(profile,minutes);
          result.push(label+(pkProfile?"PK":"Aproximação temporal")+" · "+phase+" · "+Math.round(value*100)+"% do pico PK desta curva normalizada (não efeito)");
        }
        if(mode!=="pk")for(const m of effects.filter(m=>m.doseId===d.id)){
          const phase=minutes<m.onset?"pré-início":minutes<m.comeUpEnd?"subida":minutes<=m.peakEnd?"pico / platô":minutes<=m.offsetEnd?"declínio":m.residualEnd!=null&&minutes<=m.residualEnd?"residual":"após o efeito";
          result.push(label+m.effect+" · "+phase+(m.key.startsWith("phase:")?" · cronologia ilustrativa":" · índice modelado "+Math.round(pdValueAt(m,time))+"/100 · potencial cadastrado "+m.intensity+"/100"));
        }
        return result.length?result:[label+"fase e intensidade sem estimativa"];
      })
    };
  });
  const markers = phaseDose ? phaseMarkers(data, phaseDose) : null;
  const upcoming = doses.map(d => phaseMarkers(data, d.id)).filter((m): m is NonNullable<typeof m> => Boolean(m))
    .flatMap(m => ([["Início",m.onsetMs],["Tmax",m.plasmaPeakStartMs],["Pico subjetivo",m.subjectivePeakStartMs],["Fim do efeito",m.offsetEndMs]] as const)
      .filter(([,t]) => t != null && t > cursorMs).map(([label,t]) => ({ label: m.label+" · "+label, t:t! })))
    .sort((a,b)=>a.t-b.t).slice(0,4);
  const sessions = [...new Set(ws.doses.filter(d=>!sessionId || d.session_id===sessionId).map((d) => d.session_id).filter(Boolean) as string[])];

  const toggle = (key: string) => setHiddenSeries(hiddenSeries.includes(key) ? hiddenSeries.filter((k) => k !== key) : [...hiddenSeries, key]);
  const xAxis = <XAxis dataKey="t" type="number" scale="time" domain={[startMs, endMs]} tickFormatter={fmtTick} tick={{ fontSize: 10 }} minTickGap={40} />;
  const doseLines = visibleDoses.map((d) => <ReferenceLine key={d.id} x={Date.parse(d.at)} stroke="var(--foreground)" strokeOpacity={0.5} strokeDasharray="2 3" label={{ value: "▼", position: "top", fontSize: 10, fill: "var(--foreground)" }} />);
  const cursorBMs = cursorB == null ? null : Math.max(startMs, Math.min(endMs, cursorB));
  const cursorLines = [
    ...(now>=startMs && now<=endMs ? [<ReferenceLine key="now" x={now} stroke="var(--foreground)" strokeWidth={2} label={{value:"Agora",position:"insideTopRight",fontSize:11}}/>] : []),
    <ReferenceLine key="cA" x={cursorMs} stroke="var(--primary)" strokeWidth={2} label={{ value: "A", position: "insideTopLeft", fontSize: 11, fill: "var(--primary)" }} />,
    ...(cursorBMs != null ? [<ReferenceLine key="cB" x={cursorBMs} stroke="var(--pd)" strokeWidth={2} strokeDasharray="5 3" label={{ value: "B", position: "insideTopRight", fontSize: 11, fill: "var(--pd)" }} />] : []),
  ];
  const pickCursor = (st: { activeLabel?: string | number } | null) => {
    const t = Number(st?.activeLabel);
    if (Number.isFinite(t)) setCursorValue(t);
  };
  const symLines = symptoms.map((s) => <ReferenceLine key={s.id} x={Date.parse(s.at)} stroke="var(--sev-moderate)" strokeOpacity={0.6} />);

  if (isLoading) return <LoadingBlock />;
  const renderDoseActions=(doseId:string)=>{
            const record=sourceDoses.find(d=>d.id===doseId);
            if(!record)return null;
            const form=ws.formulations.find(f=>f.id===record.formulation_id&&f.substance_id===record.substance_id&&canonicalExposureRoute(f.route)===canonicalExposureRoute(record.route));
            return <div className="space-y-2">
              <DoseDialog ws={ws} dose={record} trigger={<Button size="sm" variant="outline">Corrigir esta tomada</Button>}/>
              {form?<details><summary className="cursor-pointer text-primary">Revisar a referência da apresentação atual</summary>
                <p className="my-2 text-xs">Edição do perfil compartilhado de {form.label||form.presentation} · {form.route}. Confira a versão do produto registrada na tomada.</p>
                <FormulationProfilePanel key={form.id} form={form} curves={ws.curves.filter(c=>c.substance_id===form.substance_id)} mode="pk" ws={ws} simple/>
              </details>:record.substance_id?<p className="text-xs">Confira o vínculo da tomada com a apresentação antes de editar seus parâmetros. <Link to="/substancias/$id" params={{id:record.substance_id}} search={{aba:"formulacoes"}} className="underline">Abrir formulações</Link></p>:<p className="text-xs">Vincule a tomada à ficha para revisar o perfil.</p>}
              {form&&<details><summary className="cursor-pointer text-primary">Revisar parâmetros PD e potenciais</summary><div className="mt-2"><FormulationProfilePanel key={form.id+":pd"} form={form} curves={ws.curves.filter(c=>c.substance_id===form.substance_id)} mode="pd" ws={ws} simple/></div></details>}
            </div>;
  };
  const combinedChart = (
<PlotSurface label="Horário da exposição sobreposta" range={range} fit={fullPkFit} onView={navigatePk} cursor={cursorMs}
            onPick={setCursorValue} insetLeft={58} insetRight={16} className={(expanded?"h-[55vh]":"h-72 sm:h-96")+" curve-plot w-full rounded-xl border"}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={rows} margin={{left:14,right:16,top:14,bottom:16}}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis dataKey="t" type="number" scale="time" domain={[startMs,endMs]} allowDataOverflow ticks={Array.from({length:5},(_,i)=>startMs+(endMs-startMs)*i/4)} tickFormatter={fmtTick} minTickGap={42} tick={{fontSize:10}} height={34} />
                <YAxis yAxisId="pk" domain={[0,chartYMax]} tick={{fontSize:10}} width={44} tickFormatter={v=>String(Math.round(Number(v)*100))} label={{value:"índice relativo",angle:-90,position:"insideLeft",fontSize:10}} />
                <YAxis yAxisId="pd" orientation="right" domain={[0,100]} hide />
                <Tooltip content={({active,label})=>{
                  const t=Number(label);
                  if(!active||!Number.isFinite(t))return null;
                  return <div className="max-h-64 max-w-[65vw] overflow-auto rounded border bg-background p-2 text-xs">
                    <strong>{fmtTick(t)}</strong>{lanes.map(l=><div key={l.id}><strong>{l.name}</strong>{l.describe(t).map((v,i)=><p key={i}>{v}</p>)}</div>)}
                  </div>;
                }}/>
                {(mode==="pk" || mode==="ambos") && visiblePk.flatMap(s=>[
                  <Area key={s.key+":band"} yAxisId="pk" dataKey={s.key+":band"} stroke="none" fill={colorForSeries(s)} fillOpacity={0.11} isAnimationActive={false} legendType="none"/>,
                  <Line key={s.key} yAxisId="pk" dataKey={s.key} name={s.label} stroke={colorForSeries(s)} strokeWidth={2.6} dot={false} isAnimationActive={false}/>,
                ])}
                {(mode==="pk" || mode==="ambos") && visibleAggregates.map(s=><Line key={s.key} yAxisId="pk" dataKey={s.key}
                  name={s.label} stroke={colorBySubstance(s.substanceId)} strokeWidth={3.4} strokeDasharray="11 3"
                  dot={false} isAnimationActive={false}/>)}
                {mode!=="pd" && approximations.map(a=><Line key={a.key} yAxisId="pk" dataKey={a.key} name={a.est.substance.name+" · proxy PK ilustrativo"} stroke={colorBySubstance(a.est.substance.id)} strokeDasharray="8 4" dot={false} isAnimationActive={false}/>)}
                {(mode==="pd" || mode==="ambos") && visiblePd.map(m=><Line key={m.key} yAxisId="pk" dataKey={m.key+":relative"} name={m.effect+" · "+m.substanceName} stroke={colorBySubstance(m.substanceId)} strokeWidth={1.5} strokeOpacity={0.68} strokeDasharray="4 4" dot={false} isAnimationActive={false}/>)}
                {(mode==="pd" || mode==="ambos") && continuity.map(layer=><Line key={layer.key} yAxisId="pk"
                  dataKey={layer.key} name={layer.label} stroke={colorBySubstance(layer.substanceId)}
                  strokeWidth={3.2} strokeDasharray="8 3" dot={false} isAnimationActive={false}/>)}
                {keysBySubstance.map(key=><Scatter tooltipType="none" key={"events:"+key} yAxisId="pk" name={"Registro · "+(doses.find(d=>keyOf(d)===key)?.substance_name||key)} data={visibleDoses.filter(d=>keyOf(d)===key).map(d=>({t:Date.parse(d.at),level:0.035}))} dataKey="level" fill={colorBySubstance(key)}/>)}
                {cursorLines.map((l) => cloneElement(l, { yAxisId: "pk" }))}
              </ComposedChart>
            </ResponsiveContainer>
          </PlotSurface>
  );
  return (
    <div>
      <PageHeader eyebrow="Tempo, exposição e resposta" title={sessionId ? (ws.journal.find(j=>j.id===sessionId)?.title || "Sessão") : "Curvas do dia"} description={sessionId ? "Gráfico, exposições, fases, observações e interações da sessão selecionada." : "Efeitos, exposição PK e observações em uma linha do tempo. Escolha as séries e explore qualquer horário."} />
      {(!simpleLanding || advanced) && <Disclaimer>Curvas PK são exposições relativas modeladas, não concentrações plasmáticas individuais. Efeitos clínicos (PD) têm cronologia própria. Doses repetidas são mostradas individualmente; soma PK somente se modelo, proporcionalidade e superposição estiverem documentados. Continuidade PD não equivale a soma de respostas nem permite inferir segurança.</Disclaimer>}


      {!sessionId && accountWs?.doses.some(d=>!d.archived && !ws.doses.some(x=>x.id===d.id)) && <p className="mb-3 rounded border p-2 text-xs text-muted-foreground">Há registros da conta fora do perfil selecionado. Verifique os vínculos em <Link to="/pacientes" className="underline">Paciente</Link>; dados de outras pessoas não entram no gráfico.</p>}
      {!sessionId && <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-3 text-xs">
        <div><strong>{includeHistory ? "Histórico · última exposição" : "Agora · registros temporalmente relevantes"}</strong><span className="ml-2 text-muted-foreground">{doses.length} exposições exibidas · {residualDoses.length} residuais</span></div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={includeHistory} onChange={e=>{setIncludeHistory(e.target.checked); setWindowMode("evolucao"); setCursorValue(null); setEndIso("");}}/>Exibir histórico no gráfico</label>
      </div>}
      {simpleLanding && <>
        {!advanced && <div className="my-3 flex flex-wrap gap-2" aria-label="Visualização das curvas">
          <Button aria-pressed={allDoses} variant={allDoses?"default":"outline"} onClick={()=>setAllDoses(true)}>Linha do tempo conjunta</Button>
          <Button aria-pressed={!allDoses} variant={!allDoses?"default":"outline"} onClick={()=>setAllDoses(false)}>Por tomada</Button>
        </div>}
        {!advanced && allDoses && <DailyTimeline key={patient?.id??"account"} data={data} doses={sourceDoses} models={dailyModels} observations={timelineObservations}
          doseActions={dose=>renderDoseActions(dose.id)}
          now={now} anchor={referenceMs} selectedTime={cursorValue} onSelectTime={setCursorValue} onGoToNow={()=>{setIncludeHistory(false);setCursorValue(null);}} colorFor={colorBySubstance}/>}
        {!advanced && !allDoses && <DoseCurveOverview items={[...doses].reverse().map(d=>{
          const log=data.logs.find(l=>l.id===d.id),sub=data.substances.find(s=>s.id===log?.substanceId);
          return {id:d.id,at:Date.parse(d.at),label:[d.substance_name,d.is_unknown_dose?"":d.amount+" "+d.unit,fmtTick(Date.parse(d.at))].filter(Boolean).join(" · "),
            color:colorBySubstance(keyOf(d)),profile:doseCurves.get(d.id)?.profile??approximations.find(a=>a.id===d.id)?.est.profile??null,
            windows:log&&sub?effectWindows(log,sub,doseEffects.filter(m=>m.doseId===d.id)):[]};
        })} doseActions={renderDoseActions}/>}
        {!advanced && <InteractionOverview result={assessment} patientId={patient?.id} assessments={ws.assessments}/>}
        <Button variant="outline" aria-expanded={advanced} onClick={()=>{if(advanced)setMode("pk");setAdvanced(!advanced);}}>{advanced?"Voltar à visão geral":"Abrir análise avançada"}</Button>
      </>}
      {(!simpleLanding||advanced) && <>
      <div className={expanded?"fixed inset-0 z-50 overflow-y-auto bg-background p-4 sm:p-8":""}>
      <EffectTimeline key={(sessionId??"")+String(includeHistory)+endIso} anchor={latestEligibleMs} now={now} select={setCursorValue} selectedTime={cursorValue} onReset={()=>setCursorValue(null)} doses={doses.map(d=>{
        const log=data.logs.find(l=>l.id===d.id), sub=data.substances.find(s=>s.id===log?.substanceId);
        return {id:d.id,substanceId:keyOf(d),name:d.substance_name,amount:d.is_unknown_dose?"Dose desconhecida":[d.amount,d.unit,d.route].filter(Boolean).join(" "),at:Date.parse(d.at),color:colorBySubstance(keyOf(d)),
          windows:log&&sub?effectWindows(log,sub,doseEffects.filter(m=>m.doseId===d.id)):[]};
      })}/>
      <Section actions={<Button variant="outline" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?"Fechar ampliação":"Ampliar gráfico"}</Button>} className="mt-4" title="Exposição farmacocinética e cauda residual" description="O eixo vertical mostra a exposição relativa. A cauda descreve a eliminação após a tomada e pode continuar depois da janela clínica. Passe o mouse para ler a fase ou toque para fixar o horário.">
        {!doses.length ? <p className="text-sm text-muted-foreground">{sourceDoses.length ? "Nenhuma exposição classificada como recente/atual. Ative Exibir histórico no gráfico para consultar registros antigos." : "Nenhuma exposição registrada para o perfil selecionado. Importar uma substância da biblioteca não registra uma administração."}</p> : <>
          <details className="mb-2 text-xs text-muted-foreground">
            <summary className="cursor-pointer font-medium text-foreground">Opções de período e de tomada</summary>
            <div className="mt-2 flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1.5">
              {([["residual","Com cauda residual"],["evolucao","Janela clínica"],["janela","Janela manual"]] as const).map(([value,label])=>
                <Button key={value} size="sm" variant={windowMode===value?"default":"outline"}
                  aria-pressed={windowMode===value} onClick={()=>setWindowMode(value)}>{label}</Button>)}
            </div>
            <div className="flex flex-wrap gap-1">{[6,12,24,48,72].map(h=><Button key={h} size="sm" variant={windowMode==="janela"&&hours===h?"secondary":"ghost"} onClick={()=>{setEndIso("");setHours(h);setWindowMode("janela");setCursorValue(null);}}>{h} h</Button>)}</div>
            <label className="flex items-center gap-2 text-xs">Ampliar uma tomada<select value="" className="max-w-56 border bg-background p-1" onChange={e=>{
              const d=sourceDoses.find(d=>d.id===e.target.value);if(!d)return;
              const at=Date.parse(d.at),end=new Date(at+22*H);
              setHours(24);setEndIso(new Date(end.getTime()-end.getTimezoneOffset()*60000).toISOString().slice(0,16));setWindowMode("janela");setCursorValue(at);
            }}><option value="">Escolher administração</option>{[...sourceDoses].sort((a,b)=>b.at.localeCompare(a.at)).map(d=><option key={d.id} value={d.id}>{fmtTick(Date.parse(d.at))} · {d.substance_name}</option>)}</select></label>

          </div></details>
          {!explored&&windowMode==="evolucao"&&viewport.limited&&<p className="mb-2 text-xs text-sev-moderate">Horizonte extenso limitado para manter a legibilidade. Use a janela manual para explorar outra parte da cronologia.</p>}
          <TimeControls range={range} fit={fullPkFit} onView={navigatePk} now={now}/>
          <div className="my-2 flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" aria-pressed={overlay} onClick={()=>setOverlay(!overlay)}>{overlay?"Separar por medicamento":"Sobrepor curvas"}</Button>
            <span className="text-xs text-muted-foreground">Arraste para percorrer. Amplie com a roda do mouse ou a pinça.</span>
          </div>
          {!overlay ? <MedicationLanes lanes={lanes} rows={rows} start={startMs} end={endMs} now={now} cursor={cursorMs} onView={navigatePk} fit={fullPkFit} onSelect={setCursorValue}/> :
          combinedChart}
          <details className="my-3 rounded border p-2 text-xs"><summary>Como interpretar os picos destas administrações</summary>
            {doses.map(d=>{
              const at=Date.parse(d.at),profile=doseCurves.get(d.id)?.profile??approximations.find(a=>a.id===d.id)?.est.profile;
              const name=d.substance_name+" "+(d.formulation??"");
              return <div key={d.id} className="my-2"><strong>{d.substance_name} · {fmtTick(at)}</strong>
                {profile?.tmaxMin!=null && profile.tmaxMax!=null?<p>Tmax da ficha: {fmtTick(at+profile.tmaxMin*60000)} a {fmtTick(at+profile.tmaxMax*60000)}. Fonte PK: {profile.source||"não informada (somente proxy ilustrativo)"}.</p>:<p>Sem Tmax específico para esta administração.</p>}
                {/venlafax/i.test(name)&&/XR|ER|prolongad/i.test(name)&&<p>Referência para cápsula XR oral de 150 mg: Tmax médio de 5,5 h para venlafaxina e 9 h para O-desmetilvenlafaxina. O metabólito tem cronologia própria. <a className="underline" href="https://labeling.pfizer.com/ShowLabeling.aspx?id=100">Bula Effexor XR</a></p>}
              </div>;})}
            <p>O intervalo de Tmax expressa variação no momento do máximo plasmático. A duração de um platô clínico depende da cronologia específica do efeito.</p></details>
          <Slider aria-label="Explorar fases das doses" min={startMs} max={endMs} step={60000} value={[sliderCursor]} onValueChange={([value])=>setCursorValue(value??null)}/>
          <Button variant="ghost" size="sm" onClick={()=>{setWindowMode("evolucao");setCursorValue(null);setEndIso("");setIncludeHistory(false);}}>Voltar ao instante atual</Button>
          <div className="mt-2 flex flex-wrap gap-3 text-xs">{keysBySubstance.map(key=><span key={key} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{backgroundColor:colorBySubstance(key)}}/>{doses.find(d=>keyOf(d)===key)?.substance_name}</span>)}</div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
            <span>A marca na base indica a administração. Ao isolar uma tomada, a faixa vertical mostra o intervalo de Tmax cadastrado.</span>
            <span>— PK individual (linha sólida)</span>
            <span>– – Proxy PK de Tmax/t½ cadastrado ou fases PD ilustrativas</span>
            {visibleAggregates.length>0&&<span>— – Superposição PK validada (tracejado longo)</span>}
            {continuity.length>0&&<span>— – Continuidade temporal PD (linha espessa)</span>}
          </div>
          {approximations.length>0&&<p className="mt-2 text-xs text-muted-foreground">Proxy temporal ilustrativo (Tmax/t½): utiliza os valores já cadastrados, mesmo sem Ka ou fonte PK quantitativa. Não demonstra concentração plasmática nem valida tempos subjetivos. Fonte e parâmetros do modelo devem ser avaliados separadamente.</p>}
          {pd.unavailable.length>0&&<details className="mt-2 text-xs text-muted-foreground"><summary>Diagnóstico dos efeitos ({pd.unavailable.length})</summary>{pd.unavailable.map((x,i)=><p key={x.doseId+":"+i}>{x.substanceName} · {x.effect}: {x.reason}</p>)}</details>}
          {visiblePk.length===0 && !visibleAggregates.length && !approximations.length && !visiblePd.length && <p className="mt-2 text-xs text-sev-moderate">Nenhuma curva desenhável para as exposições selecionadas. Confirme se há uma tomada no intervalo, vínculo da substância, via e formulação compatíveis, e ao menos Tmax/t½ para um proxy visual ou onset/come-up/pico/offset para o traçado de efeitos.</p>}
          <p className="mt-1 text-xs text-muted-foreground">Linha vertical A = {fmtDateTime(new Date(cursorMs).toISOString())}. Cada curva individual usa seu próprio pico como referência (100%). Superposição PK validada pode exceder 100% da dose de referência; o traço PD de continuidade é apenas o envelope temporal, não uma previsão da soma de efeitos.</p>
          {continuity.length>0&&<p className="mt-2 text-xs text-muted-foreground">Doses repetidas detectadas para {continuity.map(x=>x.group[0]!.substanceName+" ("+x.group[0]!.effect+")").join(", ")}: o envelope mostra se a cronologia documentada permanece contínua. Isso não demonstra saturação de receptores nem ausência de aumento de exposição.</p>}
        </>}
      </Section>
      <div className="mt-3"><Button size="sm" variant="outline" aria-expanded={showProduct} onClick={()=>setShowProduct(!showProduct)}>{showProduct?"Recolher concentração por apresentação":"Concentração por apresentação e cálculo"}</Button>
        {showProduct&&<ProductExposure doses={doses} start={startMs} end={endMs} now={now}/>}</div>
      <PotentialSummary time={cursorMs} items={effectsAt(doseEffects.filter(m=>cursorDoseIds.includes(m.doseId)),ws,cursorMs)}/>
        <Section className="mt-4" title="Interações no instante selecionado" description="As regras farmacológicas documentadas são confrontadas com as administrações, vias, formulações e fases estimadas. Sobreposição temporal não equivale à gravidade clínica.">
          {cursorDoseIds.length===0?<p className="text-sm text-muted-foreground">Nenhuma administração até este instante na janela selecionada.</p>:<AssessmentView res={assessment} review={patient ? {patientId:patient.id, assessments:ws.assessments} : undefined}/>}
          <div className="mt-4 border-t border-border pt-4"><CoexposurePanel referenceTime={cursorMs} doseIds={cursorDoseIds} /></div>
          {pk.unavailable.length>0 && <details className="mt-3 text-xs text-muted-foreground"><summary>Diagnóstico de ligação e PK quantitativa ({pk.unavailable.length} exposições)</summary><p className="mt-1">Um proxy visual pode aparecer acima mesmo quando o modelo quantitativo não é elegível. Isso não libera as mesmas suposições para interações.</p>{pk.unavailable.map(x=><p key={x.doseId}>{x.substanceName} · {fmtTick(Date.parse(x.at))}: {x.reason}</p>)}</details>}
        </Section>
      <Section className="mt-4" title="Exposições e fases no cursor" description="Cada leitura pertence a uma única administração. A percentagem é relativa ao pico PK normalizado desta curva, não à intensidade percebida.">
        {!doses.length ? <p className="text-sm text-muted-foreground">Sem exposições.</p> : <div className="grid gap-2 sm:grid-cols-2">
          {doses.filter(d=>Date.parse(d.at)<=cursorMs).reverse().map(d=>{
            const series = doseCurves.get(d.id);
            const approx = approximations.find(a=>a.id===d.id);
            const profile = series?.profile ?? approx?.est.profile;
            const elapsed=(cursorMs-Date.parse(d.at))/60_000;
            const relative = profile ? relativeCurveAt(profile,elapsed) : null;
            const phase = profile ? phaseAt(profile,elapsed) : "perfil PK indisponível";
            const effects = pd.models.filter(m=>m.doseId===d.id);
            return <div key={d.id} className="rounded-md border border-border p-3 text-sm">
              <div className="flex items-center gap-2"><span className="h-3 w-3 shrink-0 rounded-full" style={{backgroundColor:colorBySubstance(keyOf(d))}}/><strong>{d.substance_name}</strong></div>
              <p className="mt-1 text-xs text-muted-foreground">{d.is_unknown_dose?"Dose desconhecida":(d.amount+" "+d.unit).trim()} · {fmtDateTime(d.at)} · {d.route||"via não informada"}</p>
              {(d.meal_context?.state || d.stomach_fullness) && <p className="text-xs">{[d.meal_context?.state,d.meal_context?.type,d.meal_context?.minutes_before && d.meal_context.minutes_before+" min antes",d.stomach_fullness && "Estômago: "+d.stomach_fullness].filter(Boolean).join(" · ")}</p>}
              <p className="mt-1 text-xs">Fase: <strong>{phase}</strong> · {Math.floor(elapsed)} min desde esta tomada · {relative==null?"sem % estimável":(relative>0 && relative<0.01 ? "<1" : String(Math.round(relative*100)))+"% do pico PK desta curva normalizada · "+(approx?"aproximação temporal":"modelo PK")}</p>
              {effects.map(m=><p key={m.key} className="text-xs">{m.effect} · {elapsed<m.onset?"pré-início":elapsed<m.comeUpEnd?"subida":elapsed<=m.peakEnd?"pico / platô":elapsed<=m.offsetEnd?"declínio":"após o efeito"} · {m.key.startsWith("phase:")?"cronologia ilustrativa":"índice modelado "+Math.round(pdValueAt(m,cursorMs))+"/100 · potencial cadastrado "+m.intensity+"/100"}</p>)}
              {profile&&<details className="my-2 text-xs"><summary>Inspecionar cálculo relativo</summary>
              <p>{approx?"Aproximação temporal ilustrativa":"Primeira ordem normalizada"} · {profile.label} · {profile.route} · {profile.formulation}</p>
              <p>Tmax {profile.tmaxMin}–{profile.tmaxMax} min · meia-vida {profile.halfLifeMin}–{profile.halfLifeMax} min · Ka {profile.absorptionRatePerMinute??"não parametrizado"} min⁻¹.</p>
              <p>Lag {profile.absorptionLagMin??"0 (hipótese padrão)"} a {profile.absorptionLagMax??profile.absorptionLagMin??"0 (hipótese padrão)"} min. O traçado central usa o ponto médio dos intervalos. Amplitude individual normalizada em 1. Faixa de proporcionalidade {profile.doseRangeMin??"—"}–{profile.doseRangeMax??"—"} {profile.doseRangeUnit} · dose de referência {profile.referenceDose??"ausente"}.</p>
              <p>Fonte · {profile.modelSource||profile.source} · {profile.population||"população não informada"}</p></details>}
              <DoseDialog ws={ws} dose={d} trigger={<Button variant="ghost" size="sm">Editar dose</Button>}/>
              {!d.formulation&&profile&&<p className="text-[11px] text-sev-moderate">Formulação não informada — perfil único da via usado somente como hipótese ilustrativa.</p>}
              {d.notes&&<p className="mt-1 text-xs text-muted-foreground">{d.notes.slice(0,160)}</p>}
            </div>;
          })}
        </div>}
      </Section>
      </div>
      <div className="mt-4"><SubjectiveTimelineAtCursor data={data}
        logs={data.logs.filter(l=>doses.some(d=>d.id===l.id))} cursorMs={cursorMs}/></div>
      {!sessionId && !includeHistory && residualDoses.length>0 && <Section className="mt-4" title="Tomadas com exposição residual estimada" description="A triagem de interações inclui estas tomadas. A duração clínica de cada efeito tem cronologia própria.">
        <div className="flex flex-wrap gap-2">{residualDoses.slice(-20).map(d=><span key={d.id} className="rounded-lg border border-border px-3 py-2 text-xs">{d.substance_name} · {d.is_unknown_dose?"quantidade desconhecida":d.amount+" "+d.unit} · {fmtDateTime(d.at)} · {Math.round((statusByDose.get(d.id)?.relative??0)*100)}% PK relativa</span>)}</div>
      </Section>}
      <Section className="mt-4" title="Controles">
        <div className="flex flex-wrap items-end gap-3">
          <div><p className="eyebrow mb-1">Janela manual</p><div className="flex flex-wrap gap-1">{[3,6,12,24,48,72,168,720].map((h) => <Button key={h} size="sm" variant={windowMode==="janela"&&hours===h ? "default" : "outline"} onClick={() => {setHours(h);setWindowMode("janela");}}>{h < 48 ? `${h} h` : `${h / 24} d`}</Button>)}</div></div>
          <div className="flex gap-1"><Button size="icon" variant="outline" aria-label="Aproximar" onClick={() => {setWindowMode("janela");setHours(Math.max(1, Math.round(hours / 2)));}}><ZoomIn /></Button><Button size="icon" variant="outline" aria-label="Afastar" onClick={() => {setWindowMode("janela");setHours(Math.min(24 * 90, hours * 2));}}><ZoomOut /></Button></div>
          <div><p className="eyebrow mb-1">Fim da janela</p><div className="flex gap-1"><Input type="datetime-local" className="h-8 w-52" value={endIso} onChange={(e) => {setWindowMode("janela");setEndIso(e.target.value);}} />
            <Button size="sm" variant="outline" onClick={() => {setWindowMode("janela");setEndIso(new Date(endMs - (hours * H) / 2 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16));}}>◀</Button>
            <Button size="sm" variant="outline" onClick={() => {setWindowMode("janela");setEndIso(new Date(endMs + (hours * H) / 2 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16));}}>▶</Button>
            <Button size="sm" variant="ghost" onClick={() => {setEndIso("");setWindowMode("evolucao");}}>Evolução</Button></div></div>
          <div><p className="eyebrow mb-1">Exibir</p><div className="flex gap-1">{(["pk", "pd", "ambos"] as const).map((m) => <Button key={m} size="sm" variant={mode === m ? "default" : "outline"} onClick={() => setMode(m)}>{m === "ambos" ? "PK + PD" : m.toUpperCase()}</Button>)}</div></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showVitals} onChange={(e) => setShowVitals(e.target.checked)} />Sinais vitais</label>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <span className="eyebrow mr-1 self-center">Substâncias</span>
          {ws.substances.filter((s) => ws.doses.some((d) => d.substance_id === s.id)).map((s) => (
            <button key={s.id} onClick={() => setSubFilter(subFilter.includes(s.id) ? subFilter.filter((x) => x !== s.id) : [...subFilter, s.id])} className={`rounded-full border px-2 py-0.5 text-xs ${subFilter.includes(s.id) ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{s.name}</button>
          ))}
        </div>
        {allEffects.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">
          <span className="eyebrow mr-1 self-center">Efeitos PD</span>
          {allEffects.map((e) => <button key={e} onClick={() => setEffects(effects.includes(e) ? effects.filter((x) => x !== e) : [...effects, e])} className={`rounded-full border px-2 py-0.5 text-xs ${effects.includes(e) ? "border-pd bg-pd text-primary-foreground" : "border-border"}`}>{e}</button>)}
        </div>}
      </Section>

      <Section className="mt-4" title="Régua temporal sincronizada" description="Arraste a régua ou toque em qualquer gráfico para mover o cursor A. Fixe um cursor B para comparar dois instantes. Fases e interações usam o cursor A. Não indica limiar de segurança ou intensidade de risco.">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-data text-sm font-semibold">{fmtDateTime(new Date(cursorMs).toISOString())}</p>
          <div className="flex gap-2"><Button size="sm" variant="outline" onClick={()=>setCursorValue(Math.max(startMs,cursorMs-15*60_000))}>−15 min</Button><Button size="sm" variant="outline" onClick={()=>setCursorValue(Math.min(endMs,cursorMs+15*60_000))}>+15 min</Button><Button size="sm" variant="secondary" onClick={()=>setCursorValue(null)}>Agora</Button>{cursorBMs == null ? <Button size="sm" variant="outline" onClick={()=>setCursorB(cursorMs)}>Fixar cursor B</Button> : <Button size="sm" variant="ghost" onClick={()=>setCursorB(null)}>Remover B</Button>}</div>
        </div>
        <Slider className="my-5 touch-pan-y" min={startMs} max={endMs} step={60_000} value={[sliderCursor]} onValueChange={([n])=>setCursorValue(n??cursorMs)} aria-label="Selecionar instante para cálculo farmacocinético e interações" />
        <div className="flex justify-between text-[11px] text-muted-foreground"><span>{fmtTick(startMs)}</span><span>{fmtTick(endMs)}</span></div>
        {cursorBMs != null && <>
          <p className="mt-2 text-xs text-muted-foreground">Cursor B: <span className="font-data">{fmtDateTime(new Date(cursorBMs).toISOString())}</span> · diferença {Math.round((cursorMs - cursorBMs) / 60_000)} min</p>
          <Slider className="my-4 touch-pan-y" min={startMs} max={endMs} step={60_000} value={[cursorBMs]} onValueChange={([n])=>setCursorB(n??cursorBMs)} aria-label="Mover cursor B" />
        </>}
        <IndividualAtCursor sessionId={sessionId} cursors={cursorBMs != null ? [["A", cursorMs], ["B", cursorBMs]] : [["A", cursorMs]]} />
        {upcoming.length>0 && <div className="mt-3 space-y-1 text-xs text-muted-foreground">{upcoming.map((e,i)=><p key={i}>{e.label}: em {Math.round((e.t-cursorMs)/60_000)} minutos, segundo a ficha (estimativa populacional).</p>)}</div>}
        {upcoming.length===0 && <p className="mt-2 text-xs text-muted-foreground">Nenhuma transição de fase futura documentada para os eventos da janela.</p>}
      </Section>

      {sourceDoses.length === 0 ? <EmptyState title="Nenhuma exposição registrada." action={<Button asChild variant="outline"><Link to="/exposicoes">Registrar exposição</Link></Button>} /> : <>
        <div className="mt-4"><Button size="sm" variant="outline" onClick={()=>setShowAdvancedCharts(v=>!v)}>{showAdvancedCharts ? "Ocultar gráficos PK/PD técnicos separados" : "Mostrar gráficos técnicos PK/PD separados (avançado)"}</Button></div>
        {showAdvancedCharts && (mode === "pk" || mode === "ambos") && (
          <Section className="mt-4" title="Exposição relativa modelada (PK)" description="Eixo Y: fração do pico do perfil (adimensional). Faixa sombreada = intervalo entre os limites mínimo e máximo publicados de Tmax e meia-vida.">
            {visiblePk.length === 0 && !pk.series.length ? <p className="text-sm text-muted-foreground">Nenhuma exposição na janela possui perfil PK compatível. Veja os motivos abaixo.</p> : (
              <div className="h-64 sm:h-80 touch-pan-y"><ResponsiveContainer>
                <ComposedChart data={rows} syncId="pkpd" margin={{ left: 0, right: 16, top: 16, bottom: 0 }} onClick={pickCursor}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />{xAxis}
                  <YAxis tick={{ fontSize: 10 }} label={{ value: "relativa", angle: -90, position: "insideLeft", fontSize: 10 }} />
                  <Tooltip labelFormatter={(l) => fmtDateTime(new Date(Number(l)).toISOString())} formatter={(v: number | number[], n: string) => (Array.isArray(v) ? [`${v[0]}–${v[1]}`, `${n} (faixa)`] : [v, n])} />
                  {visiblePk.map((s) => { const i = pk.series.indexOf(s); return [
                    <Area key={`${s.key}b`} dataKey={`${s.key}:band`} stroke="none" fill={colorOf(i)} fillOpacity={0.12} isAnimationActive={false} name={`${s.label} (incerteza)`} legendType="none" />,
                    <Line key={s.key} dataKey={s.key} stroke={colorOf(i)} strokeWidth={2} dot={false} isAnimationActive={false} name={s.label} />,
                  ]; })}
                  {doseLines}{symLines}{cursorLines}
                  {markers?.plasmaPeakStartMs && markers.plasmaPeakEndMs && <ReferenceArea x1={markers.plasmaPeakStartMs} x2={markers.plasmaPeakEndMs} fill="var(--pk)" fillOpacity={0.1} label={{ value: "Tmax", fontSize: 10 }} />}
                  <Brush dataKey="t" height={18} tickFormatter={fmtTick} stroke="var(--primary)" />
                </ComposedChart>
              </ResponsiveContainer></div>
            )}
            <SeriesLegend series={pk.series} hidden={hiddenSeries} toggle={toggle} colorOf={colorOf} />
          </Section>
        )}
        {showAdvancedCharts && (mode === "pd" || mode === "ambos") && (
          <Section className="mt-4" title="Evolução de efeitos (PD)" description="Eixo Y: intensidade relativa 0–100 do efeito de referência. Cada efeito tem sua cronologia; não acompanha proporcionalmente a curva PK.">
            {visiblePd.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum efeito modelável na janela. Cadastre efeitos 0–100 e as fases subjetivas na ficha.</p> : (
              <div className="h-64 sm:h-80 touch-pan-y"><ResponsiveContainer>
                <LineChart data={rows} syncId="pkpd" margin={{ left: 0, right: 16, top: 16, bottom: 0 }} onClick={pickCursor}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />{xAxis}
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                  <Tooltip labelFormatter={(l) => fmtDateTime(new Date(Number(l)).toISOString())} />
                  {visiblePd.map((m) => <Line key={m.key} dataKey={m.key} name={`${m.effect} · ${m.substanceName}`} stroke={colorBySubstance(m.substanceId)} strokeWidth={1.8} strokeDasharray={m.kind === "perfil_pd" ? undefined : "5 3"} dot={false} isAnimationActive={false} />)}
                  {doseLines}{symLines}{cursorLines}
                  {markers?.subjectivePeakStartMs && markers.subjectivePeakEndMs && <ReferenceArea x1={markers.subjectivePeakStartMs} x2={markers.subjectivePeakEndMs} fill="var(--pd)" fillOpacity={0.1} label={{ value: "pico subjetivo", fontSize: 10 }} />}
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </LineChart>
              </ResponsiveContainer></div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">Linha contínua: perfil PD específico do efeito. Tracejada: fases subjetivas gerais da ficha aplicadas ao efeito.</p>
          </Section>
        )}
        {showVitals && (
          <Section className="mt-4" title="Sinais vitais no mesmo período" description="Associação temporal apenas — coincidência de horário não estabelece causalidade.">
            {vitals.length === 0 ? <p className="text-sm text-muted-foreground">Sem medições na janela.</p> : (
              <div className="h-56"><ResponsiveContainer>
                <ComposedChart data={vitals.map((v) => ({ t: Date.parse(v.at), sys: v.sys, dia: v.dia, hr: v.hr }))} syncId="pkpd" margin={{ left: 0, right: 16, top: 8, bottom: 0 }} onClick={pickCursor}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />{xAxis}
                  <YAxis tick={{ fontSize: 10 }} label={{ value: "mmHg / bpm", angle: -90, position: "insideLeft", fontSize: 10 }} />
                  <Tooltip labelFormatter={(l) => fmtDateTime(new Date(Number(l)).toISOString())} />
                  <Line dataKey="sys" name="PAS (mmHg)" stroke="var(--vital-bp)" connectNulls dot />
                  <Line dataKey="dia" name="PAD (mmHg)" stroke="var(--vital-bp)" strokeDasharray="4 2" connectNulls dot />
                  <Scatter dataKey="hr" name="FC (bpm)" fill="var(--vital-hr)" />
                  {doseLines}{cursorLines}
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </ComposedChart>
              </ResponsiveContainer></div>
            )}
          </Section>
        )}



        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Section title="Fases temporais de uma administração" description="Pico plasmático (Tmax) e pico subjetivo são marcados separadamente.">
            <select className="mb-3 h-9 w-full rounded-md border border-input bg-card px-2 text-sm" value={phaseDose} onChange={(e) => setPhaseDose(e.target.value)}>
              <option value="">Escolha uma exposição</option>{doses.map((d) => <option key={d.id} value={d.id}>{fmtDateTime(d.at)} · {d.substance_name} {d.amount} {d.unit}</option>)}
            </select>
            {markers && (
              <table className="w-full text-sm"><tbody>
                {([["Administração", markers.administeredMs], ["Início (onset)", markers.onsetMs], ["Fim da subida (come-up)", markers.comeUpEndMs], ["Pico plasmático (Tmax) — início", markers.plasmaPeakStartMs], ["Pico plasmático (Tmax) — fim", markers.plasmaPeakEndMs], ["Pico subjetivo — início", markers.subjectivePeakStartMs], ["Platô / pico subjetivo — fim", markers.subjectivePeakEndMs], ["Fim do declínio (offset)", markers.offsetEndMs], ["Fim dos efeitos residuais", markers.afterEffectsEndMs], ["Cauda residual PK (~4 t½)", markers.tailEndMs]] as Array<[string, number | null]>).map(([l, v]) => (
                  <tr key={l} className="border-t border-border"><td className="py-1 pr-2 text-muted-foreground">{l}</td><td className="font-data">{v ? fmtDateTime(new Date(v).toISOString()) : "não documentado"}</td></tr>
                ))}
              </tbody></table>
            )}
          </Section>
          <Section title="Por que algumas exposições não têm curva">
            {pk.unavailable.length + pd.unavailable.length === 0 ? <p className="text-sm text-muted-foreground">Todas as exposições da janela possuem curvas.</p> : (
              <ul className="max-h-72 space-y-1.5 overflow-y-auto text-sm">
                {pk.unavailable.map((u) => <li key={`pk${u.doseId}`}><Badge variant="outline" className="mr-1 text-[10px]">PK</Badge><span className="font-medium">{u.substanceName}</span> <span className="font-data text-xs text-muted-foreground">{fmtDateTime(u.at)}</span> — {u.reason}</li>)}
                {pd.unavailable.slice(0, 40).map((u, i) => <li key={`pd${i}`}><Badge variant="outline" className="mr-1 text-[10px]">PD</Badge><span className="font-medium">{u.substanceName}</span> · {u.effect} — {u.reason}</li>)}
              </ul>
            )}
          </Section>
        </div>

        <Section className="mt-4" title="Comparação de sessões" description="Exposição relativa alinhada pelo início de cada sessão (horas desde a primeira administração).">
          {sessions.length < 2 ? <p className="text-sm text-muted-foreground">Agrupe exposições em sessões (campo "Sessão" no registro) para comparar.</p> : <>
            <div className="mb-2 flex flex-wrap gap-2">
              <select className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={sessA} onChange={(e) => setSessA(e.target.value)}><option value="">Sessão A</option>{sessions.map((s) => <option key={s}>{s}</option>)}</select>
              <select className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={sessB} onChange={(e) => setSessB(e.target.value)}><option value="">Sessão B</option>{sessions.map((s) => <option key={s}>{s}</option>)}</select>
            </div>
            {sessA && sessB && <SessionCompare a={sessA} b={sessB} />}
          </>}
        </Section>
      </>}
      </>}
    </div>
  );
}

/** Dados individuais registrados em torno de cada cursor (exposições, sinais vitais, sintomas, check-ins). */
function IndividualAtCursor({ cursors, sessionId }: { cursors: Array<[string, number]>; sessionId?: string }) {
  const { ws } = useApp();
  const near = (iso: string, t: number, h: number) => { const x = Date.parse(iso); return Number.isFinite(x) && Math.abs(x - t) <= h * H; };
  return (
    <div className={`mt-4 grid gap-3 ${cursors.length > 1 ? "md:grid-cols-2" : ""}`}>
      {cursors.map(([label, t]) => {
        const doses = ws.doses.filter((d) => !d.archived && (!sessionId || d.session_id===sessionId) && Date.parse(d.at) <= t && Date.parse(d.at) >= t - 24 * H).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
        const vital = ws.vitals.filter((v) => near(v.at, t, 2)).sort((a, b) => Math.abs(Date.parse(a.at) - t) - Math.abs(Date.parse(b.at) - t))[0];
        const checks = ws.checkins.filter((c) => near(c.at, t, 2));
        const syms = ws.symptoms.filter((s) => near(s.at, t, 2) && !s.negated);
        return (
          <div key={label} className="rounded-md border border-border p-3 text-sm">
            <p className="eyebrow mb-1">Cursor {label} · dados individuais registrados</p>
            <p className="text-xs text-muted-foreground">Exposições nas 24 h anteriores</p>
            {doses.length === 0 ? <p className="text-xs">Nenhuma.</p> : <ul className="mb-2 space-y-0.5">{doses.slice(0, 8).map((d) => (
              <li key={d.id} className="text-xs"><span className="font-data">{Math.round((t - Date.parse(d.at)) / 60_000)} min antes</span> · <span className="font-medium">{d.substance_name}</span> {d.is_unknown_dose ? "dose desconhecida" : `${d.amount} ${d.unit}`.trim()}{d.route ? ` · ${d.route}` : ""}{d.is_dose_estimate ? " · estimada" : ""}{/\[Incerteza\]/.test(d.notes) ? " · com incerteza registrada" : ""}</li>
            ))}</ul>}
            <p className="text-xs text-muted-foreground">Sinais vitais (±2 h)</p>
            <p className="mb-2 text-xs font-data">{vital ? `${fmtDateTime(vital.at)} · PA ${vital.sys ?? "—"}/${vital.dia ?? "—"} · FC ${vital.hr ?? "—"} · FR ${vital.rr ?? "—"} · SpO₂ ${vital.spo2 ?? "—"}` : "Sem medição."}</p>
            <p className="text-xs text-muted-foreground">Check-ins e sintomas (±2 h)</p>
            <p className="text-xs">{[...checks.map((c) => `Check-in ${fmtDateTime(c.at)}: ${c.overall || "sem avaliação geral"}`), ...syms.map((s) => `${s.symptom}${s.intensity != null ? ` (${s.intensity}/100)` : ""}`)].join(" · ") || "Nenhum registro."}</p>
          </div>
        );
      })}
    </div>
  );
}

function SeriesLegend({ series, hidden, toggle, colorOf }: { series: PkSeries[]; hidden: string[]; toggle: (k: string) => void; colorOf: (i: number) => string | undefined }) {
  return (
    <ul className="mt-2 space-y-1 text-xs">
      {series.map((s, i) => (
        <li key={s.key} className="flex flex-wrap items-center gap-2">
          <button onClick={() => toggle(s.key)} className={`flex items-center gap-1.5 ${hidden.includes(s.key) ? "opacity-40" : ""}`}><span className="inline-block h-2 w-4 rounded" style={{ background: colorOf(i) }} />{s.label}</button>
          <Badge variant="outline" className="text-[10px]">{s.modelLabel}</Badge>
          <span className="text-muted-foreground">{s.notes.join(" ")}</span>
        </li>
      ))}
    </ul>
  );
}

function SessionCompare({ a, b }: { a: string; b: string }) {
  const { ws, data } = useApp();
  const build = (sess: string) => {
    const ds = ws.doses.filter((d) => d.session_id === sess && !d.archived);
    const start = Math.min(...ds.map((d) => Date.parse(d.at)));
    return { start, ...buildPkSeries(data, ds.map((d) => d.id), start + 72 * H) };
  };
  const A = build(a); const B = build(b);
  const span = 24;
  const rows = Array.from({ length: 145 }, (_, i) => {
    const h = (span * i) / 144;
    const r: Record<string, number> = { h: +h.toFixed(2) };
    A.series.forEach((s) => { r[`A:${s.key}`] = +pkValueAt(s, data, A.start + h * H).toFixed(3); });
    B.series.forEach((s) => { r[`B:${s.key}`] = +pkValueAt(s, data, B.start + h * H).toFixed(3); });
    return r;
  });
  return (
    <div className="h-72"><ResponsiveContainer>
      <LineChart data={rows} margin={{ left: 0, right: 16, top: 8, bottom: 0 }}>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
        <XAxis dataKey="h" unit=" h" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} /><Tooltip /><Legend wrapperStyle={{ fontSize: 11 }} />
        {A.series.map((s, i) => <Line key={`A${s.key}`} dataKey={`A:${s.key}`} name={`A · ${s.label}`} stroke={PALETTE[i % PALETTE.length]} dot={false} />)}
        {B.series.map((s, i) => <Line key={`B${s.key}`} dataKey={`B:${s.key}`} name={`B · ${s.label}`} stroke={PALETTE[i % PALETTE.length]} strokeDasharray="5 3" dot={false} />)}
      </LineChart>
    </ResponsiveContainer></div>
  );
}
