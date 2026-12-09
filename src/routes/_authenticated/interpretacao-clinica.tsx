import { ClinicalCopilot } from "@/components/clinical/ClinicalCopilot";
import { ClinicalTemporalInsights } from "@/components/clinical/ClinicalTemporalInsights";
import {TreatmentCoursePanel} from "@/components/patients/TreatmentCoursePanel";
import {DiaryIntelligence} from "@/components/journal/DiaryIntelligence";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { PatientAnalysisGate } from "@/components/patients/PatientAnalysisGate";
import { ToleranceAlertsPanel } from "@/components/patients/ToleranceAlertsPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ClinicalMomentPanel } from "@/components/clinical/ClinicalMomentPanel";
import { ClinicalTreatmentPanel } from "@/components/clinical/ClinicalTreatmentPanel";
import { ClinicalAnalysisSettings } from "@/components/clinical/ClinicalAnalysisSettings";
import { ClinicalFindingReview } from "@/components/clinical/ClinicalFindingReview";
import { ClinicalWorkbench } from "@/components/clinical/ClinicalWorkbench";
import { ClinicalKnowledgePanel } from "@/components/clinical/ClinicalKnowledgePanel";
import { MoodCheckinDialog } from "@/components/journal/MoodCheckinDialog";
import { clinicalPreferences } from "@/lib/engine/clinical-preferences";
import { clinicalDateTime as fmtDateTime, clinicalInput, parseClinicalInput, CLINICAL_ZONE } from "@/lib/engine/clinical-workbench";
import { PageHeader, Section } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { useMedicationInventory } from "@/lib/db/medication-inventory";
import { buildPatientNarrative } from "@/lib/engine/patient-context";
import { evaluateClinicalHypotheses } from "@/lib/engine/clinical-hypotheses";
import { summarizeClinicalTrends, clinicianMedicationObservations } from "@/lib/engine/longitudinal-checkins";
import { observedCheckinText } from "@/lib/engine/checkin-narrative";

