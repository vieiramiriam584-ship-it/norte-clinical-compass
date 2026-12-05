import { VitalDialog } from "@/components/clinical/VitalDialog";
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PatientAnalysisGate } from "@/components/patients/PatientAnalysisGate";
import { PageHeader, Section, EmptyState, LoadingBlock } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { DoseDialog } from "@/components/doses/DoseDialog";
import { MoodCheckinDialog } from "@/components/journal/MoodCheckinDialog";
import { useApp } from "@/lib/db/use-app";
import type { Workspace } from "@/lib/db/workspace";
import { clinicalDateTime } from "@/lib/engine/clinical-workbench";
import { eligibleReviewDoses, exposureReview, referenceForCheckin, vitalSummary } from "@/lib/engine/exposure-review";
import { observedCheckinText } from "@/lib/engine/checkin-narrative";
import { object } from "@/lib/engine/night-diary";

export const Route = createFileRoute("/_authenticated/resposta-ao-tratamento")({
  validateSearch: (s: Record<string,unknown>): {registro?:string; tomada?:string} => ({
    ...(typeof s.registro==="string" ? {registro:s.registro} : {}),
    ...(typeof s.tomada==="string" ? {tomada:s.tomada} : {}),
  }),
  head: () => ({meta: [{title:"Resposta ao tratamento — Norte"}]}),
  component: () => <PatientAnalysisGate area="Resposta ao tratamento"><ReviewPage/></PatientAnalysisGate>,
});

function HistoricalNotes({ws,record}:{ws:Workspace;record?:string}) {
  const records = ws.journal.filter(j=>!j.archived && j.source_system!=="mood_diary" &&
    (j.tags.includes("sessao") || j.source_system==="fracton" || j.source_label?.includes("Fracton") || ws.doses.some(d=>d.session_id===j.id)))
    .sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  if (!records.length && !record) return null;
  return <details open={record ? true : undefined} className="rounded-xl border bg-card p-4">
    <summary className="cursor-pointer font-semibold">Anotações anteriores ({records.length})</summary>
    {record&&!records.some(j=>j.id===record)&&<p className="mt-2 text-sm">Este registro não está disponível no prontuário ativo.</p>}
    {records.map(j=>{
      const linked=ws.doses.filter(d=>d.session_id===j.id&&!d.archived&&!d.demo);
      const ids=new Set(linked.map(d=>d.id));
      const checks=ws.checkins.filter(c=>ids.has(c.dose_entry_id??"")||c.related_dose_ids?.some(id=>ids.has(id)));
      return <details key={j.id} open={j.id===record?true:undefined} className="mt-3 border-t pt-2 text-sm">
        <summary className="cursor-pointer">{j.title||"Anotação"} · {clinicalDateTime(j.at)}</summary>
        {j.body&&<p className="my-2 whitespace-pre-wrap">{j.body}</p>}
        {Array.isArray(j.timed_notes)&&j.timed_notes.map((n,i)=>{const note=object(n);return typeof note.text==="string"?<p key={i}>{typeof note.at==="string"?clinicalDateTime(note.at)+" · ":""}{note.text}</p>:null;})}
        {linked.map(d=><p key={d.id}>{clinicalDateTime(d.at)} · <Link className="text-primary underline" to="/resposta-ao-tratamento" search={{tomada:d.id}}>{d.substance_name} · {d.amount} {d.unit}</Link></p>)}
        {checks.map(c=><p key={c.id}>{clinicalDateTime(c.at)} · Check-in {c.kind} · {observedCheckinText(c)||c.overall}</p>)}
      </details>;
    })}
  </details>;
}

