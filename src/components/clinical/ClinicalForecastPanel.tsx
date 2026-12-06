import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { buildClinicalForecast, type ClinicalDose } from "@/lib/engine/clinical-forecast";
import { CLINICAL_ZONE } from "@/lib/engine/clinical-workbench";

const formatDate=(iso:string)=>new Date(iso).toLocaleString("pt-BR",{timeZone:CLINICAL_ZONE,day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
const formatHours=(hours:number)=>Number(hours.toFixed(2)).toLocaleString("pt-BR")+" h";

/** Clinical interpretation is read-only and never changes exposure records or risk rules. */
export function ClinicalForecastPanel({ doses, referenceTime, compact=false }:{
  doses:readonly ClinicalDose[]; referenceTime:number; compact?:boolean;
}){
  const [lookback,setLookback]=useState(72);
  const result=useMemo(()=>buildClinicalForecast(doses,referenceTime,lookback),[doses,referenceTime,lookback]);
  return <section className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-3 sm:p-5" aria-label="Interpretação farmacológica temporal">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">PharmCore · análise interpretativa</p>
        <h3 className="text-lg font-semibold">Efeitos possíveis por horário e redoses</h3>
        <p className="mt-1 text-xs text-muted-foreground">Referência: {formatDate(new Date(referenceTime).toISOString())} · {CLINICAL_ZONE}. Interpretação qualitativa, separada dos gráficos PK, de efeitos declarados e de achados observados.</p>
      </div>
      <label className="text-xs">Histórico considerado
        <select aria-label="Período da interpretação" value={lookback} onChange={e=>setLookback(Number(e.target.value))}
          className="mt-1 block min-h-10 rounded-lg border border-border bg-background px-2 text-sm">
          {[12,24,48,72,168].map(hours=><option key={hours} value={hours}>Últimas {hours} h</option>)}
        </select>
      </label>
    </div>
    <p className="text-xs text-muted-foreground">A existência de um efeito conhecido não determina que ele esteja presente neste instante. Não existem escores individuais de sedação, dissociação, euforia ou segurança derivados automaticamente de mg.</p>
    {!result.groups.length&&<p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">Nenhuma administração válida no intervalo escolhido. Verifique o histórico, a data e a identidade do paciente.</p>}
    {!!result.contextNotes.length&&<div className="space-y-2" aria-label="Coexposições a contextualizar">
      {result.contextNotes.map(note=><p key={note} className="rounded-lg border p-3 text-sm">{note}</p>)}
    </div>}
    <div className={compact?"space-y-3":"grid gap-3 lg:grid-cols-2"}>
      {result.groups.map(group=><article key={group.id} className="min-w-0 space-y-3 rounded-xl border border-border p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div><h4 className="font-semibold">{group.name} · {group.route}</h4>
            <p className="text-xs text-muted-foreground">{group.doseCount} administração(ões) no intervalo · {group.totalMg===null?"total quantitativo não calculável":group.totalMg.toLocaleString("pt-BR")+" mg registrados"}</p></div>
          <span className="rounded-md border px-2 py-1 text-[11px] text-muted-foreground">Análise qualitativa</span>
        </div>
        <p className="text-sm">{group.interpretation}</p>
        <details className="rounded-lg bg-muted/30 p-3" open={!compact}>
          <summary className="cursor-pointer text-sm font-medium">Contribuições das tomadas ({group.entries.length})</summary>
          <ol className="mt-2 space-y-2">
            {group.entries.map((entry,i)=><li key={entry.id} className="border-l-2 border-primary/50 pl-3 text-xs">
              <strong>{i+1}. {formatDate(entry.at)} · {entry.amount}</strong>
              <p className="text-muted-foreground">Decorridas {formatHours(entry.hoursSince)} na referência analisada.</p>
              <p className="mt-1">{entry.timing}</p>
            </li>)}
          </ol>
        </details>
        {!!group.effects.length&&<div className="space-y-2">
          <h5 className="text-sm font-semibold">Fenômenos farmacológicos a considerar</h5>
          {group.effects.map(e=><details key={e.name} className="rounded-lg border p-2" open={!compact&&e.name==="Sedação e sonolência"}>
            <summary className="cursor-pointer text-sm font-medium">{e.name} <span className="ml-1 text-[11px] font-normal text-muted-foreground">· {e.status==="hipotese"?"hipótese, não previsível":"potencial documentado"}</span></summary>
            <p className="mt-2 text-sm">{e.experience}</p>
            <p className="mt-1 text-xs text-muted-foreground">Mecanismo: {e.mechanism}</p>
            {e.qualification&&<p className="mt-1 text-xs">{e.qualification}</p>}
          </details>)}
        </div>}
        <details className="text-xs"><summary className="cursor-pointer font-medium">Observações úteis, fonte e limitações</summary>
          <p className="mt-2 font-medium">Indicadores a documentar</p>
          <p>{group.observations.join(" · ")}</p>
          <p className="mt-2 text-muted-foreground">{group.limitation}</p>
          {group.source&&<p className="mt-2"><a className="underline" href={group.source.url} target="_blank" rel="noopener noreferrer">{group.source.label}</a></p>}
        </details>
      </article>)}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <span>{result.excludedFuture>0?result.excludedFuture+" registro(s) posterior(es) à referência não incluídos. ":""}A análise não cria nem edita administrações.</span>
      <div className="flex flex-wrap gap-3"><Link to="/diario" className="underline">Registrar efeitos observados</Link><Link to="/interacoes" className="underline">Interações documentadas</Link></div>
    </div>
  </section>;
}