export const Route = createFileRoute("/_authenticated/interpretacao-clinica")({
  validateSearch:(s:Record<string,unknown>):{at?:string}=>({at:typeof s.at==="string"&&Number.isFinite(Date.parse(s.at))&&Date.parse(s.at)<=Date.now()?s.at:undefined}),
  head:()=>({meta:[{title:"Inteligência Clínica — Norte Clinical Sync"}]}),
  component: () => <PatientAnalysisGate area="Inteligência Clínica"><ClinicalIntelligence /></PatientAnalysisGate>,
});
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:{};
const number=(x:unknown):number|null=>typeof x==="number"&&Number.isFinite(x)?x:null;
const pct=(x:number)=>Math.max(0,Math.min(100,x));
const impressionLabel:Record<string,string>={
  beneficio_suspeito:"Benefício suspeito",efeito_adverso_suspeito:"Efeito adverso suspeito",
  sem_alteracao_percebida:"Sem alteração percebida",indeterminado:"Relação indeterminada",
};
function ClinicalIntelligence() {
  const {patient}=useApp();
  return patient ? <ClinicalIntelligenceWorkspace key={patient.id}/> : null;
}
const currentInstant=()=>Date.now();
const referenceInput=(at:number)=>clinicalInput(at)+":"+String(new Date(at).getUTCSeconds()).padStart(2,"0");
function ClinicalIntelligenceWorkspace() {
  const {ws,accountWs,patient,data}=useApp();
  const meds=useMedicationInventory(patient?.id??"");
  const preferences=useMemo(()=>clinicalPreferences(accountWs.profile?.settings,patient?.id??""),[accountWs.profile?.settings,patient?.id]);
  const search=Route.useSearch();
  const [current,setCurrent]=useState(()=>search.at?Date.parse(search.at):currentInstant());
  const [draftTime,setDraftTime]=useState(()=>referenceInput(current));
  const [timeError,setTimeError]=useState("");
  const [hoursOverride,setHoursOverride]=useState<number|null>(null);
  const hours=hoursOverride??preferences.lookbackHours;
  const [tab,setTab]=useState("copilot");
  const [hypothesisLimit,setHypothesisLimit]=useState(15);
  const setReference=(at:string)=>{
    const wallClock=/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::[0-5]\d)?$/.test(at);
    const resolved=wallClock?parseClinicalInput(at.slice(0,16)):at;
    const value=resolved?Date.parse(resolved)+(wallClock&&at.length===19?Number(at.slice(17,19))*1000:0):NaN;
    if(!Number.isFinite(value)||value>Date.now()){setTimeError("Informe um horário válido, até o momento atual.");return;}
    setCurrent(value);setDraftTime(referenceInput(value));setTimeError("");
  };
  const analyzeObservation=(at:string)=>{setReference(at);setTab("moment");};
  const doses=useMemo(()=>ws.doses.filter(d=>!d.archived&&!d.demo&&Date.parse(d.at)<=current),[ws.doses,current]);
  const checks=useMemo(()=>ws.checkins.filter(c=>Date.parse(c.at)<=current),[ws.checkins,current]);
  const analysis=useMemo(()=>summarizeClinicalTrends(checks,current),[checks,current]);
  const reports=useMemo(()=>clinicianMedicationObservations(checks),[checks]);
  const exposureInputs=useMemo(()=>doses.map(d=>({
    id:d.id,at:d.at,name:[...new Set([d.substance_name,data.substances.find(s=>s.id===d.substance_id)?.generic].filter(Boolean))].join(" · "),substanceId:d.substance_id,amount:d.amount,unit:d.unit,route:d.route,
  })),[doses,data.substances]);
  const hypotheses=useMemo(()=>evaluateClinicalHypotheses(
    exposureInputs.map(e=>({id:e.id,at:e.at,name:e.name,dose:e.amount+" "+e.unit,route:e.route})),
    checks.map(c=>{
      const s=obj(c.scores),sl=obj(c.sleep);
      return {id:c.id,at:c.at,origin:c.kind,text:observedCheckinText(c),
        anxiety:number(s.ansiedade),energy:number(s.energia),sleepHours:number(sl.hours),
        sleepQuality:number(s.qualidade_sono),sleepLatencyMin:number(sl.latencyMinutes)};
    }),preferences
  ),[exposureInputs,checks,preferences]);
  const narratives=useMemo(()=>patient?buildPatientNarrative(patient,exposureInputs,checks):[],[patient,exposureInputs,checks]);
  if(!patient)return null;
  return <div className="space-y-5">
    <PageHeader eyebrow={patient.display_label||patient.code} title="Inteligência Clínica"
      description={`${doses.length} administrações · ${checks.length} check-ins · ${reports.length} avaliações clínicas por medicamento até o horário analisado. Síntese automática do prontuário, efeitos, interações, tratamento e evolução.`}/>
    <details className="space-y-3 rounded-xl border bg-card p-4" aria-label="Horário e período da análise">
      <summary className="cursor-pointer text-sm font-medium">Horário e filtros · {fmtDateTime(new Date(current).toISOString())} · últimas {hours} h</summary>
      <form className="flex flex-wrap items-end gap-3" onSubmit={event=>{event.preventDefault();setReference(draftTime);}}>
        <label className="text-xs">Horário a analisar · São Paulo<Input type="datetime-local" step="1" value={draftTime} max={referenceInput(Date.now())} onChange={e=>setDraftTime(e.target.value)}/></label>
        <label className="text-xs">Período das exposições e observações<select className="mt-1 block h-10 rounded border bg-background px-2 text-sm" value={hours} onChange={e=>setHoursOverride(Number(e.target.value))}>{[...new Set([6,12,24,48,72,168,preferences.lookbackHours])].sort((a,b)=>a-b).map(value=><option key={value} value={value}>Últimas {value} h</option>)}</select></label>
        <Button type="submit" variant="outline">Analisar horário</Button><Button type="button" variant="outline" onClick={()=>setReference(new Date(currentInstant()).toISOString())}>Atualizar para agora</Button>
      </form>
      {timeError&&<p role="alert" className="text-xs">{timeError}</p>}
      <p className="text-xs text-muted-foreground">Referência aplicada: {fmtDateTime(new Date(current).toISOString())} · {CLINICAL_ZONE}. Doses e observações posteriores ficam fora da análise. Os painéis longitudinais usam os registros até essa referência.</p>
      <div className="flex flex-wrap gap-3 text-xs"><Link to="/exposicoes" className="underline">Registrar ou corrigir exposição</Link><Link to="/diario" className="underline">Fazer ou editar check-in</Link><Link to="/pacientes" className="underline">Editar tratamento e prontuário</Link><Link to="/substancias" className="underline">Editar conhecimento farmacológico</Link></div>
      <ClinicalAnalysisSettings value={preferences} onSaved={next=>setHoursOverride(next.lookbackHours)}/>
    </details>
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList className="flex h-auto flex-wrap justify-start"><TabsTrigger value="copilot">Copiloto clínico</TabsTrigger><TabsTrigger value="workbench">Documentação clínica</TabsTrigger><TabsTrigger value="moment">Momento e efeitos</TabsTrigger><TabsTrigger value="treatment">Tratamento e padrões</TabsTrigger><TabsTrigger value="longitudinal">Evolução longitudinal</TabsTrigger><TabsTrigger value="knowledge">Conhecimento e interações</TabsTrigger></TabsList>
      <TabsContent value="copilot" className="space-y-4"><ClinicalCopilot ws={ws} data={data} patient={patient} medications={meds.data?.medications??[]} referenceTime={current} lookbackHours={hours} preferences={preferences} onNavigate={setTab} onRefresh={()=>setReference(new Date().toISOString())}/></TabsContent>
      <TabsContent forceMount value="workbench" className="space-y-4 data-[state=inactive]:hidden"><ClinicalWorkbench referenceTime={current} onAnalyzeTime={analyzeObservation}/></TabsContent>
      <TabsContent value="knowledge" className="space-y-4"><ClinicalKnowledgePanel/></TabsContent>
      <TabsContent forceMount value="moment" className="space-y-4 data-[state=inactive]:hidden"><ClinicalTemporalInsights doses={doses} referenceTime={current} lookbackHours={hours}/><ClinicalMomentPanel referenceTime={current} lookbackHours={hours} preferences={preferences} onReferenceTimeChange={setReference}/></TabsContent>
      <TabsContent forceMount value="treatment" className="space-y-4 data-[state=inactive]:hidden"><ClinicalTreatmentPanel referenceTime={current} lookbackHours={hours}/><TreatmentCoursePanel ws={ws} referenceTime={current}/></TabsContent>
      <TabsContent forceMount value="longitudinal" className="space-y-5 data-[state=inactive]:hidden">
    <p className="text-sm text-muted-foreground">Os achados abaixo relacionam observações registradas e exposições antecedentes. Os filtros podem ser editados e cada hipótese pode receber revisão clínica. A <Link to="/inteligencia" className="underline">extração de texto com IA</Link> permanece disponível separadamente.</p>
    <DiaryIntelligence key={patient.id} referenceTime={current}/>
    <Section title="Evolução ao despertar" description="Comparação entre o primeiro basal e até sete basais posteriores. Registros livres ficam em uma comparação separada. Pontuações maiores significam maior intensidade do atributo.">
      {!analysis.baseline&&<p className="text-sm">Ainda não há linha basal. Registre um <Link to="/diario" className="underline">check-in basal no diário</Link> para habilitar comparação.</p>}
      {analysis.baseline&&<p className="text-sm">Linha basal registrada em {new Date(analysis.baseline.at).toLocaleString("pt-BR")} · {analysis.followups.length} basal(is) posteriores.</p>}
      {analysis.baseline&&!analysis.trends.length&&<p className="mt-2 text-sm text-muted-foreground">Nenhum indicador comparável foi preenchido antes e depois do basal.</p>}
      <div className="mt-3 grid gap-3 md:grid-cols-2">{analysis.trends.map(t=><article key={t.key} className="rounded-lg border border-border p-3">
        <div className="flex items-center justify-between gap-2 text-sm"><strong>{t.label}</strong>
          <Badge variant="outline">{t.key==="horas_sono"?"variação":t.delta===0?"sem variação numérica":t.direction+" numérica"}</Badge>
        </div>
        <div className="mt-2 flex justify-between text-xs text-muted-foreground"><span>Basal: {t.baseline}{t.key==="horas_sono"?" h":"/100"}</span><span>Atual: {t.current}{t.key==="horas_sono"?" h":"/100"} · Δ {t.delta>0?"+":""}{t.delta}</span></div>
        {t.key!=="horas_sono"&&<div className="relative mt-1 h-2 overflow-hidden rounded bg-muted"><div className="h-full rounded bg-primary" style={{width:pct(t.current)+"%"}}/></div>}
        <p className="mt-2 text-xs">{t.comparison}</p><p className="text-xs text-muted-foreground">{t.caveat}</p>
      </article>)}</div>
      <p className="mt-3 text-xs text-muted-foreground">{analysis.limitations.join(" ")}</p>
    </Section>
    <Section title="Mudanças nos registros livres" description="Cada registro livre é comparado ao último basal anterior, quando há escalas preenchidas em ambos e intervalo de até 24 h. A janela organiza a leitura e não confirma o mesmo período de vigília.">
      {!analysis.momentComparisons.length&&<p className="text-sm text-muted-foreground">Ainda não há um registro livre com basal próximo e indicadores em comum. Respostas ausentes continuam sem avaliação.</p>}
      <div className="space-y-3">{analysis.momentComparisons.slice().reverse().map(comparison=><article key={comparison.checkin.id} className="rounded-lg border border-border p-3 text-sm">
        <strong>{new Date(comparison.checkin.at).toLocaleString("pt-BR")} · registro livre</strong>
        <p className="text-xs text-muted-foreground">Basal de referência: {new Date(comparison.baseline.at).toLocaleString("pt-BR")} · intervalo {comparison.elapsedHours} h</p>
        <div className="mt-2 flex flex-wrap gap-2">{comparison.trends.map(t=><Badge key={t.key} variant="outline">{t.label}: {t.baseline} → {t.current}/100 · Δ {t.delta>0?"+":""}{t.delta}</Badge>)}</div>
        {observedCheckinText(comparison.checkin)&&<p className="mt-2 whitespace-pre-wrap">{observedCheckinText(comparison.checkin)}</p>}
        <p className="mt-2 text-xs text-muted-foreground">{comparison.trends[0]?.caveat}</p>
      </article>)}</div>
    </Section>
    <Section title="Hipóteses clínicas por observação" description="Só são formuladas quando há queixa ou achado documentado. O sistema relaciona temporalidade e mecanismos plausíveis, sem confirmar causalidade.">
      {!hypotheses.length&&<p className="text-sm text-muted-foreground">Sem hipóteses temporais específicas com os dados atuais. Isso não confirma ausência de efeitos.</p>}
      <div className="space-y-3">{[...hypotheses].sort((a,b)=>Date.parse(checks.find(c=>c.id===b.observedId)?.at??"")-Date.parse(checks.find(c=>c.id===a.observedId)?.at??"")).slice(0,hypothesisLimit).map(h=><article key={h.key} className="rounded-lg border border-border p-3">
        <div className="mb-2 flex items-center gap-2"><Badge variant="outline">{h.system}</Badge><h3 className="text-sm font-semibold">{h.title}</h3></div>
        <p className="text-sm"><strong>Observação:</strong> {h.observed}</p>
        <p className="text-sm"><strong>Exposição antecedente:</strong> {h.exposure}</p>
        <p className="mt-1 text-sm">{h.explanation}</p>
        <p className="mt-1 text-xs text-muted-foreground">{h.uncertainty} · {h.confidence}</p>
        {h.criteria&&<p className="mt-2 text-xs text-muted-foreground">{h.criteria}</p>}
        {checks.find(c=>c.id===h.observedId)&&<div className="mt-2 flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={()=>analyzeObservation(checks.find(c=>c.id===h.observedId)!.at)}>Conferir fases no horário da observação</Button><MoodCheckinDialog entry={checks.find(c=>c.id===h.observedId)!} trigger={<Button variant="outline" size="sm">Editar observação</Button>}/></div>}
        <ClinicalFindingReview patientId={patient.id} assessments={ws.assessments} findingKey={"hypothesis:"+h.key} title={h.title} doseIds={h.sourceIds} referenceTime={Date.parse(checks.find(c=>c.id===h.observedId)?.at??"")||current} original={h}/>
      </article>)}</div>
      {hypotheses.length>hypothesisLimit&&<Button variant="outline" className="mt-3" onClick={()=>setHypothesisLimit(value=>value+15)}>Mostrar mais hipóteses ({hypotheses.length-hypothesisLimit})</Button>}
    </Section>
    <Section title="Avaliação individual dos medicamentos" description="Notas médicas explícitas nos check-ins. O tempo de tratamento contextualiza, mas não determina se um sintoma é adverso ou decorrente do transtorno.">
      {!reports.length&&<p className="text-sm text-muted-foreground">Nenhuma avaliação medicamentosa individual registrada. Utilize a seção de avaliação profissional do <Link to="/diario" className="underline">check-in livre</Link>.</p>}
      <div className="space-y-2">{reports.slice(0,30).map((r,index)=>{
        const med=meds.data?.medications.find(m=>m.id===r.medicationId);
        const started=med?.start_date?Date.parse(med.start_date+"T12:00:00"):NaN;
        const duration=Number.isFinite(started)?Math.max(0,Math.floor((Date.parse(r.at)-started)/86_400_000)):null;
        return <article key={r.checkinId+"-"+r.medicationId+"-"+index} className="rounded-lg border border-border p-3">
          <div className="flex flex-wrap items-center gap-2"><strong className="text-sm">{r.medicationName}</strong>
            <Badge variant={r.impression==="efeito_adverso_suspeito"?"destructive":"outline"}>{impressionLabel[r.impression]||r.impression}</Badge></div>
          <p className="text-xs text-muted-foreground">{new Date(r.at).toLocaleString("pt-BR")} · {duration===null?"Duração do uso não confirmada":"Dia aproximado "+duration+" desde a data de início registrada"} · {r.onset}</p>
          {r.symptom&&<p className="mt-1 text-sm">Observação: {r.symptom}</p>}
          {r.clinicianNote&&<p className="mt-1 whitespace-pre-wrap text-sm">Nota profissional: {r.clinicianNote}</p>}
          {checks.find(c=>c.id===r.checkinId)&&<div className="mt-2"><MoodCheckinDialog entry={checks.find(c=>c.id===r.checkinId)!} trigger={<Button size="sm" variant="outline">Editar avaliação no check-in</Button>}/></div>}
          <p className="mt-2 text-xs text-muted-foreground">Registro de hipótese clínica, não evento adverso confirmado. Sintomas após meses de tratamento também podem ser farmacológicos; revisar dose, interações, adesão, privação de sono, transtorno basal e fatores concorrentes.</p>
        </article>;
      })}</div>
      {checks.filter(c=>Boolean(obj(obj(c.sleep).clinical).note)).slice(-5).map(c=><p key={c.id} className="mt-2 border-l-2 pl-3 text-sm"><strong>Nota clínica de {new Date(c.at).toLocaleDateString("pt-BR")}:</strong> {String(obj(obj(c.sleep).clinical).note)}</p>)}
    </Section>
    <ToleranceAlertsPanel patientId={patient.id} exposures={exposureInputs.filter(d=>current-Date.parse(d.at)<=48*3_600_000)} reference={current}/>
    <Section title="Síntese complementar e segurança" description="Contexto do prontuário e advertências clínicas de revisão.">
      {narratives.map(f=><article key={f.id} className="mb-3 rounded-lg border border-border p-3">
        <div className="mb-1 flex items-center gap-2"><Badge variant={f.severity==="crítico"?"destructive":"outline"}>{f.area}</Badge><h3 className="font-semibold">{f.heading}</h3></div>
        <p className="text-sm"><strong>Base registrada:</strong> {f.evidence}</p>
        <p className="mt-1 text-sm">{f.interpretation}</p><p className="mt-1 text-sm">{f.nextSteps}</p>
        <p className="mt-1 text-xs text-muted-foreground">{f.caveat}</p>
        <a className="text-xs underline" href={f.source} target="_blank" rel="noreferrer">Referência de apoio</a>
        <ClinicalFindingReview patientId={patient.id} assessments={ws.assessments} findingKey={"narrative:"+f.id} title={f.heading} referenceTime={current} original={f}/>
      </article>)}
      <Link to="/pacientes" className="text-xs underline">Editar informações do prontuário usadas nesta síntese</Link>
    </Section>
    <Section title="Revisões clínicas registradas" description="Interpretações salvas mantêm o horário e os dados analisados. Reabrir o horário calcula a leitura com os dados atualmente disponíveis; alterações de contexto são sinalizadas.">
      {!ws.assessments.some(row=>typeof obj(row.snapshot).clinical_review_key==="string")&&<p className="text-sm text-muted-foreground">Nenhuma revisão deste módulo foi salva ainda.</p>}
      <div className="space-y-2">{ws.assessments.filter(row=>typeof obj(row.snapshot).clinical_review_key==="string").sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(row=><details key={row.id} className="rounded border p-3 text-sm"><summary className="cursor-pointer">{row.title} · {fmtDateTime(row.reference_time)}</summary><p className="mt-2 whitespace-pre-wrap">{row.note}</p>{typeof obj(row.findings).justification==="string"&&<p className="mt-1 text-xs">Justificativa: {String(obj(row.findings).justification)}</p>}{typeof obj(row.findings).source==="string"&&Boolean(obj(row.findings).source)&&<p className="text-xs">Fonte: {String(obj(row.findings).source)}</p>}<p className="mt-1 text-xs text-muted-foreground">Salva em {fmtDateTime(row.created_at)} · {row.dose_entry_ids.length} exposição(ões) vinculada(s)</p>{row.reference_time&&<Button className="mt-2" size="sm" variant="outline" onClick={()=>analyzeObservation(row.reference_time!)}>Reabrir horário analisado</Button>}</details>)}</div>
    </Section>
      </TabsContent>
    </Tabs>
  </div>;
}
