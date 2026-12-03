import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Section } from "@/components/kit";
import { DoseDialog } from "@/components/doses/DoseDialog";
import { MedicationOrderEditor } from "@/components/patients/MedicationOrderEditor";
import { diagnosisRows } from "@/components/patients/PatientDiagnosesPanel";
import { useApp } from "@/lib/db/use-app";
import { useMedicationInventory } from "@/lib/db/medication-inventory";
import { analyzeTreatmentExposure, type TreatmentFinding } from "@/lib/engine/treatment-exposure";
import { canonicalExposureRoute, isMethylphenidate } from "@/lib/pharma/dose-selection";
import { observedCheckinText } from "@/lib/engine/checkin-narrative";
import { fmtDateTime } from "@/lib/format";
import { ClinicalFindingReview } from "./ClinicalFindingReview";

const intensification = new Set(["amount_above", "frequency_above", "interval_short"]);
const keyOf = (finding: TreatmentFinding) => finding.code + ":" + [...finding.doseIds].sort().join(",");
const quantity = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

export function ClinicalTreatmentPanel({ referenceTime, lookbackHours }: { referenceTime: number; lookbackHours: number }) {
  const { ws, data, patient } = useApp();
  const inventory = useMedicationInventory(patient?.id ?? "");
  const [editing, setEditing] = useState<string | null>(null);
  const startTime = referenceTime - lookbackHours * 3_600_000;
  const medications = inventory.data?.medications;
  const treatments = useMemo(() => (medications ?? []).map(medication => {
    const analysis = analyzeTreatmentExposure(medication, ws.doses, medications ?? [], {
      patientId: patient?.id ?? "", formulations: ws.formulations, now: new Date(referenceTime), days: Math.min(90, Math.ceil(lookbackHours / 24) + 1),
    });
    const selectedIds = new Set(ws.doses.filter(d => Date.parse(d.at) >= startTime && Date.parse(d.at) <= referenceTime).map(d => d.id));
    const findings = [...new Map(analysis.findings.filter(f => f.doseIds.some(id => selectedIds.has(id))).map(f => [keyOf(f), f])).values()];
    const hasRecent = analysis.matches.some(m => selectedIds.has(m.doseId));
    const unresolved = analysis.matches.filter(m => selectedIds.has(m.doseId) && m.status !== "matched" && m.status !== "excluded");
    return { medication, analysis, findings, hasRecent, unresolved };
  }), [medications, ws.doses, ws.formulations, patient?.id, referenceTime, lookbackHours, startTime]);
  const nasalMethylphenidate = useMemo(() => ws.doses.filter(d => {
    if (d.archived || d.demo || Date.parse(d.at) < startTime || Date.parse(d.at) > referenceTime || !Number.isFinite(Date.parse(d.at))) return false;
    const substance = data.substances.find(s => s.id === d.substance_id) ?? { name: d.substance_name, generic: "" };
    return isMethylphenidate(substance) && canonicalExposureRoute(d.route) === "intranasal";
  }), [ws.doses, data.substances, startTime, referenceTime]);
  const observations = useMemo(() => ws.checkins.filter(c => Number.isFinite(Date.parse(c.at)) && Date.parse(c.at) >= startTime && Date.parse(c.at) <= referenceTime), [ws.checkins, startTime, referenceTime]);
  if (!patient) return null;
  const review = { patientId: patient.id, assessments: ws.assessments, referenceTime };
  const diagnoses = diagnosisRows(patient.confirmed_diagnoses).map(d => [d.code, d.name].filter(Boolean).join(" · "));
  const visible = treatments.filter(t => t.medication.status === "ativo" || t.hasRecent || editing === t.medication.id);
  const allFindings = treatments.flatMap(t => t.findings);
  const selectedIds = new Set(ws.doses.filter(d => !d.archived && !d.demo && Date.parse(d.at) >= startTime && Date.parse(d.at) <= referenceTime).map(d => d.id));
  const dosesToReview = new Set(allFindings.filter(f => intensification.has(f.code) || f.code === "route_difference").flatMap(f => f.doseIds).filter(id => selectedIds.has(id)));

  return <div className="space-y-4">
    <Section title="Tratamento planejado e exposições documentadas" actions={<Link to="/pacientes" className="text-xs underline">Abrir cadastro completo do paciente</Link>}
      description="O vínculo é reconhecido pelo medicamento e pela vigência, sem marcar uso contínuo em cada exposição. A comparação considera o esquema atualmente cadastrado; alterações históricas ainda precisam de conferência.">
      {inventory.isLoading ? <p className="text-sm">Carregando tratamentos…</p> : inventory.error ? <p role="alert" className="text-sm">Não foi possível carregar os tratamentos. {String(inventory.error)}</p> : <>
        <div className="mb-4 grid gap-2 sm:grid-cols-3">{[
          ["Tratamentos ativos", treatments.filter(t => t.medication.status === "ativo").length],
          ["Registros com dose ou frequência maior, intervalo menor ou outra via", dosesToReview.size],
          ["Check-ins para contextualizar", observations.length],
        ].map(([label, value]) => <div key={label} className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">{label}</p><strong className="text-2xl">{value}</strong></div>)}</div>
        {!visible.length && <p className="text-sm text-muted-foreground">Nenhum tratamento ativo ou relacionado ao período. Cadastre o esquema no paciente para comparar quantidades, frequência e intervalos.</p>}
        <div className="space-y-4">{visible.map(({ medication, analysis, findings, unresolved }) => {
          const today = analysis.days[0], comparable = today?.complete !== null && today?.complete !== undefined;
          const r = medication.regimen ?? {};
          return <article key={medication.id} className="rounded-xl border p-4">
            <div className="flex flex-wrap justify-between gap-2"><div><h3 className="font-semibold">{medication.medication_name}</h3><p className="text-xs text-muted-foreground">{medication.formulation || "Apresentação não informada"} · {medication.route || "Via não informada"} · {medication.status}</p></div><Button size="sm" variant="outline" disabled={Boolean(editing)} onClick={() => setEditing(medication.id)}>Editar esquema</Button></div>
            {editing === medication.id && <div className="mt-3"><MedicationOrderEditor medication={medication} patientId={patient.id} ws={ws} diagnoses={diagnoses} close={() => setEditing(null)}/></div>}
            <p className="my-2 text-sm">{r.variableDose ? "Dose variável; conferir a posologia." : r.amount ? r.amount + " " + r.unit + " por tomada." : "Dose por tomada não estruturada."} {r.scheduleType === "as_needed" ? "Uso SOS, sem meta diária." : r.dailyFrequency ? r.dailyFrequency + " tomada(s)/dia confirmada(s)." : "Frequência fixa não informada."} {r.minIntervalHours ? "Intervalo mínimo documentado: " + r.minIntervalHours + " h." : ""}</p>
            {medication.prescribed_dose && <p className="mb-2 whitespace-pre-wrap text-xs text-muted-foreground">Posologia: {medication.prescribed_dose}</p>}
            {today && <div className="grid gap-2 rounded bg-muted/40 p-3 text-xs sm:grid-cols-3">
              <div><strong>Dia do horário analisado</strong><p>{today.recorded} registro(s) / {today.expected === null ? "meta diária não definida" : today.expected + " previsto(s)"}</p><p>{today.extra > 0 ? today.extra + " registro(s) além da frequência prevista" : today.complete === true ? "Quantidade e número documentados completos" : "Conferir cobertura e diferenças"}</p>{today.unknownAmounts < today.recorded && <p>{quantity(today.amountTotal)} {today.unit} em quantidades comparáveis{today.unknownAmounts ? " · há quantidades sem equivalência" : ""}</p>}</div>
              <div><strong>Sequência completa do esquema</strong><p>{comparable ? analysis.streak.daysInRow + " dia(s)" : "Não estimável com o cadastro atual"}</p><p className="text-muted-foreground">Quantidade, via, apresentação e número de tomadas. Horários são revisados separadamente.</p></div>
              <div><strong>Sequência com algum registro</strong><p>{analysis.streak.recordedDaysInRow} dia(s)</p><p className="text-muted-foreground">A presença de registros não comprova cumprimento integral.</p></div>
            </div>}
            {unresolved.length > 0 && <div className="my-3 space-y-2 rounded border p-3 text-xs"><strong>Vínculo ou vigência ainda não confirmados</strong>{unresolved.map(match => { const dose = ws.doses.find(d => d.id === match.doseId); return <div key={match.doseId}><p>{dose ? fmtDateTime(dose.at) + " · " + dose.substance_name + ": " : ""}{match.reasons.join(" ")}</p>{dose && <DoseDialog ws={ws} dose={dose} trigger={<Button size="sm" variant="outline">Revisar vínculo desta exposição</Button>}/>}</div>; })}<p className="text-muted-foreground">Essas exposições não compõem a sequência nem permitem concluir concordância com este esquema até a conciliação.</p></div>}
            {findings.length > 0 ? <div className="mt-3 space-y-3">{findings.map(finding => <div key={keyOf(finding)} className="rounded border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2"><strong>{finding.label}</strong><Badge variant="outline">{intensification.has(finding.code) ? "Padrão a esclarecer" : finding.kind === "uncertainty" ? "Dado a conferir" : "Diferença do esquema"}</Badge></div><p className="mt-1 text-xs">{finding.detail}</p>
              <div className="my-2 flex flex-wrap gap-2">{finding.doseIds.map(id => { const dose = ws.doses.find(d => d.id === id); return dose ? <DoseDialog key={id} ws={ws} dose={dose} trigger={<Button size="sm" variant="outline">Conferir {fmtDateTime(dose.at)}</Button>}/> : null; })}</div>
              <ClinicalFindingReview {...review} findingKey={"treatment:" + medication.id + ":" + finding.code} title={medication.medication_name + " · " + finding.label} doseIds={finding.doseIds} original={{ finding, regimen: medication.regimen, prescription: medication.prescribed_dose }}/>
            </div>)}</div> : <p className="mt-3 text-xs text-muted-foreground">{unresolved.length ? "A comparação permanece incompleta enquanto houver vínculos a esclarecer." : "Nenhuma diferença identificada entre os registros comparáveis deste período e o cadastro atual. Isso não confirma adesão ou ausência de efeitos adversos."}</p>}
          </article>;
        })}</div>
      </>}
      <p className="mt-3 text-xs text-muted-foreground">Uma dose adicional, um intervalo menor ou uma via diferente pedem contexto: mudança orientada do esquema, erro de registro, dose SOS, tentativa de aliviar sintomas, busca de outros efeitos ou perda de controle. Os dados isolados não estabelecem abuso, transtorno por uso ou intoxicação. A revisão clínica pode registrar a hipótese, a justificativa e sua evolução.</p>
    </Section>

    {nasalMethylphenidate.length > 0 && <Section title="Metilfenidato por via intranasal: contexto específico" description="Leitura ativada por uma via efetivamente registrada. O produto original, a quantidade e o motivo precisam ser conferidos; a via não transforma uma apresentação de liberação prolongada em uma formulação IR validada.">
      <div className="space-y-2">{nasalMethylphenidate.map(dose => <div key={dose.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm"><div><strong>{fmtDateTime(dose.at)}</strong><p>{dose.substance_name} · {dose.is_unknown_dose ? "quantidade desconhecida" : dose.amount + " " + dose.unit} · {dose.formulation || "produto não informado"}</p></div><DoseDialog ws={ws} dose={dose} trigger={<Button variant="outline" size="sm">Editar via, dose e contexto</Button>}/></div>)}</div>
      <div className="mt-3 space-y-2 text-sm">
        <p>A bula da apresentação oral de Ritalin informa maior risco com doses maiores e uso por vias não aprovadas, incluindo a intranasal. Isso sustenta uma revisão específica; não fornece um multiplicador individual de risco ou uma curva PK intranasal.</p>
        <p>Um estudo humano pequeno encontrou efeitos subjetivos estimulantes, reforçamento e aumento da frequência cardíaca com metilfenidato intranasal. Esses achados não permitem afirmar quais efeitos este paciente experimentou. Confronte os check-ins, sinais vitais, intervalo entre doses, sono e contexto de uso.</p>
        <p className="text-xs text-muted-foreground">Revisão sugerida: intenção do uso, benefício e efeitos adversos percebidos, repetição não planejada, dificuldade de limitar o uso e impacto funcional. A conclusão permanece editável e identificada como avaliação clínica.</p>
        <div className="flex flex-wrap gap-3 text-xs"><a className="underline" href="https://www.accessdata.fda.gov/drugsatfda_docs/label/2025/010187s094lbl.pdf" target="_blank" rel="noreferrer">Bula FDA · Ritalin (2025)</a><a className="underline" href="https://pubmed.ncbi.nlm.nih.gov/12927656/" target="_blank" rel="noreferrer">Estudo humano · Stoops et al. (2003)</a></div>
      </div>
      <ClinicalFindingReview {...review} findingKey="route:methylphenidate:intranasal" title="Contexto do metilfenidato intranasal" doseIds={nasalMethylphenidate.map(d => d.id)} original={{ route: "intranasal", sources: ["FDA Ritalin 2025, seções 5.1 e 9.2", "PMID 12927656"], limitation: "Sem extrapolação quantitativa da PK oral; sem diagnóstico automático de uso problemático." }}/>
    </Section>}

    <Section title="Relatos que ajudam a interpretar o padrão" description={`Check-ins nas últimas ${lookbackHours} h do horário analisado. Presença temporal não estabelece relação causal.`}>
      {!observations.length && <p className="text-sm text-muted-foreground">Ainda não há relatos no período para comparar com as diferenças do tratamento.</p>}
      <div className="space-y-2">{observations.map(checkin => <div key={checkin.id} className="rounded border p-3 text-sm"><strong>{checkin.kind === "basal" ? "Basal" : "Livre"} · {fmtDateTime(checkin.at)}</strong><p className="mt-1 whitespace-pre-wrap text-xs">{observedCheckinText(checkin) || "Confira as escalas do registro na aba de check-ins."}</p></div>)}</div>
      <Link to="/diario" className="mt-3 inline-block text-xs underline">Abrir e editar diário</Link>
    </Section>
  </div>;
}
