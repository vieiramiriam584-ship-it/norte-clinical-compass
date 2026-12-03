import {PairStudy} from "./PairStudy";
import type {AssessmentResult} from "@/lib/engine/interactions";
import type {AssessmentRow} from "@/lib/db/workspace";
import {fmtDateTime} from "@/lib/format";
import {ConfirmedInterpretation,PairReview} from "./PairReview";

export function InteractionOverview({result,patientId,assessments}:{result:AssessmentResult;patientId?:string;assessments:AssessmentRow[]}) {
  const ordered=[...result.pairs].sort((a,b)=>Number(!!b.rules.length)-Number(!!a.rules.length));
  const history=assessments.filter(a=>{const snap=a.snapshot;return !!patientId && snap && typeof snap==="object" && !Array.isArray(snap) && snap.patient_id===patientId && typeof snap.review_pair==="string";})
    .sort((a,b)=>b.created_at.localeCompare(a.created_at));
  return <section className="my-4 space-y-3 rounded-xl border bg-card p-4 sm:p-6">
    <h2 className="text-xl font-semibold">Interações identificadas</h2>
    <p className="text-xs text-muted-foreground">Análise automática das tomadas registradas até {fmtDateTime(new Date(result.referenceTime).toISOString())}.</p>
    {result.emergency.map(message=><p key={message} className="rounded border border-destructive p-2">{message}</p>)}
    {!ordered.length&&<p className="text-sm">Ainda não há duas substâncias identificadas para comparar neste horário.</p>}
    {ordered.map(pair=><article key={pair.canonicalKey} className="rounded-lg border p-3 text-sm">
      <strong>{pair.labelA} + {pair.labelB}</strong>{patientId && <ConfirmedInterpretation patientId={patientId} assessments={assessments} findingKey={pair.canonicalKey} exposures={[...pair.exposuresA,...pair.exposuresB]}/>}<PairStudy a={pair.labelA} b={pair.labelB}/>
      <p className="my-1 text-xs text-muted-foreground">{pair.rules.length?"Regra farmacológica":pair.evidence==="mecanistica"?"Hipótese mecanística":"Evidência insuficiente"} · Sobreposição temporal: {pair.temporal.status}</p>
      {pair.rules.map(rule=><div key={rule.id} className="mt-2"><strong>{rule.type} · {rule.severityLabel}</strong><p>{rule.possibleHarms||rule.mechanism}</p>{rule.source&&<details><summary>Fonte e evidência</summary><p>{rule.source} · {rule.evidenceQuality||rule.evidence}</p></details>}</div>)}
      {!pair.rules.length&&<p>{[...pair.mechanisms,...pair.additive,...pair.opposing].join(" · ")||"Sem regra específica para este par no catálogo consultado."}</p>}
      {patientId&&<details className="mt-2"><summary>Conferir ou revisar este par</summary><PairReview findingKey={pair.canonicalKey} title={pair.labelA+" + "+pair.labelB} exposures={[...pair.exposuresA,...pair.exposuresB]} original={pair} context={[pair.evidence,pair.temporal.status,"menor intervalo "+pair.temporal.intervalMin+" min",...pair.rules.map(r=>r.type+" · "+r.evidenceQuality),...pair.mechanisms,...pair.opposing].join(" · ")} patientId={patientId} assessments={assessments} time={result.referenceTime} version={result.engineVersion}/></details>}
    </article>)}
    {result.groups.map(group=><p key={group.label} className="text-sm"><strong>{group.label}</strong> · {group.statement}</p>)}
    {result.repeated.length>0&&<details><summary>Sobreposição de tomadas do mesmo medicamento ({result.repeated.length})</summary>{result.repeated.map(r=><p key={r.substanceId} className="my-1 text-sm">{r.statement}</p>)}</details>}
    <details className="border-t pt-2"><summary>Minhas revisões no prontuário ({history.length})</summary>
      {history.map(a=><p key={a.id} className="my-2 text-sm"><strong>{a.title}</strong> · {fmtDateTime(a.reference_time??a.created_at)}<br/>{a.note}</p>)}
      {!history.length&&<p className="text-sm">Nenhuma revisão salva.</p>}</details>
  </section>;
}
