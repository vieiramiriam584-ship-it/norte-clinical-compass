import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { buildClinicalForecast, type ClinicalDose } from "@/lib/engine/clinical-forecast";
import { CLINICAL_ZONE } from "@/lib/engine/clinical-workbench";
import { Section } from "@/components/kit";

const fmt = (iso: string) => new Date(iso).toLocaleString("pt-BR", {
  timeZone: CLINICAL_ZONE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
});
const elapsed = (hours: number) => hours < 1 ? Math.round(hours * 60) + " min" :
  hours.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " h";
const mg = (amount: number) => amount.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + " mg";

/** Read-only qualitative pharmacology. Separate from validated PK and adjudicated interactions. */
export function ClinicalTemporalInsights({ doses, referenceTime, lookbackHours = 72, compact = false, observedUntil, observations = [], activeDoseIds }: {
  doses: readonly ClinicalDose[]; referenceTime: number; lookbackHours?: number; compact?: boolean;
  observedUntil?:number; observations?:readonly {id:string;at:number;kind:string;label:string;detail?:string}[]; activeDoseIds?:readonly string[];
}) {
  const cutoff=observedUntil??referenceTime;
  const analysisTime=Math.min(referenceTime,cutoff);
  const eligibleDoses=useMemo(()=>activeDoseIds?doses.filter(dose=>activeDoseIds.includes(dose.id)):doses,[doses,activeDoseIds]);
  const report = useMemo(() => buildClinicalForecast(eligibleDoses, analysisTime, lookbackHours), [eligibleDoses, analysisTime, lookbackHours]);
  const recorded=observations.filter(o=>Number.isFinite(o.at)&&o.at<=analysisTime&&o.at>=analysisTime-lookbackHours*3600000).sort((a,b)=>b.at-a.at);
  if(referenceTime>cutoff)return <Section title="Projeção gráfica" description="O cursor está no futuro. A interpretação clínica de observações fica restrita a registros já ocorridos."><span/></Section>;
  if (!report.groups.length) return <Section title="Interpretação temporal dos efeitos possíveis" description={activeDoseIds?"Nenhuma administração com janela modelada ativa neste instante. O histórico foi preservado; resíduos são consultados na análise avançada.":"Nenhuma administração elegível no período selecionado. Isso não exclui exposição anterior ou outros efeitos."}><span/></Section>;
  return <Section title="Interpretação temporal dos efeitos possíveis"
    description={"Análise qualitativa · " + new Date(referenceTime).toLocaleString("pt-BR", {timeZone:CLINICAL_ZONE, dateStyle:"short", timeStyle:"short"}) +
      " · dados registrados, não previsão individual de intensidade ou probabilidade."}>
    <div className="space-y-3" data-testid="clinical-temporal-insights">
      {observations.length>0&&<details className="rounded-lg border p-3 text-sm"><summary className="cursor-pointer font-semibold">Registros clínicos anteriores ao cursor ({recorded.length})</summary>
        {recorded.length===0?<p className="mt-2 text-muted-foreground">Sem observações no período.</p>:<ol className="mt-2 space-y-2">{recorded.slice(0,8).map(o=><li key={o.id} className="border-l-2 pl-2"><strong>{fmt(new Date(o.at).toISOString())} · {o.kind}</strong><p>{o.label}</p>{o.detail&&<p className="text-xs text-muted-foreground">{o.detail}</p>}</li>)}</ol>}
        <p className="mt-2 text-xs text-muted-foreground">São registros observados, não efeitos atribuídos automaticamente a uma substância.</p></details>}
      {report.groups.map(group => <article key={group.id} className="rounded-xl border border-border bg-card p-3 sm:p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-semibold">{group.name} · {group.formulation} · {group.route}</h3>
          <span className="text-xs text-muted-foreground">{group.doseCount} tomada(s) · {group.totalMg == null ? "total indeterminado" : mg(group.totalMg)}</span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{group.recentDoseCount} tomada(s) nas últimas 24 h dentro da janela selecionada · {group.recentTotalMg==null?"quantidade indeterminada":mg(group.recentTotalMg)}</p>
        <p className="mt-2 text-sm">{group.interpretation}</p>
        <details className="mt-2 rounded-lg border p-2 text-xs" open={!compact && group.entries.length <= 4}>
          <summary className="cursor-pointer font-medium">Administrações e fases ({group.entries.length})</summary>
          <ol className="mt-2 space-y-2">{group.entries.map(entry => <li key={entry.id} className="border-l-2 pl-2">
            <strong>{fmt(entry.at)}</strong> · {entry.amount} · há {elapsed(entry.hoursSince)}{entry.intervalHours!=null?" · intervalo da tomada anterior: "+elapsed(entry.intervalHours):""}
            <p className="text-muted-foreground">{entry.timing}</p>
          </li>)}</ol>
        </details>
        <div className="mt-3 space-y-2">
          <h4 className="text-sm font-semibold">O que poderia ser percebido</h4>
          {group.effects.length ? group.effects.map(effect => <div key={effect.name} className="rounded-lg bg-muted/30 p-2 text-sm">
            <div className="flex flex-wrap gap-2 items-baseline">
              <strong>{effect.name}</strong>
              <span className="text-xs text-muted-foreground">{effect.status === "hipotese" ? "Hipótese a investigar" : "Potencial farmacológico documentado"}</span>
            </div>
            <p className="mt-1">{effect.experience}</p>
            <p className="mt-1 text-xs text-muted-foreground">Mecanismo: {effect.mechanism}</p>
            {effect.qualification && <p className="mt-1 text-xs text-muted-foreground">{effect.qualification}</p>}
          </div>) : <p className="text-sm text-muted-foreground">Sem monografia específica vinculada. Não são atribuídos efeitos automaticamente.</p>}
        </div>
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer">O que observar, evidências e limites</summary>
          <p className="mt-2">{group.observations.join(" · ")}</p>
          <p className="mt-2 text-muted-foreground">{group.limitation}</p>
          {group.source && <a href={group.source.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block underline">Fonte: {group.source.label}</a>}
        </details>
      </article>)}
      {report.contextNotes.length > 0 && <aside aria-label="Contexto de coexposição" className="rounded-lg border p-3">
        <h3 className="font-semibold text-sm">Coexposições a investigar</h3>
        {report.contextNotes.map((note, i) => <p key={i} className="mt-2 text-sm">{note}</p>)}
        <Link to="/interacoes" className="mt-2 inline-block text-xs underline">Abrir análise de interações temporais</Link>
      </aside>}
      <p className="text-xs text-muted-foreground">As tomadas são eventos separados. Não há inferência de concentração plasmática real, receptor ocupado, grau de sedação, causalidade, nem risco numérico. Para a discussão clínica, confronte o modelo com sinais vitais, tolerância, cronologia, check-ins e efeitos observados.</p>
      {report.excludedFuture > 0 && <p className="text-xs text-muted-foreground">{report.excludedFuture} registro(s) posterior(es) ao instante analisado não entram nesta interpretação.</p>}
    </div>
  </Section>;
}
