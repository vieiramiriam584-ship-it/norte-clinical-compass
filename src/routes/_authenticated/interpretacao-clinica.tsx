import {TreatmentCoursePanel} from "@/components/patients/TreatmentCoursePanel";
import {DiaryIntelligence} from "@/components/journal/DiaryIntelligence";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { PatientAnalysisGate } from "@/components/patients/PatientAnalysisGate";
import { ToleranceAlertsPanel } from "@/components/patients/ToleranceAlertsPanel";
import { Badge } from "@/components/ui/badge";
import { PageHeader, Section } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { useMedicationInventory } from "@/lib/db/medication-inventory";
import { buildPatientNarrative } from "@/lib/engine/patient-context";
import { evaluateClinicalHypotheses } from "@/lib/engine/clinical-hypotheses";
import { summarizeClinicalTrends, clinicianMedicationObservations } from "@/lib/engine/longitudinal-checkins";
import { observedCheckinText } from "@/lib/engine/checkin-narrative";

export const Route = createFileRoute("/_authenticated/interpretacao-clinica")({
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
  const {ws,patient}=useApp();
  const meds=useMedicationInventory(patient?.id??"");
  const current=useMemo(()=>Date.now(),[]);
  const doses=useMemo(()=>ws.doses.filter(d=>!d.archived&&Date.parse(d.at)<=current),[ws.doses,current]);
  const checks=useMemo(()=>ws.checkins.filter(c=>Date.parse(c.at)<=current),[ws.checkins,current]);
  const analysis=useMemo(()=>summarizeClinicalTrends(checks,current),[checks,current]);
  const reports=useMemo(()=>clinicianMedicationObservations(checks),[checks]);
  const exposureInputs=useMemo(()=>doses.map(d=>({
    id:d.id,at:d.at,name:d.substance_name,substanceId:d.substance_id,amount:d.amount,unit:d.unit,route:d.route,
  })),[doses]);
  const hypotheses=useMemo(()=>evaluateClinicalHypotheses(
    exposureInputs.map(e=>({id:e.id,at:e.at,name:e.name,dose:e.amount+" "+e.unit,route:e.route})),
    checks.map(c=>{
      const s=obj(c.scores),sl=obj(c.sleep);
      return {id:c.id,at:c.at,origin:c.kind,text:observedCheckinText(c),
        anxiety:number(s.ansiedade),energy:number(s.energia),sleepHours:number(sl.hours),
        sleepQuality:number(s.qualidade_sono),sleepLatencyMin:number(sl.latencyMinutes)};
    })
  ),[exposureInputs,checks]);
  const narratives=useMemo(()=>patient?buildPatientNarrative(patient,exposureInputs,checks):[],[patient,exposureInputs,checks]);
  if(!patient)return null;
  return <div className="space-y-5">
    <PageHeader eyebrow={patient.display_label||patient.code} title="Inteligência Clínica"
      description={`${doses.length} administrações · ${checks.length} check-ins · ${reports.length} avaliações clínicas por medicamento. Revisão longitudinal com origem e incertezas.`}/>
    <p className="text-sm text-muted-foreground">Este módulo gera hipóteses a partir de observações registradas e duração de tratamento; a <Link to="/inteligencia" className="underline">Inteligência Artificial</Link> é uma ferramenta separada para extrair dados de texto livre. Nenhuma inferência é diagnóstico ou atribuição causal automática.</p>
    <TreatmentCoursePanel ws={ws}/>
    <DiaryIntelligence key={patient.id}/>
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
      <div className="space-y-3">{hypotheses.slice(-15).map(h=><article key={h.key} className="rounded-lg border border-border p-3">
        <div className="mb-2 flex items-center gap-2"><Badge variant="outline">{h.system}</Badge><h3 className="text-sm font-semibold">{h.title}</h3></div>
        <p className="text-sm"><strong>Observação:</strong> {h.observed}</p>
        <p className="text-sm"><strong>Exposição antecedente:</strong> {h.exposure}</p>
        <p className="mt-1 text-sm">{h.explanation}</p>
        <p className="mt-1 text-xs text-muted-foreground">{h.uncertainty} · {h.confidence}</p>
      </article>)}</div>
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
      </article>)}
    </Section>
  </div>;
}
