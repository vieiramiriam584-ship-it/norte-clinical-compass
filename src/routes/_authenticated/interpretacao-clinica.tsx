import { useMemo,useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader, LoadingBlock } from "@/components/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useApp } from "@/lib/db/use-app";
import { fmtDateTime } from "@/lib/format";
import { evaluateClinicalHypotheses, type ClinicalObservation } from "@/lib/engine/clinical-hypotheses";
import { MoodCheckinDialog } from "@/components/journal/MoodCheckinDialog";

export const Route=createFileRoute("/_authenticated/interpretacao-clinica")({
  head:()=>({meta:[{title:"Interpretação clínica — Norte"}]}),
  component:ClinicalInterpretation,
});
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const num=(v:unknown):number|null=>typeof v==="number"&&Number.isFinite(v)?v:null;
function ClinicalInterpretation(){
  const {ws,data,isLoading}=useApp();
  const [days,setDays]=useState(30);
  const from=Date.now()-days*24*3_600_000;
  const exposures=useMemo(()=>ws.doses.filter(d=>!d.archived).map(d=>({id:d.id,at:d.at,name:d.substance_name,dose:d.is_unknown_dose?"desconhecida":(d.amount+" "+d.unit).trim(),route:d.route})),[ws.doses]);
  const observations=useMemo(()=>{
    const checks:ClinicalObservation[]=ws.checkins.map(c=>{
      const scores=obj(c.scores),sleep=obj(c.sleep);
      return {id:c.id,at:c.at,origin:"check-in",text:c.notes,
        anxiety:num(scores.ansiedade)??num(scores.anxiety),
        energy:num(scores.energia)??num(scores.energy),
        sleepQuality:num(scores.qualidade_sono)??num(scores.sleepQuality),
        sleepHours:num(sleep.hours),sleepLatencyMin:num(sleep.latencyMinutes)};
    });
    const notes:ClinicalObservation[]=ws.journal.flatMap(j=>{
      const items=Array.isArray(j.timed_notes)?j.timed_notes.filter((n):n is {at:string;text:string}=>!!n&&typeof n==="object"&&typeof (n as {text?:unknown}).text==="string"&&typeof (n as {at?:unknown}).at==="string"):[];
      return [{id:j.id,at:j.at,origin:"diário",text:j.body},...items.map((n,i)=>({id:j.id+":"+i,at:n.at,origin:"nota temporal",text:n.text}))];
    });
    return [...checks,...notes].filter(o=>Number.isFinite(Date.parse(o.at)));
  },[ws.checkins,ws.journal]);
  const filteredObservations=observations.filter(o=>Date.parse(o.at)>=from);
  const hypotheses=evaluateClinicalHypotheses(exposures,filteredObservations);
  if(isLoading)return <LoadingBlock/>;
  return <div>
    <PageHeader eyebrow="Análise longitudinal" title="Interpretação clínica" description="Hipóteses explicáveis geradas apenas quando há sintomas ou observações registrados. Sem diagnóstico automático e sem inferir causalidade pela simultaneidade."
      actions={<MoodCheckinDialog trigger={<Button>+ Registrar humor/sono</Button>}/>} />
    <div className="mb-4 flex flex-wrap gap-2">{[7,30,90,365].map(d=><Button key={d} size="sm" variant={days===d?"default":"outline"} onClick={()=>setDays(d)}>{d} dias</Button>)}<Button size="sm" variant="outline" asChild><Link to="/diario">Abrir diário</Link></Button></div>
    <p className="mb-4 text-sm text-muted-foreground">{exposures.length} exposições no histórico · {filteredObservations.length} observações nesta janela · {hypotheses.length} hipótese(s) temporais.</p>
    {!hypotheses.length?<section className="rounded-lg border border-border p-4">
      <h2 className="font-serif font-semibold">Nenhuma hipótese fundamentada em observações suficientes</h2>
      <p className="mt-1 text-sm text-muted-foreground">Registre sintomas, sono ou humor com horário. A ausência de um alerta nesta tela não significa ausência de interações, risco ou doença.</p>
    </section>:<div className="space-y-3">{hypotheses.map(h=>{
      const source=filteredObservations.find(o=>o.id===h.observedId);
      return <article key={h.key} className="rounded-lg border border-border p-4">
        <div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{h.system}</Badge><Badge variant="secondary">{h.confidence}</Badge></div>
        <h2 className="mt-2 font-serif text-lg font-semibold">{h.title}</h2>
        <p className="mt-2 text-xs text-muted-foreground">{source?fmtDateTime(source.at):""} · {source?.origin} · {h.sourceIds.length} exposição(ões) temporalmente relacionadas</p>
        <dl className="mt-3 space-y-2 text-sm">
          <div><dt className="font-semibold">Dado observado</dt><dd className="whitespace-pre-wrap">{h.observed}</dd></div>
          <div><dt className="font-semibold">Exposição antecedente</dt><dd>{h.exposure}</dd></div>
          <div><dt className="font-semibold">Interpretação mecanística possível</dt><dd>{h.explanation}</dd></div>
          <div><dt className="font-semibold">Incertezas e fatores de confusão</dt><dd className="text-muted-foreground">{h.uncertainty}</dd></div>
          <div><dt className="font-semibold">Fontes das fichas correspondentes</dt><dd className="text-muted-foreground">{(()=>{
            const refs=[...new Map(h.sourceIds.flatMap(id=>{
              const log=data.logs.find(l=>l.id===id);
              const substance=data.substances.find(s=>s.id===log?.substanceId);
              return substance?(substance.sourceLinks||[]).filter(u=>/^https:\/\//.test(u)).map(url=>[url,substance.name] as const):[];
            })).entries()];
            return refs.length?<div className="flex flex-wrap gap-2">{refs.slice(0,6).map(([url,label])=><a key={url} className="underline underline-offset-2" href={url} target="_blank" rel="noreferrer">Fonte de {label}</a>)}</div>:"Não há monografia vinculada para estas exposições; a hipótese permanece exploratória.";
          })()}</dd></div>
        </dl>
      </article>;
    })}</div>}
    <section className="mt-4 rounded-lg border border-border p-4 text-sm">
      <h2 className="font-semibold">Critérios de interpretação</h2>
      <p className="mt-1 text-muted-foreground">A ferramenta verifica precedência de exposição e observações autorrelatadas; não quantifica a fração ativa ou afirma que um medicamento causou o sintoma. Dose, via, formulação, meia-vida, tolerância, perfil individual, sono basal, doença e outras causas devem ser analisados antes de qualquer conclusão.</p>
      <p className="mt-2 text-muted-foreground">Para interações farmacológicas documentadas e advertências críticas, consulte o painel de curvas e interações. Eventos de alto risco requerem avaliação clínica, independentemente das hipóteses geradas aqui.</p>
    </section>
  </div>;
}
