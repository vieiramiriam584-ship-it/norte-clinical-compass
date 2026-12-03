import {useState,type ReactNode} from "react";
import {Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis} from "recharts";
import {relativeCurveAt} from "@/lib/pharma/curve-engine";
import {modeledPeakMinutes} from "@/lib/pharma/pk-models";
import type {CurveProfile} from "@/lib/pharma/types";
import {durationDiscrepancy, effectHeight, type EffectWindow} from "@/lib/engine/effect-window";
import {schematicHeight, schematicPeakMinute} from "@/lib/engine/effect-schematic";
import {clock, stamp} from "./TimeNavigation";

interface Item {
  id:string; label:string; at:number; color:string; profile:CurveProfile|null; windows:EffectWindow[];
}
const duration=(m:number)=>m%60===0 ? m/60+" h" : m+" min";
const isCommunity=(w:EffectWindow)=>w.evidence==="community"||w.schematic?.provenance==="referencia_comunitaria";
const origin=(w:EffectWindow)=>isCommunity(w)?"Referência comunitária · índice temporal visual"
  :w.schematic?.provenance==="perfil_cadastrado"?"Fases pessoais cadastradas · índice temporal visual"
  :w.schematic?.provenance==="exemplo_visual"?"Exemplo visual · sem validação PK/PD":"Fases documentadas · índice temporal visual";
function drawable(w:EffectWindow):boolean {
  if(w.schematic)return w.schematic.points.length>=2&&w.schematic.points.every(([minute,height],i,points)=>
    Number.isFinite(minute)&&minute>=0&&Number.isFinite(height)&&height>=0&&height<=1&&(i===0||minute>points[i-1][0]));
  return [w.onset,w.peak,w.plateauEnd,w.end].every(value=>typeof value==="number"&&Number.isFinite(value))&&
    w.onset>=0&&w.peak!>w.onset&&w.plateauEnd!>=w.peak!&&w.end!>w.plateauEnd!;
}

