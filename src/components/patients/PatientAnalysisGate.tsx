import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { LoadingBlock, PageHeader } from "@/components/kit";
import { usePatientWorkspace } from "@/lib/db/patients";

/** Fail-closed guard for legacy modules written for a single profile per account.
 * Patient-specific views use explicit associations; do not mix unrelated records.
 */
export function PatientAnalysisGate({children,area}:{children:ReactNode;area:string}){
 const q=usePatientWorkspace();
 if(q.isLoading)return <LoadingBlock/>;
 if(q.error)return <p role="alert" className="text-destructive">Não foi possível validar o contexto do paciente: {String(q.error)}. A análise ficou indisponível.</p>;
 const patients=q.data?.patients.filter(p=>!p.archived)??[];
 if(!patients.length)return <>{children}</>;
 return <div>
  <PageHeader eyebrow="Proteção de prontuários" title={"Escolha o paciente — "+area}
   description="Esta função foi criada quando havia apenas um perfil por conta. Para evitar cruzar históricos clínicos, abra a análise individual de cada paciente."/>
  <div className="grid gap-3 md:grid-cols-2">{patients.map(p=>
   <div key={p.id} className="rounded-xl border border-border bg-card p-4">
    <p className="text-xs text-muted-foreground">{p.code}</p>
    <h2 className="font-semibold">{p.display_label||"Paciente sem nome"}</h2>
    <Button className="mt-3 w-full" asChild><Link to="/pacientes/$patientId" params={{patientId:p.id}}>Abrir análise individual</Link></Button>
   </div>)}</div>
  <p className="mt-4 text-xs text-muted-foreground">As funcionalidades legadas de toda a conta continuarão acessíveis para arquivos históricos somente após implementação de escopo individual. Nenhum vínculo de registros foi alterado.</p>
 </div>;
}
