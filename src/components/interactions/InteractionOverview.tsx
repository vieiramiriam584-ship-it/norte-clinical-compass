import {useState} from "react";
import {ClinicalWorkspaceEditor} from "@/components/ai/ClinicalWorkspaceEditor";
import {RowDialog} from "@/components/forms";
import {RULE_SPECS} from "./rule-specs";
import {severityRank} from "@/lib/domain";
import {PairStudy} from "./PairStudy";
import type {AssessmentResult} from "@/lib/engine/interactions";
import type {AssessmentRow,RuleRow} from "@/lib/db/workspace";
import {fmtDateTime} from "@/lib/format";
import {ConfirmedInterpretation,PairReview} from "./PairReview";

function atInstant(value:boolean|null){
  return value===true?"Sobreposição estimada":value===false?"Fora das janelas de sobreposição estimáveis":"Indeterminada neste horário";
}
type Pair = AssessmentResult["pairs"][number];

function timingGroup(pair: Pair) {
  if (pair.effectTemporal.activeAtReference === true) return "Efeitos com sobreposição estimada";
  if (pair.temporal.activeAtReference === true) return "Exposição PK sobreposta";
  if (pair.residualTemporal.activeAtReference === true) return "Sobreposição residual estimada";
  if ([pair.effectTemporal, pair.temporal, pair.residualTemporal].some(window => window.activeAtReference === null)) return "Cronologia indeterminada";
  return "Fora das janelas estimadas";
}