export function DoseCurveOverview({items,doseActions}:{items:Item[];doseActions?:(id:string)=>ReactNode}) {
  const [id,setId]=useState("");
  const [choices,setChoices]=useState<Record<string,string>>({});
  const item=items.find(i=>i.id===id)??items[0];
  if(!item)return <p className="rounded-xl border p-4 text-sm">Nenhuma tomada neste período.</p>;
  const {profile:availableProfile,windows,at,color}=item;
  const reference=windows.find(w=>!w.schematic&&(w.endRange||w.observedAt||w.onsetRange));
  const candidates=windows.filter(drawable);
  const personal=candidates.find(w=>w.schematic?.provenance==="perfil_cadastrado");
  const fallback=personal??candidates.find(w=>!w.schematic&&!isCommunity(w))
    ??candidates.find(isCommunity)??candidates.find(w=>w.schematic?.provenance!=="exemplo_visual");
  // Examples stay opt-in. A duration discrepancy is shown for review; it does
  // not erase the configured phase curve or replace its documented timings.
  const selected=candidates.find(w=>w.label===choices[item.id]);
  const profile=selected?null:availableProfile;
  const phase=profile?undefined:selected??fallback;
  const discrepancy=durationDiscrepancy(personal??phase??null,reference);
  const peak=profile?modeledPeakMinutes(profile):phase?.schematic?schematicPeakMinute(phase.schematic.points):phase?.peak;
  const halfLife=((profile?.halfLifeMin??0)+(profile?.halfLifeMax??0))/2;
  // Zoom PK to the rise and early decline; phase drawings retain every saved anchor.
  const end=profile&&peak!=null?peak+Math.min(2*halfLife,Math.max(peak*2,60))
    :phase?.schematic?.points.at(-1)?.[0]??phase?.end;
  const anchors=end&&peak!=null?[0,peak,...(profile?[]:phase?.schematic?.points.map(p=>p[0])??[phase?.onset??0,phase?.plateauEnd??peak]),end]:[];
  const minutes=end&&end>0?[...new Set([...Array.from({length:181},(_,i)=>i*end/180),...anchors])].sort((a,b)=>a-b):[];
  const points=minutes.map(m=>{
    const value=profile?relativeCurveAt(profile,m):phase?.schematic?schematicHeight(phase.schematic.points,m):phase?effectHeight(phase,m)??0:null;
    return {t:at+m*60000,value:value===null?null:100*value};
  });
  const hasChoice=Boolean(availableProfile)||Boolean(phase);
  const choiceCount=candidates.length+(availableProfile?1:0);
  const description=profile?"Exposição estimada em relação ao pico desta tomada."
    :phase?isCommunity(phase)?"Cronologia subjetiva editorial. A altura é normalizada e não varia com a dose.":"Formato temporal das fases selecionadas; a altura não mede a resposta individual."
    :"Horários documentados para esta apresentação.";
  return <section className="my-4 min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-6" aria-label="Curva por tomada">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-semibold">Curva por tomada</h2>
      <p className="text-sm text-muted-foreground">{description}</p></div>
      <div className="flex min-w-0 max-w-full flex-wrap gap-3">
        <label className="grid min-w-0 max-w-full gap-1 text-xs">Tomada<select className="min-w-0 max-w-full rounded-md border bg-background p-2 text-sm" value={item.id} onChange={e=>setId(e.target.value)}>
          {items.map(i=><option key={i.id} value={i.id}>{i.label}</option>)}</select></label>
        {(choiceCount>1||!hasChoice&&choiceCount>0)&&<label className="grid min-w-0 max-w-full gap-1 text-xs">Curva<select className="min-w-0 max-w-full rounded-md border bg-background p-2 text-sm"
          value={profile?"__pk":phase?.label??""} onChange={e=>{const value=e.target.value;setChoices(previous=>({...previous,[item.id]:value}));}}>
          {!hasChoice&&<option value="" disabled>Escolher uma curva</option>}
          {availableProfile&&<option value="__pk">Exposição PK · perfil disponível</option>}
          {candidates.map(w=><option key={w.label} value={w.label}>{w.label}</option>)}
        </select></label>}
      </div></div>
    {phase&&<p className="text-sm font-medium" data-testid="dose-curve-origin">{origin(phase)}</p>}
    {points.length>0&&end!=null?<div className="curve-plot h-60 rounded-xl border p-2 sm:h-72" role="img" aria-label={item.label+" · "+(phase?origin(phase):"exposição relativa modelada")}>
      <ResponsiveContainer width="100%" height="100%"><AreaChart data={points} margin={{top:24,right:22,bottom:4,left:0}}>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 6"/>
        <XAxis dataKey="t" type="number" domain={[at,at+end*60000]} tickFormatter={clock} minTickGap={30} tick={{fontSize:11}}/>
        <YAxis domain={[0,100]} ticks={[0,50,100]} width={44} tickFormatter={v=>String(v)+(phase?"":"%")} tick={{fontSize:11}}/>
        <Tooltip labelFormatter={t=>stamp(Number(t))} formatter={v=>[Math.round(Number(v))+(phase?" pontos gráficos":"%"),phase?"Índice temporal visual (não intensidade)":"Índice relativo de exposição"]} contentStyle={{background:"#101a29",borderColor:"#39475a",color:"#ecf4ff"}}/>
        <Area type="linear" dataKey="value" stroke={color} strokeWidth={3} strokeDasharray={phase?.schematic?"6 3":undefined} fill={color} fillOpacity={0.13} isAnimationActive={false}/>
        {peak!=null&&<ReferenceLine x={at+peak*60000} stroke={color} strokeDasharray="3 5" label={{value:phase?"Topo do desenho":"Pico do modelo",position:"insideTopRight",fill:"#ecf4ff",fontSize:11}}/>}
      </AreaChart></ResponsiveContainer></div>:
      <p className="rounded-md bg-muted p-3 text-sm">Os dados desta apresentação ainda não permitem estimar o formato da curva.</p>}
    {phase&&<div className="space-y-2 break-words text-xs text-muted-foreground">
      {isCommunity(phase)&&<p>Referência comunitária editorial, sem validação PK/PD individual. O topo de 100 pontos é apenas a referência do desenho; não representa eficácia, ocupação, dose absorvida ou segurança.</p>}
      <p>Fonte: {/^https?:\/\/\S+$/.test(phase.source)?<a className="underline" href={phase.source} target="_blank" rel="noreferrer">{isCommunity(phase)?/psychonautwiki/i.test(phase.source)?"PsychonautWiki · cronologia editorial":"Fonte comunitária da cronologia":"Fonte da cronologia"}</a>:phase.source||"Não informada na ficha."}</p>
      {phase.otherSources?.map(source=><a className="mr-3 inline-block underline" key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.label}</a>)}
      <details><summary className="cursor-pointer text-primary">Parâmetros e limites desta curva</summary><p className="mt-2">{phase.detail}</p></details>
    </div>}
    {discrepancy&&<p role="status" className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-xs">{discrepancy} A curva cadastrada permanece disponível com os valores originais.</p>}
    {reference&&<div className="text-sm"><strong>{reference.label}</strong>
      <p className="text-muted-foreground">{reference.endRange?"Término de referência após a tomada · "+[...new Set(reference.endRange)].map(duration).join(" a "):reference.detail}</p></div>}
    {profile&&<p className="text-xs text-muted-foreground">O gráfico aproxima a subida e o início do declínio. A cauda completa está na análise avançada.</p>}
    {doseActions&&<details key={item.id} className="rounded border p-3 text-sm"><summary className="cursor-pointer font-medium text-primary">Corrigir tomada e revisar parâmetros</summary><div className="mt-3">{doseActions(item.id)}</div></details>}
    <p className="text-xs text-muted-foreground">Horários em America/Sao_Paulo.</p>
  </section>;
}
