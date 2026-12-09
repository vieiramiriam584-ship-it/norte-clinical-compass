import {PairStudy} from "./PairStudy";
import { ConfirmedInterpretation, PairReview } from "./PairReview";
import type { AssessmentRow } from "@/lib/db/workspace";
import { Badge } from "@/components/ui/badge";
import { EmergencyBanner, Section, SeverityBadge } from "@/components/kit";
import type { AssessmentResult, RuleView } from "@/lib/engine/interactions";
import { fmtDateTime } from "@/lib/format";
import { positionLabel } from "@/lib/domain";

const EVID: Record<string, string> = { especifica: "Evidência específica para o par", mecanistica: "Inferência mecanística sem confirmação", insuficiente: "Informações insuficientes" };

function Rule({ r }: { r: RuleView }) {
  const rows: Array<[string, string]> = [
    ["Mecanismo", r.mechanism], ["Evidência", [r.evidence, r.evidenceQuality].filter(Boolean).join(" · ")], ["Possíveis danos", r.possibleHarms],
    ["Possíveis efeitos/benefícios", r.possibleBenefits], ["Cardiovascular", r.cardiovascular], ["Respiratório", r.respiratory], ["Neurológico", r.neurological],
    ["Outros efeitos", r.otherEffects], ["Relação com dose", r.doseRelation], ["Relação com tempo", r.timeRelation], ["Via/formulação", r.routeFormulationRelation],
    ["Fatores modificadores", r.modifyingFactors], ["Relevância clínica", r.clinicalRelevance], ["Conduta de avaliação", r.assessmentConduct], ["Cautela", r.caution],
    ["Fonte", r.source], ["Limitações", r.limitations],
  ];
  return (
    <div className="rounded-md border border-border bg-background p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2"><SeverityBadge severity={r.severity} /><Badge variant="outline">{r.type}</Badge>{r.domain && <Badge variant="outline">{r.domain}</Badge>}<Badge variant="secondary" className="text-[10px]">{r.specificity === "par" ? "regra específica" : "regra por classe"}</Badge>{r.reviewStatus && <span className="text-[11px] text-muted-foreground">{r.reviewStatus}</span>}</div>
      {r.nonNeutralization && <p className="mb-2 rounded bg-sev-severe/10 p-2 text-sm"><strong>Não neutralização:</strong> {r.nonNeutralization}</p>}
      <dl className="grid gap-x-4 gap-y-1 text-sm md:grid-cols-[180px_1fr]">{rows.filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></div>)}</dl>
    </div>
  );
}

