import { PatientAnalysisGate } from "@/components/patients/PatientAnalysisGate";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { LoadingBlock } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { DoseDialog } from "@/components/doses/DoseDialog";
import { MoodCheckinDialog } from "@/components/journal/MoodCheckinDialog";
import { CurvesPage } from "./curvas";
import { fmtDateTime } from "@/lib/format";

export const Route=createFileRoute("/_authenticated/sessoes/$sessionId")({
  head:()=>({meta:[{title:"Detalhes da sessão — Norte"}]}),
  component: ()=><PatientAnalysisGate area="Detalhe da sessão"><SessionDetail/></PatientAnalysisGate>,
});
function SessionDetail(){
  const {sessionId}=Route.useParams();
  const {ws,isLoading}=useApp();
  if(isLoading)return <LoadingBlock/>;
  const session=ws.journal.find(j=>j.id===sessionId);
  if(!session)return <div className="space-y-3"><p>Sessão não encontrada ou sem acesso.</p><Button asChild variant="outline"><Link to="/sessoes">Voltar às sessões</Link></Button></div>;
  const exposures=ws.doses.filter(d=>d.session_id===sessionId&&!d.archived);
  const notes=Array.isArray(session.timed_notes)?session.timed_notes as Array<{at?:string|null;text:string}>:[];
  const related=new Set(exposures.map(d=>d.id));
  const checkins=ws.checkins.filter(c=>c.related_dose_ids.some(id=>related.has(id)));
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Button asChild size="sm" variant="outline"><Link to="/sessoes">Todas as sessões</Link></Button>
      <DoseDialog ws={ws} preset={{session_id:sessionId}} trigger={<Button>+ Adicionar exposição nesta sessão</Button>}/>
      <MoodCheckinDialog relatedDoseIds={ws.doses.filter(d=>d.session_id===sessionId&&!d.archived).map(d=>d.id)} trigger={<Button variant="secondary">+ Check-in desta sessão</Button>}/>
    </div>
    <CurvesPage sessionId={sessionId}/>
    {(notes.length>0||session.body||checkins.length>0)&&<section className="rounded-lg border border-border p-4">
      <h2 className="font-serif text-lg font-semibold">Diário e check-ins vinculados</h2>
      {session.body&&<p className="mt-2 whitespace-pre-wrap text-sm">{session.body}</p>}
      <ul className="mt-3 space-y-2 text-sm">
        {notes.map((n,i)=><li key={i}><span className="text-xs text-muted-foreground">{n.at?fmtDateTime(n.at):"sem horário"}</span> · {n.text}</li>)}
        {checkins.map(c=><li key={c.id}><span className="text-xs text-muted-foreground">{fmtDateTime(c.at)}</span> · Check-in {c.overall||"sem avaliação global"} · {c.notes}</li>)}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">Somente check-ins que referenciam explicitamente exposições desta sessão são atribuídos à sessão; coincidência temporal não prova vínculo.</p>
    </section>}
  </div>;
}
