import { PatientAnalysisGate } from "@/components/patients/PatientAnalysisGate";
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Plus, Activity, Clock, NotebookText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, LoadingBlock, EmptyState } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { insertRow, useMutate } from "@/lib/db/workspace";
import { DoseDialog } from "@/components/doses/DoseDialog";
import { fmtDateTime } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/sessoes/")({
  head:()=>({meta:[{title:"Sessões farmacológicas — Norte"}]}),
  component: ()=><PatientAnalysisGate area="Sessões"><SessionsPage/></PatientAnalysisGate>,
});

function SessionsPage(){
  const {ws,isLoading}=useApp();
  const mutate=useMutate();
  const [name,setName]=useState("");
  const [creating,setCreating]=useState(false);
  const records=ws.journal.filter(j=>j.source_system!=="mood_diary").filter(j=>
    !j.archived && (ws.doses.some(d=>!d.archived && d.session_id===j.id) ||
    j.tags.includes("sessao") || j.source_system==="fracton" || j.source_label?.includes("Fracton")))
    .sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  const create=async()=>{
    const title=name.trim();
    if(!title){toast.error("Digite o nome da sessão.");return;}
    setCreating(true);
    try{await mutate(()=>insertRow("journal_entries",{title,at:new Date().toISOString(),
      body:"",location:"",tags:["sessao"],data_nature:"relatado"} as never));
      setName("");toast.success("Sessão criada.");}
    catch(e){toast.error((e as Error).message);}
    finally{setCreating(false);}
  };
  if(isLoading)return <LoadingBlock/>;
  return <div>
    <PageHeader eyebrow="Diário farmacológico" title="Sessões" description="Organize exposições por sessão. Cada sessão tem seu próprio gráfico, notas, check-ins e análise de interações." />
    <div className="mb-5 rounded-xl border border-border p-4">
      <h3 className="mb-2 font-semibold">Criar sessão — apenas um nome</h3>
      <div className="flex flex-wrap gap-2"><Input className="min-w-48 flex-1" value={name} onChange={e=>setName(e.target.value)} placeholder="Ex.: Tratamento, noite de quinta, observação..." onKeyDown={e=>{if(e.key==="Enter")void create()}}/>
      <Button onClick={()=>void create()} disabled={creating}><Plus/>Criar</Button></div>
    </div>
    {!records.length?<EmptyState title="Nenhuma sessão criada."/>:<div className="grid gap-3 md:grid-cols-2">
      {records.map(j=>{
        const exposures=ws.doses.filter(d=>!d.archived && d.session_id===j.id).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
        const names=[...new Set(exposures.map(d=>d.substance_name))];
        return <article key={j.id} className="rounded-lg border border-border p-4">
          <p className="text-xs text-muted-foreground"><Clock className="mr-1 inline size-3"/>{fmtDateTime(j.at)}</p>
          <h2 className="mt-1 font-serif text-xl font-semibold">{j.title||"Sessão sem título"}</h2>
          <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground"><span><Activity className="mr-1 inline size-3"/>{exposures.length} exposições</span><span><NotebookText className="mr-1 inline size-3"/>{Array.isArray(j.timed_notes)?j.timed_notes.length:0} notas</span></div>
          <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{names.join(" · ") || "Nenhuma exposição ainda."}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" asChild><Link to="/sessoes/$sessionId" params={{sessionId:j.id}}>Abrir gráfico e interações</Link></Button>
            <DoseDialog ws={ws} preset={{session_id:j.id}} trigger={<Button size="sm" variant="outline"><Plus/>Exposição</Button>}/>
          </div>
        </article>;
      })}
    </div>}
  </div>;
}