function ReviewPage() {
  const {ws,isLoading,patient} = useApp();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [hours,setHours]=useState(6);
  if(isLoading)return <LoadingBlock/>;
  const now=Date.now(), doses=eligibleReviewDoses(ws.doses,now);
  const review=exposureReview(ws,search.tomada??doses[0]?.id??"",hours,now);
  const choose=(id:string)=>void navigate({search:{tomada:id},replace:true});
  return <div className="space-y-4">
    <PageHeader eyebrow="Prontuário" title="Resposta ao tratamento" description="Escolha uma tomada para comparar sintomas e medidas registrados antes e depois." actions={<DoseDialog ws={ws} trigger={<Button>Registrar exposição</Button>}/>}/>
    {!doses.length?<EmptyState title="Nenhuma exposição registrada para este paciente." description="Após registrar uma tomada, suas observações poderão ser comparadas aqui."/>:
      <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-[1fr_auto]">
        <label className="min-w-0 text-sm font-medium">Exposição<select aria-label="Exposição" value={review?.dose.id??""} onChange={e=>choose(e.target.value)} className="mt-1 block w-full rounded-md border bg-background p-2">
          {!review&&<option value="">Escolha uma tomada disponível</option>}
          {doses.map(d=><option key={d.id} value={d.id}>{clinicalDateTime(d.at)} · {d.substance_name} · {d.amount} {d.unit} · {[d.formulation,d.route].filter(Boolean).join(" · ")}</option>)}
        </select></label>
        <label className="text-sm font-medium">Janela de cada lado<select aria-label="Janela de cada lado" className="mt-1 block w-full rounded-md border bg-background p-2" value={hours} onChange={e=>setHours(Number(e.target.value))}>{[2,6,12,24].map(h=><option key={h} value={h}>{h} horas</option>)}</select></label>
      </div>}
    {review&&<>
      <Section title="Antes e depois" description={clinicalDateTime(review.from)+" até "+clinicalDateTime(review.through)+" · horário de São Paulo. Cada par usa o último valor anterior e o primeiro posterior à tomada."}>
        {review.readings.length?<div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{review.readings.map(r=><article key={[r.label,r.before?.id,r.after?.id].join("|")} className="rounded-lg border bg-background p-3">
          <h3 className="font-semibold">{r.label}</h3>
          {(["before","after"] as const).map(side=>{const v=r[side];return <p key={side} className="mt-1 text-xs"><b>{side==="before"?"Antes":"Depois"}</b> · {v?<>{v.value} {r.unit} · {clinicalDateTime(v.at)}{v.context&&" · "+v.context}</>:"sem registro"}</p>;})}
          {r.before&&r.after&&<p className="mt-2 text-sm font-medium">Variação de {Number((r.after.value-r.before.value).toFixed(2)).toLocaleString("pt-BR",{signDisplay:"exceptZero"})} {r.unit==="/100"?"pontos":r.unit}</p>}
        </article>)}</div>:<p className="text-sm text-muted-foreground">Ainda não há medidas comparáveis nesta janela.</p>}
        <div className="mt-4 flex flex-wrap gap-2"><MoodCheckinDialog key={review.dose.id} patientId={patient?.id} initialMode="livre" initialPurpose="Pós-dose" initialScale="100" relatedDoseIds={[review.dose.id]} trigger={<Button size="sm">Registrar check-in desta tomada</Button>}/>
          <VitalDialog key={"measure-"+review.dose.id} exposure={patient?{id:review.dose.id,patientId:patient.id}:undefined} trigger={<Button variant="outline" size="sm">Registrar sinais vitais</Button>}/><Button asChild variant="ghost" size="sm"><Link to="/curvas">Ver curvas e interações</Link></Button></div>
      </Section>
      <Section title="Contexto da comparação" description="Outras tomadas, postura e acontecimentos registrados ajudam a interpretar as diferenças. A sequência temporal, sozinha, deixa a causa em aberto.">
        <h3 className="text-sm font-semibold">Outras exposições na janela ({review.concurrent.length})</h3>
        {!review.concurrent.length&&<p className="mt-1 text-xs text-muted-foreground">Nenhuma outra tomada registrada no intervalo.</p>}
        {review.concurrent.map(d=><button type="button" key={d.id} onClick={()=>choose(d.id)} className="mt-1 block text-left text-sm text-primary underline">{clinicalDateTime(d.at)} · {d.substance_name} · {d.amount} {d.unit} · {d.route}</button>)}
        <details className="mt-4 border-t pt-3"><summary className="cursor-pointer text-sm font-medium">Observações e horários ({review.checkins.length+review.vitals.length})</summary>
          {review.checkins.map(c=><article key={c.id} className="mt-2 rounded border p-2 text-xs"><b>{clinicalDateTime(c.at)} · Check-in {c.kind}</b> · {referenceForCheckin(c,review.dose.id)}
            <p className="whitespace-pre-wrap">{observedCheckinText(c)||c.overall}</p>{Object.entries(object(c.scores)).filter(([,v])=>typeof v==="number").map(([k,v])=><span className="mr-2" key={k}>{k} {String(v)}</span>)}</article>)}
          {review.vitals.map(v=><p key={v.id} className="mt-2 text-xs">{clinicalDateTime(v.at)} · {vitalSummary(v)||"Outra medição registrada"} · {v.position?.replace(/_/g," ")}</p>)}
        </details>
      </Section>
    </>}
    <HistoricalNotes ws={ws} record={search.registro}/>
  </div>;
}