export function AssessmentView({ res, review, activeWindow=false }: { activeWindow?:boolean; res: AssessmentResult; review?: {patientId:string; assessments:AssessmentRow[]} }) {
  const distinctCount = new Set(res.participants.map(p=>p.substance.id)).size;
  const routeCount = new Set(res.participants.map(p=>p.log.route.toLowerCase())).size;
  return (
    <div className="space-y-4">
      <p className="text-sm font-medium">{res.participants.length} administrações · {distinctCount} substância(s) canônica(s) · {routeCount} via(s)</p>
      {!activeWindow&&res.repeated.map(r=><Section key={r.substanceId} title="Administrações repetidas da mesma substância">
        <p className="text-sm">{r.statement}</p><p className="mt-2 text-xs text-muted-foreground">Intervalos registrados: {r.intervalsMin.join(' / ')} min. Quantidades por via não equivalem à biodisponibilidade sistêmica.</p>
      </Section>)}
      {res.emergency.length > 0 && <EmergencyBanner items={res.emergency} />}
      <Section title="Resumo" actions={res.maxSeverity==="evidencia_insuficiente"?<Badge variant="outline">Gravidade do par não quantificada</Badge>:<SeverityBadge severity={res.maxSeverity} />} description={`Referência: ${fmtDateTime(new Date(res.referenceTime).toISOString())} · motor ${res.engineVersion}`}>
        <div className="grid gap-4 md:grid-cols-2">
          <div><p className="eyebrow mb-1">Risco potencial (regras e mecanismos)</p>{res.potentialRisks.length ? <ul className="list-disc space-y-0.5 pl-5 text-sm">{res.potentialRisks.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="text-sm text-muted-foreground">Nenhum risco documentado nas regras cadastradas.</p>}</div>
          <div><p className="eyebrow mb-1">Achados observados (registros reais — associação temporal, não causalidade)</p>{res.observed.length ? <ul className="list-disc space-y-0.5 pl-5 text-sm">{res.observed.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="text-sm text-muted-foreground">Nenhum sinal vital ou sintoma registrado na janela.</p>}</div>
        </div>
        {res.nonNeutralization.length > 0 && <div className="mt-3 rounded-md border border-sev-severe/40 bg-sev-severe/5 p-3"><p className="eyebrow mb-1">Efeitos opostos não neutralizam toxicidade</p><ul className="list-disc space-y-0.5 pl-5 text-sm">{res.nonNeutralization.map((x) => <li key={x}>{x}</li>)}</ul></div>}
      </Section>
      {!activeWindow&&<Section title="Participantes e exposição no momento de referência">
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{res.participants.map((p) => (
          <div key={p.key} className="rounded-md border border-border p-3 text-sm">
            <p className="font-medium">{p.substance.name} {p.hypothetical && <Badge variant="outline" className="ml-1 text-[10px]">hipotética</Badge>}</p>
            <p className="font-data text-xs text-muted-foreground">{fmtDateTime(p.log.at)} · {p.doseText}</p>
            <p className="mt-1 text-xs">Fase PK · <strong>{p.pkDisplay ?? p.phase}</strong>{p.residual != null ? ` · exposição relativa ${p.residual.toFixed(2)}` : ""}</p>
            {p.productExposure&&<p className="text-xs">{p.productExposure}</p>}
            <p className="text-xs">Efeito clínico · {p.clinicalDisplay || "cronologia específica indisponível"}</p>
            {p.doseFlags.length > 0 && <p className="text-xs text-sev-moderate">{p.doseFlags.join(" · ")}</p>}
            {p.repeatedIn24h > 1 && <p className="text-xs">{p.repeatedIn24h} administrações em 24 h (acúmulo possível)</p>}
            {p.tolerance.length > 0 && <p className="text-xs">Tolerância: {p.tolerance.join("; ")}</p>}
            {p.effects.some((e) => e.intensity > 0)
              ? <div className="mt-1"><p className="text-[11px] text-muted-foreground">Descrições da ficha, não sintomas individuais previstos</p><div className="flex flex-wrap gap-1">{p.effects.filter((e) => e.intensity > 0).slice(0, 8).map((e) => <Badge key={e.name} variant="secondary" className="text-[10px]">{e.name}</Badge>)}</div></div>
              : p.effects.length > 0 && <p className="mt-1 text-[11px] text-muted-foreground">{p.effects.length} efeito(s) documentado(s) sem intensidade 0–100 na ficha.</p>}
          </div>
        ))}</div>
      </Section>}
      {res.pairs.length>0&&<Section title="Síntese cronofarmacológica dos pares" description="Relaciona dose registrada, intervalo, fase e índice relativo dos perfis PK; não prevê ocupação de receptor, intensidade de euforia ou gravidade individual.">
        <div className="space-y-3">{res.pairs.map(pair=>{
          const a=res.participants.filter(x=>x.substance.id===pair.a);
          const b=res.participants.filter(x=>x.substance.id===pair.b);
          return <article key={pair.canonicalKey} className="rounded-md border border-border p-3">
            <h3 className="text-sm font-semibold">{pair.labelA} + {pair.labelB}</h3>
            {activeWindow&&/metadona|methadone/i.test(pair.labelA+" "+pair.labelB)&&/metilfenidato|methylphenidate/i.test(pair.labelA+" "+pair.labelB)&&<p className="my-2 text-sm">Foco, vigília e sonolência podem ser registrados separadamente. O ensaio com metilfenidato de liberação sustentada em manutenção com metadona não quantifica uma redução aguda de foco, nem prediz a resposta pela via intranasal. <a className="underline" href="https://pubmed.ncbi.nlm.nih.gov/16102908/">Estudo em manutenção com metadona</a></p>}
            {review && <ConfirmedInterpretation {...review} findingKey={pair.canonicalKey} exposures={[...pair.exposuresA,...pair.exposuresB]}/>}<PairStudy a={pair.labelA} b={pair.labelB}/>
            {review && <PairReview key={[review.patientId,...pair.exposuresA,...pair.exposuresB].join(":")} findingKey={pair.canonicalKey} title={pair.labelA+" + "+pair.labelB} exposures={[...pair.exposuresA,...pair.exposuresB]} original={pair} context={[pair.evidence,pair.temporal.status,"menor intervalo "+pair.temporal.intervalMin+" min",...pair.rules.map(r=>r.type+" · "+r.evidenceQuality),...pair.mechanisms,...pair.opposing].join(" · ")} {...review} time={res.referenceTime} version={res.engineVersion}/> }
            <p className="mt-1 text-xs text-muted-foreground">Menor intervalo entre administrações registrado: {Math.round(pair.temporal.intervalMin)} min · {pair.temporal.status}. A coincidência temporal não estima exposição sistêmica nem risco absoluto.</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">{[a,b].map((group,i)=><div key={i} className="rounded border border-border/50 p-2">
              {group.map(x=><div key={x.key} className="mb-1 text-xs">
                <strong>{x.substance.name} · {x.doseText}</strong> às {new Date(x.log.at).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}
                <span className="block">Fase PK · {x.pkDisplay ?? x.phase} · {x.residual==null?"sem índice PK estimável":Math.round(x.residual*100)+"% do pico do perfil PK relativo"}</span>
                {!!x.doseFlags.length&&<span className="block text-muted-foreground">{x.doseFlags.join(" · ")}</span>}
              </div>)}
            </div>)}</div>
            {!!pair.rules.length&&<div className="mt-2 text-xs">
              <strong>Interações documentadas:</strong> {pair.rules.map(x=>[x.mechanism,x.possibleHarms].filter(Boolean).join(" — ")).filter(Boolean).slice(0,2).join(" | ") || "Regras cadastradas sem mecanismo detalhado."}
            </div>}
            {!pair.rules.length&&<p className="mt-2 text-xs text-muted-foreground">Nenhuma regra clínica específica validada para este par. A análise mecanística não deve ser interpretada como ausência de risco.</p>}
            {pair.opposing.length>0&&<p className="mt-1 text-xs">Efeitos aparentes opostos ({pair.opposing.join(", ")}) não significam antagonismo protetor ou neutralização da toxicidade.</p>}
            <p className="mt-2 text-xs text-muted-foreground">Mesmo um índice PK elevado de uma substância e uma fase ascendente de outra não permitem concluir que o quadro terá somente efeitos leves. Resposta clínica, tolerância, metabólitos, comorbidades e função respiratória permanecem variáveis independentes.</p>
          </article>;
        })}</div>
      </Section>}
      <Section title="Pares" description="Cada par é avaliado separadamente; a classificação vem apenas de regras cadastradas.">
        <div className="space-y-3">{res.pairs.map((p) => (
          <div key={`${p.a}${p.b}`} className="rounded-md border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-serif text-lg font-semibold">{p.labelA} + {p.labelB}</p><Badge variant={p.evidence === "especifica" ? "default" : "outline"}>{EVID[p.evidence]}</Badge></div>
            <p className="text-xs text-muted-foreground">Intervalo {Math.round(p.temporal.intervalMin)} min · {p.temporal.status}{p.temporal.overlapStartMs ? ` (${fmtDateTime(new Date(p.temporal.overlapStartMs).toISOString())} – ${p.temporal.overlapEndMs ? fmtDateTime(new Date(p.temporal.overlapEndMs).toISOString()) : "?"})` : ""}</p>
            {p.additive.length > 0 && <p className="mt-1 text-sm">Possíveis efeitos aditivos: {p.additive.join(", ")}</p>}
            {p.opposing.length > 0 && <p className="text-sm">Efeitos em direções opostas: {p.opposing.join(", ")} — não implica proteção.</p>}
            {p.mechanisms.length > 0 && <p className="text-sm text-muted-foreground">Mecanismos: {p.mechanisms.join("; ")}</p>}
            <div className="mt-2 space-y-2">{p.rules.map((r) => <Rule key={r.id} r={r} />)}</div>
          </div>
        ))}</div>
      </Section>
      {distinctCount >= 3 && (
        <Section title="Combinação com 3+ substâncias" description="Só há avaliação conjunta quando existe regra explícita para o grupo; pares não são somados.">
          {res.groups.length ? res.groups.map((g) => <div key={g.label} className="mb-2"><p className="font-medium">{g.label}</p><p className="text-sm">{g.statement}</p>{g.rules.map((r) => <Rule key={r.id} r={r} />)}</div>)
            : <p className="text-sm">Nenhuma regra específica para esta combinação completa. A análise acima é apenas por pares; informações insuficientes para avaliar a combinação conjunta.</p>}
        </Section>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Section title="Fatores de contexto">{res.contextFactors.length ? <ul className="list-disc space-y-0.5 pl-5 text-sm">{res.contextFactors.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="text-sm text-muted-foreground">Nenhum fator informado no perfil clínico.</p>}</Section>
        <Section title="Sinais e sintomas próximos">{res.nearbyVitals.length + res.nearbySymptoms.length === 0 ? <p className="text-sm text-muted-foreground">Nada registrado na janela.</p> : (
          <ul className="space-y-0.5 text-sm font-data">{res.nearbyVitals.map((v) => <li key={v.id}>{fmtDateTime(v.at)} · {[v.sys != null && `PA ${v.sys}/${v.dia}`, v.hr != null && `FC ${v.hr}`, v.spo2 != null && `SpO₂ ${v.spo2}`].filter(Boolean).join(" · ")} · {positionLabel(v.position)}</li>)}{res.nearbySymptoms.map((s) => <li key={s.id}>{fmtDateTime(s.at)} · {s.negated ? "sem " : ""}{s.symptom}</li>)}</ul>
        )}</Section>
      </div>
      <Section title="Limitações"><ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">{res.limitations.map((x) => <li key={x}>{x}</li>)}</ul></Section>
    </div>
  );
}
