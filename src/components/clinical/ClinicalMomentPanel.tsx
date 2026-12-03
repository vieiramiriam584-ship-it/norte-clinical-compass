import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Section, SeverityBadge } from "@/components/kit";
import { RowDialog } from "@/components/forms";
import { RULE_SPECS } from "@/components/interactions/rule-specs";
import { DoseDialog } from "@/components/doses/DoseDialog";
import { MoodCheckinDialog } from "@/components/journal/MoodCheckinDialog";
import { ClinicalFindingReview } from "./ClinicalFindingReview";
import { useApp } from "@/lib/db/use-app";
import { useMedicationInventory } from "@/lib/db/medication-inventory";
import { assessCombination, type RuleView } from "@/lib/engine/interactions";
import { clinicalMoment } from "@/lib/engine/clinical-moment";
import { matchTreatmentExposure } from "@/lib/engine/treatment-exposure";
import { observedCheckinText } from "@/lib/engine/checkin-narrative";
import { object, readFrame } from "@/lib/engine/treatment-checkin";
import { CLINICAL_SCORE_FIELDS } from "@/lib/engine/longitudinal-checkins";
import type { ClinicalPreferences } from "@/lib/engine/clinical-preferences";
import type { TemporalOverlap } from "@/lib/engine/interaction-timing";
import { fmtDateTime } from "@/lib/format";

const numeric = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const presence = (value: boolean | null) => value === true ? "sobreposição no modelo neste horário" : value === false ? "fora da sobreposição modelada neste horário" : "presença neste horário indeterminada";
function Overlap({ label, value }: { label: string; value: TemporalOverlap }) {
  return <div className="rounded border border-border p-2 text-xs"><strong>{label}</strong><p>{value.status}</p><p className="text-muted-foreground">{presence(value.activeAtReference)}</p>
    {!!value.intervals.length && <details className="mt-1"><summary>Janelas ({value.intervals.length})</summary>{value.intervals.map((interval, i) => <p key={i}>{fmtDateTime(new Date(interval.startMs).toISOString())} → {fmtDateTime(new Date(interval.endMs).toISOString())}{interval.uncertain ? " · faixa possível" : ""}</p>)}</details>}
    {!!value.limitations.length && <details className="mt-1"><summary>Como interpretar</summary>{value.limitations.map(line => <p key={line} className="mt-1 text-muted-foreground">{line}</p>)}</details>}
  </div>;
}

function RuleDetails({ rule }: { rule: RuleView }) {
  const rows = [["Mecanismo", rule.mechanism], ["Efeitos ou benefícios possíveis", rule.possibleBenefits], ["Efeitos adversos possíveis", rule.possibleHarms],
    ["Dependência da dose", rule.doseRelation], ["Horários e duração", rule.timeRelation], ["Via e formulação", rule.routeFormulationRelation],
    ["Cardiovascular", rule.cardiovascular], ["Respiratório", rule.respiratory], ["Neurológico", rule.neurological],
    ["Outros efeitos", rule.otherEffects], ["Fatores modificadores", rule.modifyingFactors], ["Relevância clínica", rule.clinicalRelevance],
    ["Avaliação e monitorização", rule.assessmentConduct], ["Evidência", [rule.evidence, rule.evidenceQuality].filter(Boolean).join(" · ")],
    ["Fonte", rule.source], ["Limitações", rule.limitations]];
  return <dl className="mt-2 grid gap-2 text-xs md:grid-cols-2">{rows.filter(([, value]) => value?.trim()).map(([label, value]) => <div key={label}><dt className="font-semibold">{label}</dt><dd className="whitespace-pre-wrap text-muted-foreground">{value}</dd></div>)}</dl>;
}

