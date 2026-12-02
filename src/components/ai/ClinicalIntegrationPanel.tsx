import {useState,useMemo} from "react";
import {Link} from "@tanstack/react-router";
import {toast} from "sonner";
import {Section} from "@/components/kit";
import {Button} from "@/components/ui/button";
import {useApp} from "@/lib/db/use-app";
import {useAccountPatient,requireAccountPatient} from "@/lib/db/account-patient";
import {usePatientMutate,assignDose} from "@/lib/db/patients";
import {evidenceInventory,CLINICAL_EVIDENCE_VERSION} from "@/lib/engine/clinical-evidence";
import {auditPharmacology} from "@/lib/engine/pharmacology-integrity";
import {clinicalIntegration} from "@/lib/engine/clinical-integration";

export function ClinicalIntegrationPanel(){
 const {ws,accountWs,data,patient,ready,error,refetch,libraryStatus}=useApp();
 const q=useAccountPatient();
 const mutate=usePatientMutate();
 const result=useMemo(()=>clinicalIntegration(ws,data),[ws,data]);
 const evidence=useMemo(()=>evidenceInventory(ws,data),[ws,data]);
 const audit=useMemo(()=>auditPharmacology(ws),[ws]);
 const [auditFilter,setAuditFilter]=useState("todos");
 const [selected,setSelected]=useState<string[]>([]);
 const [busy,setBusy]=useState(false);
 const linked=new Set(q.workspace?.exposures.map(x=>x.dose_entry_id)??[]);
 const scoped=new Set(ws.doses.map(d=>d.id));
 const unlinked=q.workspace?accountWs.doses.filter(d=>!d.archived&&!d.demo&&!linked.has(d.id)&&!scoped.has(d.id)).sort((a,b)=>b.at.localeCompare(a.at)):[];
 const missing=result.presentationStatus.filter(f=>!f.linked);
 const needs=result.administrations.filter(d=>!d.proxyReady||!d.phaseReady||d.hidden||!!d.durationReview).sort((a,b)=>b.at.localeCompare(a.at));
 async function assign(){
  if(!patient||busy)return;
  const ids=selected.filter(id=>unlinked.some(d=>d.id===id));
  if(!ids.length||!window.confirm("Confirmar que as "+ids.length+" exposições selecionadas pertencem exclusivamente ao prontuário "+patient.code+"?"))return;
  setBusy(true);let count=0;
  try{
   const p=await requireAccountPatient();if(p.id!==patient.id)throw Error("O paciente selecionado mudou.");
   for(const id of ids){await assignDose(p.id,id);count++;setSelected(old=>old.filter(x=>x!==id));}
   toast.success(count+" vínculo(s) confirmado(s).");
  }catch(e){toast.error(count+" vínculo(s) salvo(s). "+(e as Error).message);}
  finally{try{await mutate(async()=>{});await refetch();}catch{toast.error("Recarregue o diagnóstico para conferir os vínculos.");}setBusy(false);}
 }
 if(error||q.error)return <Section title="Integração farmacológica indisponível"><p className="text-sm text-destructive">{String(error??q.error)}</p><Button onClick={()=>void refetch()}>Tentar novamente</Button></Section>;
 if(!ready||q.isLoading)return <p className="text-sm text-muted-foreground">Conferindo integração dos registros...</p>;
 return <Section title="Integração farmacológica e clínica" description="Diagnóstico local dos dados realmente consumidos pelas curvas e pela análise. Não depende de créditos de IA." actions={<Button variant="outline" size="sm" disabled={busy} onClick={async()=>{setBusy(true);try{await refetch();toast.success("Dados atualizados.");}catch(e){toast.error(String(e));}finally{setBusy(false);}}}>Atualizar</Button>}>
 <p className="mb-2 text-xs text-muted-foreground">Versão do núcleo: {CLINICAL_EVIDENCE_VERSION} · Biblioteca global: {libraryStatus}</p>{libraryStatus!=="disponível"&&<p role="status" className="mb-2 rounded border p-2 text-xs">O catálogo pessoal permanece disponível. A cobertura de referências globais pode estar incompleta enquanto a biblioteca não estiver disponível.</p>}
 <div className="grid gap-2 sm:grid-cols-4 text-sm">{[[result.activeCards,"Substâncias ativas"],[result.presentationStatus.length-missing.length,"Apresentações vinculadas"],[result.administrations.length,"Exposições no prontuário"],[result.visual,"Registros com prévia disponível"]].map(([value,label])=><div key={label} className="rounded border p-3"><strong className="text-xl">{value}</strong><p className="text-xs text-muted-foreground">{label}</p></div>)}</div>
 <details className="mt-3 rounded border p-3"><summary className="cursor-pointer text-sm font-semibold">Auditoria de integridade dos cadastros ({audit.length})</summary><p className="my-2 text-xs text-muted-foreground">Confere os registros persistidos: identificadores, relações entre entidades, intervalos, duplicidades e fontes. Não modifica dados.</p><label className="text-xs">Tipo de inconsistência <select className="rounded border bg-background p-1" value={auditFilter} onChange={e=>setAuditFilter(e.target.value)}>{[["todos","Todas"],["vinculo","Vínculos"],["parametro","Parâmetros"],["evidencia","Evidências"]].map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>{audit.filter(a=>auditFilter==="todos"||a.kind===auditFilter).map((a,i)=><div key={a.recordId+":"+a.code+":"+i} className="border-b py-2 text-sm"><Link to="/substancias/$id" params={{id:a.substanceId}} className="font-medium underline">{a.label}</Link><p className="text-xs">{a.detail}</p></div>)}{!audit.length&&<p className="text-xs">Nenhuma inconsistência detectada por estas verificações. Não equivale a validação científica.</p>}</details>
 <details className="mt-3 rounded border p-3"><summary className="cursor-pointer text-sm font-semibold">Cobertura e proveniência científica por apresentação</summary><p className="my-2 text-xs text-muted-foreground">Inventário de dados e fontes declaradas, não avaliação automática da qualidade metodológica. A falta de um parâmetro não implica que ele seja aplicável a toda via.</p>{evidence.map(e=><div key={e.id} className="border-b py-3 text-sm"><Link to="/substancias/$id" params={{id:e.substanceId}} className="font-medium underline">{e.name} · {e.label}</Link><p className="text-xs">{e.route} · {e.profileCount===1?"Perfil único vinculado":e.profileCount+" perfis vinculados"} · {e.adme} parâmetros ADME com fonte · {e.pdEffects} perfis de efeito</p><p className="mt-1 text-xs">PK: {e.pkSource} · PD: {e.pdSource}</p>{e.sourcePk&&<p className="break-words text-xs text-muted-foreground">Fonte PK: {e.sourcePk}</p>}{e.sourcePd&&<p className="break-words text-xs text-muted-foreground">Fonte PD: {e.sourcePd}</p>}{!!e.missing.length&&<p className="text-xs text-muted-foreground">Sem referência específica de apresentação: {e.missing.map(k=>({bioavailability:"biodisponibilidade",protein_binding:"ligação proteica",vd:"Vd",clearance:"clearance"}[k]??k)).join(", ")}</p>}{e.limitations&&<p className="text-xs text-muted-foreground">{e.limitations}</p>}</div>)}<p className="mt-2 text-xs text-muted-foreground">Motor: {CLINICAL_EVIDENCE_VERSION}</p></details>
 <details className="mt-3 rounded border p-3" open={missing.length?true:undefined}><summary className="cursor-pointer text-sm font-semibold">Apresentações que precisam de revisão ({missing.length})</summary>
 {missing.map(f=><div key={f.id} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm"><div>{f.name} · {f.label}<p className="text-xs text-muted-foreground">{f.reason} · {f.route}</p></div><Link className="text-primary underline" to="/substancias/$id" params={{id:f.substanceId}}>Configurar</Link></div>)}
 {!missing.length&&<p className="text-xs text-muted-foreground">Nenhuma ausência de vínculo detectada.</p>}</details>
 <details className="mt-2 rounded border p-3"><summary className="cursor-pointer text-sm font-semibold">Exposições com pendências de PK, fases ou duração ({needs.length})</summary>
 {needs.slice(0,20).map(d=><div key={d.id} className="border-b py-2 text-sm">{d.name} · {new Date(d.at).toLocaleString("pt-BR")}<p className="text-xs text-muted-foreground">{[...d.missing,d.durationReview,d.hidden?"Marcada como oculta no registro.":""].filter(Boolean).join(" ")}</p></div>)}<p className="mt-2 text-xs text-muted-foreground">Uma prévia disponível não valida concentração individual, eficácia ou segurança.</p></details>
 {!!unlinked.length&&<details className="mt-2 rounded border p-3"><summary className="cursor-pointer text-sm font-semibold">Histórico da conta sem paciente ({unlinked.length})</summary><p className="my-2 text-xs text-muted-foreground">Estes registros não aparecem no prontuário atual. Revise a identidade antes de vincular; não inclua registros de outra pessoa.</p>
 <div className="max-h-80 overflow-auto">{unlinked.map(d=><label key={d.id} className="flex items-center gap-2 border-b py-2 text-sm"><input type="checkbox" checked={selected.includes(d.id)} disabled={busy} onChange={e=>setSelected(old=>e.target.checked?[...old,d.id]:old.filter(id=>id!==d.id))}/><span>{d.substance_name} · {new Date(d.at).toLocaleString("pt-BR")}<span className="block text-xs text-muted-foreground">{d.amount} {d.unit} · {d.route} · {d.formulation}</span></span></label>)}</div>
 <Button className="mt-2" disabled={!selected.length||busy||!patient} onClick={()=>void assign()}>Vincular selecionados ({selected.length})</Button></details>}
 <div className="mt-3 flex gap-3 text-xs"><Link className="underline" to="/curvas">Curvas</Link><Link className="underline" to="/interacoes">Interações</Link><Link className="underline" to="/pacientes">Prontuário</Link></div>
 </Section>;
}
