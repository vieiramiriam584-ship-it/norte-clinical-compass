import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { LoadingBlock, PageHeader, Section } from "@/components/kit";
import { usePatientWorkspace } from "@/lib/db/patients";
export const Route=createFileRoute("/_authenticated/interpretacao-clinica")({
 head:()=>({meta:[{title:"Interpretação clínica — Norte"}]}),component:SelectPatient,
});
function SelectPatient(){
 const q=usePatientWorkspace();
 if(q.isLoading)return <LoadingBlock/>;
 if(q.error)return <p role="alert" className="text-destructive">Não foi possível carregar pacientes: {String(q.error)}</p>;
 const patients=q.data?.patients.filter(p=>!p.archived)??[];
 return <div>
  <PageHeader eyebrow="Análise contextual individual" title="Interpretação clínica" description="Selecione um paciente antes de interpretar exposições, diagnósticos confirmados, check-ins e riscos longitudinais. Nenhum registro é atribuído automaticamente."/>
  <Section title="Escolher paciente" description="Esta seleção é obrigatória para impedir mistura de dados clínicos de pessoas diferentes.">
   <div className="grid gap-3 sm:grid-cols-2">{patients.map(p=>
    <div className="rounded-xl border border-border bg-card p-4" key={p.id}>
     <p className="text-xs text-muted-foreground">{p.code}</p>
     <h2 className="font-semibold">{p.display_label||"Paciente sem identificação nominal"}</h2>
     <Button className="mt-3 w-full" asChild><Link to="/pacientes/$patientId" params={{patientId:p.id}} hash="interpretacao">Abrir interpretação deste paciente</Link></Button>
    </div>)}</div>
   {!patients.length&&<p className="text-sm text-muted-foreground">Nenhum paciente cadastrado. Crie um código pseudônimo e vincule explicitamente os registros.</p>}
   <Button variant="outline" className="mt-4" asChild><Link to="/pacientes">Gerenciar pacientes</Link></Button>
  </Section>
  <p className="mt-4 text-xs text-muted-foreground">Dados anteriores sem paciente vinculado não são analisados nesta tela. Risco e causalidade exigem avaliação clínica individual; não são calculados por percentuais do gráfico.</p>
 </div>;
}