export function ClinicalMomentPanel({ referenceTime, lookbackHours, preferences, onReferenceTimeChange }: {
  referenceTime: number; lookbackHours: number; preferences: ClinicalPreferences; onReferenceTimeChange: (at: string) => void;
}) {
  const { ws, data, patient } = useApp();
  const inventory = useMedicationInventory(patient?.id ?? "");
  const moment = useMemo(() => clinicalMoment(ws, data, referenceTime, lookbackHours), [ws, data, referenceTime, lookbackHours]);
  const assessment = useMemo(() => assessCombination(ws, data, { doseIds: moment.doses.map(d => d.id), referenceTime, observationStartTime: referenceTime - lookbackHours * 3_600_000, effectReferenceThreshold: preferences.effectReferenceThreshold }), [ws, data, moment.doses, referenceTime, lookbackHours, preferences.effectReferenceThreshold]);
  const medications = inventory.data?.medications ?? [];
  const participantMap = new Map(assessment.participants.map(p => [p.log.id, p]));
  if (!patient) return null;
  const review = { patientId: patient.id, assessments: ws.assessments, referenceTime };
  return <div className="space-y-4">
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{[
      ["Administrações consideradas", String(moment.doses.length)], ["Substâncias identificadas", String(new Set(assessment.participants.map(p => p.substance.id)).size)],
      ["Check-ins no período", String(moment.checkins.length)], ["Exposições anteriores retidas", String(moment.retainedEarlierIds.length)],
    ].map(([label, value]) => <div className="rounded-xl border bg-card p-3" key={label}><p className="text-xs text-muted-foreground">{label}</p><strong className="text-2xl">{value}</strong></div>)}</div>
    <p className="text-xs text-muted-foreground">Últimas {lookbackHours} h, com retenção de exposições anteriores ligadas aos check-ins ou ainda dentro de um horizonte PK/PD documentado. Ausência de registro ou fim da janela visual não confirmam ausência de efeito.</p>
    {!!moment.uncertainEarlier.length && <details className="rounded border p-3 text-xs"><summary>{moment.uncertainEarlier.length} exposição(ões) anterior(es) sem término estimável — conferir histórico</summary>
      <p className="my-2 text-muted-foreground">Esses registros ficaram fora da janela escolhida e não têm um término documentado. Amplie o período se forem pertinentes; eles não foram classificados como eliminados.</p>
      {moment.uncertainEarlier.slice(-20).reverse().map(d => <p key={d.id} className="my-1">{d.substance_name} · {fmtDateTime(d.at)} · {d.route}<DoseDialog ws={ws} dose={d} trigger={<Button size="sm" variant="ghost">Editar exposição</Button>}/></p>)}
      {moment.uncertainEarlier.length > 20 && <Link to="/exposicoes" className="underline">Abrir histórico completo</Link>}
    </details>}
    {assessment.emergency.length > 0 && <section className="rounded-xl border border-destructive p-4 text-sm" aria-label="Achados medidos ou relatados que exigem atenção"><h3 className="font-semibold">Achados de atenção no período analisado</h3>{assessment.emergency.map(line => <p key={line} className="mt-1">{line}</p>)}<p className="mt-2 text-xs text-muted-foreground">Confira horário, qualidade da medida e contexto atual. A análise pode ser retrospectiva; os valores registrados não descrevem necessariamente a situação presente.</p><Link to="/sinais-vitais" className="mt-2 inline-block text-xs underline">Conferir e corrigir a medida</Link><ClinicalFindingReview {...review} findingKey="observed-alerts" title="Achados de atenção registrados" original={{ alerts: assessment.emergency, vitals: assessment.nearbyVitals, symptoms: assessment.nearbySymptoms }}/></section>}
    <Tabs defaultValue="effects">
      <TabsList className="mb-3 flex h-auto flex-wrap justify-start"><TabsTrigger value="effects">Efeitos previstos</TabsTrigger><TabsTrigger value="interactions">Interações por horário</TabsTrigger><TabsTrigger value="observations">Check-ins e sinais</TabsTrigger><TabsTrigger value="administrations">Doses e contexto</TabsTrigger></TabsList>
      <TabsContent forceMount value="effects" className="space-y-3 data-[state=inactive]:hidden">
        <Section title="Efeitos esperados pelos perfis cadastrados" description="Cada tomada mantém sua via, apresentação e cronologia. A intensidade 0–100 descreve o perfil de referência; não é probabilidade, medida do paciente ou soma linear entre medicamentos.">
          {!assessment.participants.length && <p className="text-sm text-muted-foreground">Nenhuma administração vinculada a uma ficha farmacológica no período.</p>}
          <div className="grid gap-3 xl:grid-cols-2">{assessment.participants.map(p => {
            const dose = moment.doses.find(d => d.id === p.log.id);
            return <article key={p.key} className="rounded-xl border p-4">
              <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold">{p.substance.name}</h3><p className="text-xs text-muted-foreground">{fmtDateTime(p.log.at)} · {p.doseText} · {p.log.route || "via não informada"} · {p.log.formulation || "apresentação não informada"}</p></div>{dose && <DoseDialog ws={ws} dose={dose} trigger={<Button variant="outline" size="sm">Editar dose</Button>}/>}</div>
              <div className="my-3 space-y-1 rounded bg-muted/40 p-2 text-xs"><p><strong>PK:</strong> {p.pkDisplay ?? p.phase}</p><p><strong>Efeito:</strong> {p.clinicalDisplay || "Cronologia para esta via/apresentação não documentada."}</p>{p.productExposure && <p>{p.productExposure}</p>}{p.residual != null && <p>Exposição relativa do perfil: {numeric(p.residual * 100)}% · não é concentração medida nem intensidade clínica.</p>}</div>
              {!!p.modeledEffects.length ? <div className="space-y-3">{p.modeledEffects.map((effect, index) => <div key={effect.effect + index} className="border-b pb-2 text-sm">
                <div className="flex items-center justify-between gap-2"><strong>{effect.effect}</strong><span className="font-data text-xs">{effect.valueAtReference === null ? "sem magnitude estimável" : numeric(effect.valueAtReference) + "/100 no modelo"}</span></div>
                {effect.valueAtReference !== null && <div role="meter" aria-label={effect.effect + " no modelo"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={effect.valueAtReference} className="my-1 h-1.5 rounded bg-muted"><div className="h-full rounded bg-primary" style={{ width: Math.max(0, Math.min(100, effect.valueAtReference)) + "%" }}/></div>}
                <p className="text-xs text-muted-foreground">{effect.phase}{effect.referenceIntensity !== null ? " · referência: " + effect.referenceIntensity + "/100" : ""}</p>
                <details className="mt-1 text-xs"><summary>Fonte e limites deste efeito</summary><p className="mt-1 whitespace-pre-wrap">{effect.source}</p>{effect.limitations.map(line => <p key={line} className="mt-1 text-muted-foreground">{line}</p>)}</details>
              </div>)}</div> : <p className="text-sm text-muted-foreground">Não há um perfil de efeito com fases e fonte suficientes para esta administração. Os parâmetros de outra via não são transferidos automaticamente.</p>}
              {!!p.effects.length && <details className="mt-3 text-xs"><summary>Potenciais documentados na ficha ({p.effects.length})</summary><p className="my-1 text-muted-foreground">Referências gerais; não confirmam que o efeito esteja ocorrendo agora.</p>{p.effects.map((effect, i) => <p key={effect.name + i}>{effect.name} · {effect.intensity == null ? "intensidade não informada" : effect.intensity + "/100 de referência"}</p>)}</details>}
              <div className="mt-3 flex flex-wrap gap-3 text-xs">{ws.substances.some(s => s.id === p.substance.id) ? <><Link to="/substancias/$id" params={{ id: p.substance.id }} search={{ aba: "pd" }} className="underline">Editar efeitos e alvos PD</Link><Link to="/substancias/$id" params={{ id: p.substance.id }} search={{ aba: "pk" }} className="underline">Editar PK e cronologia</Link></> : <Link to="/biblioteca" className="underline">Abrir referência e criar ficha editável</Link>}</div>
              <ClinicalFindingReview {...review} findingKey={"effect:" + p.log.id} title={"Efeitos de " + p.substance.name} doseIds={[p.log.id]} original={{ at: p.log.at, route: p.log.route, dose: p.doseText, pk: p.pkDisplay, effects: p.modeledEffects }}/>
            </article>;
          })}</div>
        </Section>
      </TabsContent>
      <TabsContent forceMount value="interactions" className="space-y-3 data-[state=inactive]:hidden">
        <Section title="Interações no contexto das administrações" actions={<Link to="/interacoes" className="text-xs underline">Editar catálogo de interações</Link>} description="A regra descreve o conhecimento farmacológico; as janelas abaixo mostram como as administrações registradas se relacionam no tempo. Gravidade não é multiplicada por uma intensidade gráfica.">
          {!assessment.pairs.length && <p className="text-sm text-muted-foreground">São necessárias duas substâncias identificadas para formar um par.</p>}
          <div className="space-y-4">{assessment.pairs.map(pair => <article key={pair.canonicalKey} className="rounded-xl border p-4">
            <h3 className="font-semibold">{pair.labelA} + {pair.labelB}</h3><p className="text-xs text-muted-foreground">{pair.temporal.administrationPairCount} combinações de tomadas · intervalos de {numeric(pair.temporal.intervalMin)} a {numeric(pair.temporal.intervalMaxMin)} min</p>
            <div className="my-3 grid gap-2 md:grid-cols-3"><Overlap label="Sobreposição PK" value={pair.temporal}/><Overlap label="Sobreposição de efeitos" value={pair.effectTemporal}/><Overlap label="Contexto residual" value={pair.residualTemporal}/></div>
            {pair.rules.length ? pair.rules.map(rule => { const source = ws.rules.find(r => r.id === rule.id); return <details key={rule.id} className="my-2 rounded border p-3" open={pair.rules.length === 1}>
              <summary className="cursor-pointer text-sm font-medium">{rule.type || "Regra documentada"} · {rule.severityLabel}</summary><div className="mt-2 flex flex-wrap items-center gap-2"><SeverityBadge severity={rule.severity}/>{source && <RowDialog table="interaction_rules" title="Editar regra farmacológica" row={source} specs={RULE_SPECS} trigger={<Button size="sm" variant="outline">Editar conhecimento desta interação</Button>}/>}</div>
              <RuleDetails rule={rule}/>
            </details>; }) : <p className="text-sm">Sem regra específica cadastrada. {[...pair.mechanisms, ...pair.additive].join(" · ") || "Não há elementos suficientes para descrever um mecanismo específico."}</p>}
            {!!pair.opposing.length && <p className="my-2 text-xs">Efeitos em direções opostas: {pair.opposing.join("; ")}. Isso não representa neutralização de toxicidade.</p>}
            {pair.conflict && <p className="my-2 text-xs">Há classificações diferentes entre as fontes cadastradas; confira as regras.</p>}
            <details className="mt-3"><summary className="cursor-pointer text-sm font-medium">Comparar cada administração e suas fases</summary>
              <div className="mt-2 space-y-2">{pair.administrations.map(row => <div key={row.doseAId + ":" + row.doseBId} className="rounded border p-3 text-xs">
                <div className="grid gap-2 md:grid-cols-2"><div><strong>{pair.labelA} · {row.doseTextA}</strong><p>{fmtDateTime(row.atA)} · {row.routeA}</p><p>PK: {row.phasesAtReference.a.pkPhase} · {row.phasesAtReference.a.pkBasis.replace(/_/g, " ")}</p>{row.phasesAtReference.a.effectPhases.map((phase, i) => <p key={phase.label + i}>{phase.label}: {phase.phase}</p>)}</div><div><strong>{pair.labelB} · {row.doseTextB}</strong><p>{fmtDateTime(row.atB)} · {row.routeB}</p><p>PK: {row.phasesAtReference.b.pkPhase} · {row.phasesAtReference.b.pkBasis.replace(/_/g, " ")}</p>{row.phasesAtReference.b.effectPhases.map((phase, i) => <p key={phase.label + i}>{phase.label}: {phase.phase}</p>)}</div></div>
                <p className="my-2 font-medium">{row.signedIntervalMin === 0 ? "Administrações no mesmo horário" : pair.labelB + " foi registrada " + numeric(row.intervalMin) + " min " + (row.signedIntervalMin > 0 ? "depois" : "antes") + " de " + pair.labelA}.</p>
                <div className="grid gap-2 md:grid-cols-2"><Overlap label="PK" value={row.pk}/><Overlap label="Efeito principal" value={row.effect}/><Overlap label="Cauda do modelo PK" value={row.residual.pk}/><Overlap label="Efeitos residuais documentados" value={row.residual.effect}/></div>
              </div>)}</div>
              {pair.omittedAdministrationPairs > 0 && <p className="mt-2 text-xs">{pair.omittedAdministrationPairs} combinações adicionais entram nos resumos acima. A lista detalhada mostra até 256; reduza a janela para inspecionar um período menor.</p>}
            </details>
            <ClinicalFindingReview {...review} findingKey={"interaction:" + pair.canonicalKey} title={pair.labelA + " + " + pair.labelB} doseIds={[...pair.exposuresA, ...pair.exposuresB]} original={pair}/>
          </article>)}</div>
          {!!assessment.groups.length && <details className="mt-4 rounded border p-3"><summary>Combinações com três ou mais substâncias</summary>{assessment.groups.map(group => <div key={group.label} className="my-2 rounded border p-3 text-sm"><strong>{group.label}</strong><p>{group.statement}</p>{group.rules.map(rule => { const source = ws.rules.find(r => r.id === rule.id); return <div key={rule.id} className="mt-2"><div className="flex flex-wrap items-center gap-2"><SeverityBadge severity={rule.severity}/>{source && <RowDialog table="interaction_rules" title="Editar regra da combinação" row={source} specs={RULE_SPECS} trigger={<Button size="sm" variant="outline">Editar regra</Button>}/>}</div><RuleDetails rule={rule}/></div>; })}<ClinicalFindingReview {...review} findingKey={"group:" + [...group.participants].sort().join(":")} title={group.label} doseIds={assessment.participants.filter(p => group.participants.includes(p.substance.id)).map(p => p.log.id)} original={group}/></div>)}</details>}
          {!!assessment.repeated.length && <details className="mt-4 rounded border p-3"><summary>Repetições da mesma substância e intervalos</summary>{assessment.repeated.map(series => <div key={series.substanceId} className="my-3 text-sm"><strong>{series.substanceName} · {series.count} registros</strong><p>{series.statement}</p><p className="text-xs">Vias: {series.routes.join(", ")} · menor intervalo: {series.minIntervalMin == null ? "não disponível" : numeric(series.minIntervalMin) + " min"}</p>{series.sequence.map(row => <p key={row.doseId} className="mt-1 text-xs">{fmtDateTime(row.at)} · {row.doseText} · {row.route}{row.intervalFromPreviousMin == null ? "" : " · " + numeric(row.intervalFromPreviousMin) + " min desde a anterior"}</p>)}</div>)}</details>}
        </Section>
      </TabsContent>
      <TabsContent forceMount value="observations" className="space-y-3 data-[state=inactive]:hidden">
        <Section title="O que foi observado nos check-ins" description="Relatos e escalas permanecem separados das previsões. Analise o horário do registro para conferir as fases e interações que o antecederam.">
          {!moment.checkins.length && <p className="text-sm text-muted-foreground">Sem check-in no período. Isso não confirma ausência de sintomas.</p>}
          <div className="grid gap-3 lg:grid-cols-2">{moment.checkins.map(checkin => { const frame = readFrame(checkin.sleep), scores = object(checkin.scores); return <article key={checkin.id} className="rounded border p-3 text-sm">
            <strong>{checkin.kind === "basal" ? "Basal ao despertar" : "Registro livre"} · {fmtDateTime(checkin.at)}</strong>
            <div className="my-2 flex flex-wrap gap-1">{Object.entries(scores).filter((entry): entry is [string, number] => typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] >= 0 && entry[1] <= 100).map(([key, value]) => <Badge key={key} variant="outline">{frame?.questions.find(q => q.key === key)?.label || CLINICAL_SCORE_FIELDS[key]?.label || key.replace(/_/g, " ")}: {value}/100</Badge>)}</div>
            <p className="whitespace-pre-wrap text-xs">{observedCheckinText(checkin) || "Sem relato textual; conferir as escalas preenchidas."}</p>
            <div className="mt-3 flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => onReferenceTimeChange(checkin.at)}>Analisar neste horário</Button><MoodCheckinDialog entry={checkin} trigger={<Button variant="outline" size="sm">Editar check-in</Button>}/></div>
          </article>; })}</div>
        </Section>
        <Section title="Sinais, sintomas e fatores de contexto" actions={<Link to="/sinais-vitais" className="text-xs underline">Conferir sinais vitais</Link>}>
          <div className="space-y-2 text-sm">{assessment.observed.map(line => <p key={line}>{line}</p>)}{!assessment.observed.length && <p className="text-muted-foreground">Nenhum sinal vital ou sintoma estruturado na janela analisada.</p>}{assessment.contextFactors.map(line => <p key={line} className="text-xs text-muted-foreground">{line}</p>)}</div>
          <Link to="/perfil-clinico" className="mt-3 inline-block text-xs underline">Editar contexto clínico da conta</Link>
        </Section>
      </TabsContent>
      <TabsContent forceMount value="administrations" className="data-[state=inactive]:hidden"><Section title="Doses consideradas e vínculo com o tratamento" description="Reconhecimento automático não exige marcar uso contínuo. Cada exposição conserva sua quantidade, horário e via originais.">
        {inventory.isLoading && <p className="text-sm">Carregando os tratamentos…</p>}{inventory.error && <p role="alert">Tratamentos indisponíveis: {String(inventory.error)}</p>}
        <div className="space-y-2">{moment.doses.map(dose => {
          const match = matchTreatmentExposure(dose, medications, { patientId: patient.id, formulations: ws.formulations, now: new Date(referenceTime) });
          const medication = medications.find(m => m.id === match.medicationId), p = participantMap.get(dose.id);
          return <article key={dose.id} className="rounded border p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong>{dose.substance_name} · {dose.is_unknown_dose ? "quantidade desconhecida" : dose.amount + " " + dose.unit}</strong><DoseDialog ws={ws} dose={dose} trigger={<Button variant="outline" size="sm">Editar exposição e vínculo</Button>}/></div><p className="text-xs text-muted-foreground">{fmtDateTime(dose.at)} · {dose.route} · {dose.formulation}</p><p className="mt-1 text-xs">{inventory.isLoading || inventory.error ? "Vínculo ainda não avaliado." : medication ? "Tratamento reconhecido: " + medication.medication_name : match.status === "ambiguous" ? "Mais de um tratamento possível; confirme o vínculo." : match.reasons.join(" ")}</p>
            {match.findings.map((finding, i) => <p key={finding.code + i} className="mt-1 text-xs"><strong>{finding.label}:</strong> {finding.detail}</p>)}
            {moment.reasons[dose.id] && <p className="mt-1 text-xs text-muted-foreground">{moment.reasons[dose.id]}</p>}
            {p?.doseFlags.map(flag => <p key={flag} className="mt-1 text-xs text-muted-foreground">{flag}</p>)}
          </article>;
        })}</div>
      </Section></TabsContent>
    </Tabs>
  </div>;
}
