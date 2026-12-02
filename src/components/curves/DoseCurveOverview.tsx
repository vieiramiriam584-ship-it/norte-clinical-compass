import {useState} from "react";
import {Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis} from "recharts";
import {relativeCurveAt} from "@/lib/pharma/curve-engine";
import {modeledPeakMinutes} from "@/lib/pharma/pk-models";
import type {CurveProfile} from "@/lib/pharma/types";
import {durationDiscrepancy, effectHeight, type EffectWindow} from "@/lib/engine/effect-window";

interface Item {
  id:string; label:string; at:number; color:string; profile:CurveProfile|null; windows:EffectWindow[];
}
const stamp=(t:number)=>new Date(t).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
const duration=(m:number)=>m%60===0 ? m/60+" h" : m+" min";

export function DoseCurveOverview({items}:{items:Item[]}) {
  const [id,setId]=useState("");
  const item=items.find(i=>i.id===id)??items[0];
  if(!item)return <p className="rounded-xl border p-4 text-sm">Nenhuma tomada neste período.</p>;
  const {profile,windows,at,color}=item;
  const reference=windows.find(w=>w.endRange||w.observedAt||w.onsetRange);
  const phase=windows.find(w=>w.end!=null && w.peak!=null && w.plateauEnd!=null && !durationDiscrepancy(w,reference));
  const peak=profile?modeledPeakMinutes(profile):phase?.peak;
  const halfLife=((profile?.halfLifeMin??0)+(profile?.halfLifeMax??0))/2;
  // Zoom the initial view to the rise and early decline. The advanced plot retains the full tail.
  const end=profile && peak!=null ? peak+Math.min(2*halfLife,Math.max(peak*2,60)) : phase?.end;
  const anchors=end && peak!=null ? [0,peak,...(profile?[]:[phase?.onset??0,phase?.plateauEnd??peak]),end] : [];
  const minutes=end && end>0 ? [...new Set([...Array.from({length:181},(_,i)=>i*end/180),...anchors])].sort((a,b)=>a-b) : [];
  const points=minutes.map(m=>({t:at+m*60000,value:100*(profile?relativeCurveAt(profile,m):phase?effectHeight(phase,m)??0:0)}));
  return <section className="my-4 space-y-4 rounded-xl border bg-card p-4 sm:p-6">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-semibold">Curva por tomada</h2>
      <p className="text-sm text-muted-foreground">{profile?"Exposição estimada em relação ao pico desta tomada.":phase?"Evolução relativa pelas fases cadastradas.":"Horários documentados para esta apresentação."}</p></div>
      <label className="grid gap-1 text-xs">Tomada<select className="max-w-full rounded-md border bg-background p-2 text-sm" value={item.id} onChange={e=>setId(e.target.value)}>
        {items.map(i=><option key={i.id} value={i.id}>{i.label}</option>)}</select></label></div>
    {points.length>0 && end!=null ? <div className="curve-plot h-60 rounded-xl border p-2 sm:h-72" role="img" aria-label={item.label+" · curva relativa modelada"}>
      <ResponsiveContainer width="100%" height="100%"><AreaChart data={points} margin={{top:24,right:22,bottom:4,left:0}}>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 6"/>
        <XAxis dataKey="t" type="number" domain={[at,at+end*60000]} tickFormatter={t=>new Date(t).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})} minTickGap={30} tick={{fontSize:11}}/>
        <YAxis domain={[0,100]} ticks={[0,50,100]} width={44} tickFormatter={v=>v+"%"} tick={{fontSize:11}}/>
        <Tooltip labelFormatter={t=>stamp(Number(t))} formatter={v=>[Math.round(Number(v))+"%","Índice relativo"]} contentStyle={{background:"#101a29",borderColor:"#39475a",color:"#ecf4ff"}}/>
        <Area dataKey="value" stroke={color} strokeWidth={3} fill={color} fillOpacity={0.13} isAnimationActive={false}/>
        {peak!=null&&<ReferenceLine x={at+peak*60000} stroke={color} strokeDasharray="3 5" label={{value:"Pico do modelo",position:"insideTopRight",fill:"#ecf4ff",fontSize:11}}/>}
      </AreaChart></ResponsiveContainer></div> :
      <p className="rounded-md bg-muted p-3 text-sm">Os dados desta apresentação ainda não permitem estimar o formato da curva.</p>}
    {reference && <div className="text-sm"><strong>{reference.label}</strong>
      <p className="text-muted-foreground">{reference.endRange?"Término de referência após a tomada · "+[...new Set(reference.endRange)].map(duration).join(" a "):reference.detail}</p></div>}
    {profile&&<p className="text-xs text-muted-foreground">O gráfico aproxima a subida e o início do declínio. A cauda completa está na análise avançada.</p>}
  </section>;
}
