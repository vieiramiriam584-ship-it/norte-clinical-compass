import { useState } from "react";
import { createFileRoute, Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Plus, ShieldCheck, UserRound, Link2Off } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState, LoadingBlock, PageHeader, Section } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { createPatient, unassignedDoseIds, usePatientMutate, usePatientWorkspace } from "@/lib/db/patients";
import { fmtDateTime } from "@/lib/format";
// This is a parent route. Without <Outlet/> its /$patientId child silently never renders.
export const Route=createFileRoute("/_authenticated/pacientes")({component:PatientsLayout});
export function PatientsLayout(){
 const pathname=useLocation({select:l=>l.pathname});
 return /^\/pacientes\/[^/]+\/?$/.test(pathname)
   ? <Outlet/>
   : <PatientsPage/>;
}
function PatientsPage(){
 const {ws,isLoading:loadingWs}=useApp();
 const {data,isLoading,error}=usePatientWorkspace();
 const mutate=usePatientMutate();
 const navigate=useNavigate();
 const [code,setCode]=useState("");const [label,setLabel]=useState("");const [busy,setBusy]=useState(false);
 const create=async()=>{
  if(!code.trim()){toast.error("Informe um código pseudônimo.");return;}
  setBusy(true);
  try{const created=await mutate(()=>createPatient({code,display_label:label}));setCode("");setLabel("");toast.success("Paciente criado. Prontuário individual disponível.");await navigate({to:"/pacientes/$patientId",params:{patientId:created.id}});}
  catch(e){toast.error((e as Error).message)}finally{setBusy(false)}
 };
 if(isLoading||loadingWs)return <LoadingBlock/>;
 if(error)return <p role="alert" className="text-destructive">{String(error)}</p>;
 if(!data)return null;
 const unassigned=unassignedDoseIds(data,ws.doses.filter(d=>!d.archived).map(d=>d.id)).length;
 return <div>
  <PageHeader eyebrow="Prontuários" title="Pacientes" description="Contexto confirmado, exposições e check-ins separados por paciente. Identifique preferencialmente por código pseudônimo." />
  <Section title="Novo paciente" description="Somente código é obrigatório. Nenhum registro anterior será atribuído automaticamente.">
   <div className="grid gap-3 sm:grid-cols-[1fr_1.2fr_auto] sm:items-end">
    <label className="text-sm">Código do paciente<Input className="mt-1" value={code} maxLength={80} onChange={e=>setCode(e.target.value)} placeholder="Ex.: PC-001"/></label>
    <label className="text-sm">Nome de exibição (opcional)<Input className="mt-1" value={label} onChange={e=>setLabel(e.target.value)} placeholder="Identificador não nominativo"/></label>
    <Button disabled={busy} onClick={()=>void create()}><Plus className="size-4"/>Criar</Button>
   </div>
  </Section>
  {unassigned>0&&<p className="my-4 rounded-xl border border-amber-500/30 p-3 text-sm text-muted-foreground"><Link2Off className="mr-1 inline size-4"/>Existem {unassigned} exposições históricas sem paciente vinculado. Elas não participam das análises por paciente até atribuição manual.</p>}
  <div className="mt-5 grid gap-3 md:grid-cols-2">
   {data.patients.filter(p=>!p.archived).map(p=>{
    const n=data.exposures.filter(x=>x.patient_id===p.id).length;
    const c=data.checkins.filter(x=>x.patient_id===p.id).length;
    return <article key={p.id} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2"><div><p className="text-xs text-muted-foreground">{p.code}</p><h2 className="mt-1 text-lg font-semibold">{p.display_label||"Paciente sem nome"}</h2></div><UserRound className="size-5 text-primary"/></div>
      <p className="mt-3 text-sm text-muted-foreground">{n} exposições · {c} check-ins · {p.confirmed_diagnoses && Array.isArray(p.confirmed_diagnoses)?p.confirmed_diagnoses.length:0} diagnósticos cadastrados</p>
      {p.risk_history&&<Badge variant="outline" className="mt-2"><ShieldCheck className="mr-1 size-3"/>Histórico de risco documentado</Badge>}
      <p className="mt-2 text-xs text-muted-foreground">Cadastro {fmtDateTime(p.created_at)}</p>
      <Button className="mt-4 w-full" asChild><Link to="/pacientes/$patientId" params={{patientId:p.id}}>Abrir prontuário e análise</Link></Button>
    </article>;
   })}
  </div>
  {!data.patients.length&&<EmptyState title="Nenhum paciente cadastrado" description="Crie um identificador clínico para separar os registros e impedir atribuições indevidas."/>}
 </div>;
}
