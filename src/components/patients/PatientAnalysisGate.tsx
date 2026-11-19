import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { LoadingBlock, PageHeader } from "@/components/kit";
import { useAccountPatient } from "@/lib/db/account-patient";

/** Fail-closed guard for legacy modules written for a single profile per account.
 * Patient-specific views use explicit associations; do not mix unrelated records.
 */
export function PatientAnalysisGate({children,area}:{children:ReactNode;area:string}){
 const q=useAccountPatient();
 if(q.isLoading)return <LoadingBlock/>;
 if(q.error)return <div role="alert"><p className="text-destructive">Não foi possível carregar o perfil: {String(q.error)}</p><Button onClick={()=>void q.refetch()}>Tentar novamente</Button></div>;
 if(q.patient)return <>{children}</>;
 return <div>
  <PageHeader eyebrow={area} title="Perfil da conta não definido"
   description="Crie seu perfil ou escolha um cadastro legado em Configurações. Nenhum histórico será misturado ou apagado."/>
  <Button asChild><Link to="/configuracoes">Definir perfil em Configurações</Link></Button>
 </div>;
}
