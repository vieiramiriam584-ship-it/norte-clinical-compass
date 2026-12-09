import type {activeEffectGroups} from "@/lib/engine/active-effects";
import {clinicalEffectReference} from "@/lib/engine/clinical-forecast";
import {stamp} from "./TimeNavigation";
import {percent,quantity} from "./DailyDoseCard";

export function ActiveEffects({groups,onInspect}:{groups:ReturnType<typeof activeEffectGroups>;onInspect?:(dose:ReturnType<typeof activeEffectGroups>[number]["rows"][number]["dose"])=>void}){
  return <section><h3 className="mb-2 font-semibold">Substâncias em janela de efeito</h3>
    {!groups.length&&<p className="text-sm text-muted-foreground">Nenhuma tomada com janela de efeito identificada neste horário.</p>}
    <div className="grid gap-2 sm:grid-cols-2">{groups.map(({series,rows,peakRow,peakTimes,total})=>{
      const reference=clinicalEffectReference(series.name,series.route);
      return <article key={series.key} className="rounded-xl border bg-background p-3 text-sm">
        <strong>{series.name} · {series.route}</strong><p>{series.formulation} · Dose registrada: {total}</p>
        <p className="mt-2"><strong className="text-xl">{percent(peakRow.fraction)}</strong> {peakRow.fraction===null?"Amplitude sem estimativa":"do pico do traçado"} · {peakRow.phase}</p>
        <p className="text-xs">{peakRow.window?.label} · {peakTimes.length?"Pico de referência "+peakTimes.map(stamp).join(" – "):"Pico sem horário documentado"} · tomada de {stamp(peakRow.at)}</p>
        {reference&&<p className="mt-2 text-xs">Efeitos possíveis descritos para a substância: {reference.effects.join(" ")}. {reference.source&&<a className="underline" href={reference.source.url}>{reference.source.label}</a>}</p>}
        <details className="mt-2 text-xs"><summary>Tomadas e referência ({rows.length})</summary>{rows.map(r=><p key={r.dose.id}>{stamp(r.at)} · {quantity(r.dose)} {onInspect&&<button className="underline" onClick={()=>onInspect(r.dose)}>Revisar esta tomada</button>}</p>)}<p>{peakRow.window?.detail}</p>{peakRow.window?.source&&<p className="break-words">{peakRow.window.source}</p>}</details>
      </article>;
    })}</div></section>;
}