export function InteractionOverview({result,patientId,assessments,rules=[],currentOnly=false}:{result:AssessmentResult;patientId?:string;assessments:AssessmentRow[];rules?:RuleRow[];currentOnly?:boolean}) {
  const [editingPair,setEditingPair]=useState("");
  const rank=(p:AssessmentResult["pairs"][number])=>Math.max(0,...p.rules.map(r=>severityRank(r.severity)));
  const visiblePairs=currentOnly?result.pairs.filter(pair=>timingGroup(pair)!=="Fora das janelas estimadas"):result.pairs;
  const timingOrder = ["Efeitos com sobreposição estimada", "Exposição PK sobreposta", "Sobreposição residual estimada", "Cronologia indeterminada", "Fora das janelas estimadas"];
  const ordered=[...visiblePairs].sort((a,b)=>timingOrder.indexOf(timingGroup(a))-timingOrder.indexOf(timingGroup(b))||rank(b)-rank(a)||b.rules.length-a.rules.length);
  const history=assessments.filter(a=>{const snap=a.snapshot;return !!patientId && snap && typeof snap==="object" && !Array.isArray(snap) && snap.patient_id===patientId && typeof snap.review_pair==="string";})
    .sort((a,b)=>b.created_at.localeCompare(a.created_at));
  return <section className="my-4 space-y-3 rounded-xl border bg-card p-4 sm:p-6">
    <h2 className="text-xl font-semibold">Interações identificadas</h2>
    <p className="text-xs text-muted-foreground">Análise automática das tomadas registradas até {fmtDateTime(new Date(result.referenceTime).toISOString())}.</p>
    {result.emergency.map(message=><p key={message} className="rounded border border-destructive p-2">{message}</p>)}
    {!ordered.length&&<p className="text-sm">{currentOnly?"Nenhum par atual ou de cronologia indeterminada entre as tomadas consideradas.":"Ainda não há duas substâncias identificadas para comparar neste horário."}</p>}
    {currentOnly&&result.pairs.length>ordered.length&&<p className="text-xs text-muted-foreground">{result.pairs.length-ordered.length} par(es) fora das três janelas estimadas neste instante.</p>}
    {ordered.map(pair=><article key={pair.canonicalKey} className="rounded-lg border p-3 text-sm">
      <strong>{pair.labelA} + {pair.labelB}</strong><p className="text-sm font-medium text-primary">{timingGroup(pair)}</p>{patientId && <ConfirmedInterpretation patientId={patientId} assessments={assessments} findingKey={pair.canonicalKey} exposures={[...pair.exposuresA,...pair.exposuresB]}/>}<PairStudy a={pair.labelA} b={pair.labelB}/>
      {pair.rules.map(rule=>{
        const local=rules.find(r=>r.id===rule.id&&!r.archived);
        return <div key={rule.id} className="mt-2 space-y-1">
          <p className="text-xs text-muted-foreground">{local?"Regra da sua base":"Regra de referência"} · {rule.type}</p>
          <strong>{rule.severity==="evidencia_insuficiente"?"Gravidade sem classificação na sua base":"Gravidade potencial · "+rule.severityLabel}</strong>
          <p>{rule.possibleHarms||rule.mechanism}</p>
          {rule.possibleBenefits&&<p>Benefício possível descrito na regra · {rule.possibleBenefits}</p>}
          <details className="text-xs"><summary>Fonte, evidência e aplicabilidade</summary><dl className="mt-2 space-y-2">
            {[
              ["Base da evidência",rule.evidenceSummary||rule.evidenceQuality||rule.evidence],
              ["Mecanismo",rule.mechanism],["Relação com a dose",rule.doseRelation],["Via e formulação",rule.routeFormulationRelation],["Relação com o tempo",rule.timeRelation],
              ["Limitações",rule.limitations],["Fonte",rule.source||"Sem fonte registrada"]
            ].filter(([,v])=>v).map(([label,value])=><div key={label}><dt className="font-medium">{label}</dt><dd className="break-words">{label==="Fonte"&&/^https?:\/\/\S+$/.test(value!)?<a className="underline" target="_blank" rel="noreferrer" href={value}>Consultar fonte da regra</a>:value}</dd></div>)}
          </dl>{local&&<RowDialog table="interaction_rules" title="Editar regra da sua base" specs={RULE_SPECS} row={local as never} reasonField trigger={<button type="button" className="mt-2 text-primary underline">Editar regra e fonte</button>}/>}</details>
        </div>;
      })}
      {!pair.rules.length&&<p className="my-2">{[...pair.mechanisms,...pair.additive,...pair.opposing].join(" · ")||"A base ainda não contém uma regra aplicável a estas duas fichas."}</p>}
      <details className="my-2 text-xs"><summary className="cursor-pointer font-medium">Tomadas consideradas ({pair.exposuresA.length+pair.exposuresB.length})</summary>
        <ul className="mt-2 space-y-1">{result.participants.filter(part=>pair.exposuresA.includes(part.key)||pair.exposuresB.includes(part.key)).map(part=><li key={part.key}>{fmtDateTime(part.log.at)} · {part.substance.name} · {part.doseText} · {part.log.route||"via não informada"} · {part.log.formulation||"formulação não informada"}</li>)}</ul>
      </details>
      <div className="my-2 rounded-lg bg-muted/35 p-2 text-xs" aria-label="Sobreposição no horário de leitura">
        <strong>Sobreposição às {new Date(result.referenceTime).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",timeZone:"America/Sao_Paulo"})}</strong>
        <p>Exposição PK · {atInstant(pair.temporal.activeAtReference)}</p><p>Janelas de efeito · {atInstant(pair.effectTemporal.activeAtReference)}</p>
        <p>Componente residual · {atInstant(pair.residualTemporal.activeAtReference)}</p>
        <details><summary>Intervalos e limites do cálculo</summary>
          {([["PK",pair.temporal],["Efeito",pair.effectTemporal],["Residual",pair.residualTemporal]] as const).map(([label,window])=><div key={label}>{window.intervals.map((i,index)=><p key={index}>{label} · {fmtDateTime(new Date(i.startMs).toISOString())} até {fmtDateTime(new Date(i.endMs).toISOString())}{i.uncertain?" · intervalo incerto":""}</p>)}</div>)}
          <p>As janelas acompanham os desfechos documentados de cada tomada. A gravidade potencial vem da regra do par.</p>
          <p>Menor intervalo entre administrações registradas · {pair.temporal.intervalMin} min.</p>
          {[...new Set([...pair.temporal.limitations,...pair.effectTemporal.limitations,...pair.residualTemporal.limitations])].map(reason=><p key={reason}>{reason}</p>)}
        </details>
      </div>
      {patientId&&<details className="mt-2"><summary>Conferir ou revisar este par</summary><PairReview findingKey={pair.canonicalKey} title={pair.labelA+" + "+pair.labelB} exposures={[...pair.exposuresA,...pair.exposuresB]} original={pair} context={[pair.evidence,pair.temporal.status,"menor intervalo "+pair.temporal.intervalMin+" min",...pair.rules.map(r=>r.type+" · "+r.evidenceQuality),...pair.mechanisms,...pair.opposing].join(" · ")} patientId={patientId} assessments={assessments} time={result.referenceTime} version={result.engineVersion}/></details>}
      <button className="mt-2 text-xs font-medium text-primary underline" type="button" aria-expanded={editingPair===pair.canonicalKey} onClick={()=>setEditingPair(editingPair===pair.canonicalKey?"":pair.canonicalKey)}>Revisar regra geral deste par</button>
      {editingPair===pair.canonicalKey&&<ClinicalWorkspaceEditor key={pair.canonicalKey} pair={pair}/>}
    </article>)}
    {!currentOnly&&result.groups.map(group=><p key={group.label} className="text-sm"><strong>{group.label}</strong> · {group.statement}</p>)}
    {!currentOnly&&result.repeated.length>0&&<details><summary>Sobreposição de tomadas do mesmo medicamento ({result.repeated.length})</summary>{result.repeated.map(r=><p key={r.substanceId} className="my-1 text-sm">{r.statement}</p>)}</details>}
    <details className="border-t pt-2"><summary>Minhas revisões no prontuário ({history.length})</summary>
      {history.map(a=><p key={a.id} className="my-2 text-sm"><strong>{a.title}</strong> · {fmtDateTime(a.reference_time??a.created_at)}<br/>{a.note}</p>)}
      {!history.length&&<p className="text-sm">Nenhuma revisão salva.</p>}</details>
  </section>;
}
