import {useMemo,useState} from "react";
import {LineChart,Activity,Utensils,History} from "lucide-react";
import {Section} from "@/components/kit";
import {Link} from "@tanstack/react-router";
import {useMedicationInventory} from "@/lib/db/medication-inventory";
import type {Workspace} from "@/lib/db/workspace";
import {personalResponse} from "@/lib/engine/personal-response";
import {clinicalDateTime} from "@/lib/engine/clinical-workbench";
const score=(n:number)=>n.toLocaleString("pt-BR",{maximumFractionDigits:1});
const clock=(at:string)=>new Date(at).toLocaleTimeString("pt-BR",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit"});
export function PersonalResponsePanel({ws,patientId,referenceTime,doseIds}:{ws:Workspace;patientId:string;referenceTime:number;doseIds?:string[]}){
 const inventory=useMedicationInventory(patientId);
 const eligible=useMemo(()=>ws.doses.filter(d=>!d.archived&&!d.demo&&!d.hidden_in_timeline&&Number.isFinite(Date.parse(d.at))&&Date.parse(d.at)<=referenceTime&&(!doseIds||doseIds.includes(d.id))).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)),[ws.doses,referenceTime,doseIds]);
 const [selected,setSelected]=useState("");
 const [domain,setDomain]=useState("");
 const active=eligible.find(d=>d.id===selected)??eligible[0];
 const response=useMemo(()=>active?personalResponse(ws,active.id,referenceTime,inventory.data?.medications??[],patientId):null,[ws,active,referenceTime,inventory.data,patientId]);
 if(!response)return null;
 const {dose,history,uniqueReviews,regimenReview,foodSource,coexposures}=response;
 const focus=response.domains.find(d=>d.key===domain)??response.domains[0];
 const points=response.observation.filter(p=>p.anchor===focus?.key);
 const comparison=response.comparisons.find(c=>c.domain===focus?.key);
 const start=Date.parse(dose.at),end=Math.max(start+60000,...points.map(p=>Date.parse(p.at)));
 const xpos=(at:string)=>44+(Date.parse(at)-start)/(end-start)*286;
 return <Section className="mt-4" title="Resposta individual e contexto" description="Camada clínica adaptativa baseada nas observações reais. Não substitui a curva PK/PD de referência e não prevê picos ou concentração individual.">
  <div className="space-y-4">
   <label className="block text-xs font-medium">Administração a revisar<select className="mt-1 block w-full rounded-lg border bg-background p-2 text-sm" value={dose.id} onChange={e=>{setSelected(e.target.value);setDomain("");}}>{eligible.map(d=><option key={d.id} value={d.id}>{d.substance_name} · {clinicalDateTime(d.at)} · {d.is_unknown_dose?"Quantidade desconhecida":d.amount+" "+d.unit} · {d.route}</option>)}</select></label>
   <div className="grid gap-3 md:grid-cols-2">
    <article className="rounded-xl border bg-card p-3 text-sm"><h3 className="font-semibold"><History className="mr-1 inline size-4"/>Histórico de exposição e tolerância</h3><p className="mt-2">{history.days7}/7 dias e {history.days28}/28 dias com administrações antecedentes registradas; {history.count7} registros na semana anterior.</p><p className="mt-1 text-xs text-muted-foreground">{history.gap==null?"Sem administração anterior registrada.":"Intervalo documental desde a última administração: "+score(history.gap)+" h."} Ausência de registro não confirma abstinência.</p>
    {!!dose.tolerance_context&&<p className="mt-2 text-xs">Contexto na tomada: {dose.tolerance_context}</p>}
    {uniqueReviews.slice(0,5).map(t=><div key={t.id} className="mt-2 border-t pt-2 text-xs"><strong>{t.effect||"Efeito não especificado"} · {t.status}</strong><p>{t.type} · {clinicalDateTime(t.recorded_at)}</p>{t.notes&&<p>{t.notes}</p>}</div>)}
    {regimenReview&&<p className="mt-2 text-xs">Revisão registrada no tratamento: {regimenReview.level} · {clinicalDateTime(regimenReview.at)}.</p>}
    {!uniqueReviews.length&&!regimenReview&&!dose.tolerance_context&&<p className="mt-2 text-xs text-muted-foreground">Sem tolerância específica documentada antes desta tomada.</p>}
    <p className="mt-2 text-xs text-muted-foreground">Não convertemos frequência de uso em coeficiente de tolerância. A gravidade das interações não é reduzida por estes registros.</p></article>
    <article className="rounded-xl border bg-card p-3 text-sm"><h3 className="font-semibold"><Utensils className="mr-1 inline size-4"/>Alimentação e apresentação</h3><p className="mt-2">{dose.formulation||"Apresentação não informada"} · {dose.route||"Via não informada"}</p><p className="mt-1 text-xs">{[dose.meal_context?.state,dose.meal_context?.type,dose.meal_context?.minutes_before?dose.meal_context.minutes_before+" min antes":"",dose.stomach_fullness?"Estômago: "+dose.stomach_fullness:""].filter(Boolean).join(" · ")||"Alimentação não documentada."}</p>
    {foodSource?<details className="mt-3 text-xs"><summary className="cursor-pointer font-medium">Referência alimentar da apresentação</summary><p className="mt-1">{foodSource.text}</p><p className="mt-1 break-words">Fonte cadastrada: {foodSource.source}</p>{!foodSource.versionMatched&&<p className="text-muted-foreground">Ficha atual: correspondência da versão histórica não confirmada.</p>}</details>:<p className="mt-3 text-xs text-muted-foreground">Sem referência específica vinculada para efeito alimentar.</p>}
    <p className="mt-2 text-xs text-muted-foreground">O contexto alimentar não altera Tmax, Cmax, Ka ou biodisponibilidade sem um modelo validado para a apresentação e as condições observadas.</p></article>
   </div>
   <article className="rounded-xl border p-3">
    <h3 className="text-sm font-semibold"><LineChart className="mr-1 inline size-4"/>Trajetória clínica observada</h3>
    <p className="mt-1 text-xs text-muted-foreground">Usa check-ins livres com vínculo explícito à tomada e pergunta preservada. A sequência termina na administração seguinte da mesma substância ou no limite da observação.</p>
    {focus?<><label className="mt-3 block text-xs">Domínio clínico<select className="mt-1 block w-full rounded border bg-background p-2 text-sm" value={focus.key} onChange={e=>setDomain(e.target.value)}>{response.domains.map(d=><option key={d.key} value={d.key}>{d.label}</option>)}</select></label>
     <svg className="mt-3 w-full max-w-2xl" viewBox="0 0 344 180" role="img" aria-label={"Observações registradas: "+focus.label}>
      {[0,25,50,75,100].map(n=><g key={n}><line x1="44" x2="330" y1={150-1.25*n} y2={150-1.25*n} stroke="currentColor" opacity=".12"/><text x="36" y={153-1.25*n} textAnchor="end" fill="currentColor" fontSize="10">{n}</text></g>)}
      <line x1="44" y1="24" x2="44" y2="150" stroke="currentColor" opacity=".45"/>
      {points.map(p=><circle key={p.id} cx={xpos(p.at)} cy={150-1.25*p.value} r="4.3" fill="var(--primary)"><title>{clinicalDateTime(p.at)} · {p.value}/100</title></circle>)}
      <text x="44" y="168" fontSize="10" fill="currentColor">{clock(dose.at)}</text><text x="330" y="168" textAnchor="end" fontSize="10" fill="currentColor">{clock(new Date(end).toISOString())}</text>
     </svg>
     <p className="text-xs text-muted-foreground">Pontos reais, sem interpolação de lacunas ou projeção de efeito. {points.length} observação(ões) nesta série; 100 é o limite da escala, não o pico farmacológico.</p>
     <details className="mt-2 text-xs"><summary className="cursor-pointer">Registros utilizados</summary>{points.map(p=><p key={p.id} className="mt-1">{clinicalDateTime(p.at)} · {score(p.value)}/100 · {p.context}</p>)}</details>
     {comparison&&<div className="mt-3 rounded-lg bg-muted/30 p-3 text-sm"><strong>Comparação longitudinal em contextos semelhantes</strong><p className="mt-1 text-xs">Medianas por administração, 14 dias anteriores versus 14 dias mais recentes, antes da tomada selecionada.</p>
      {comparison.olderN>=2&&comparison.recentN>=2?<p className="mt-2">{score(comparison.older!)} → {score(comparison.recent!)} /100 · n={comparison.olderN}/{comparison.recentN}</p>:<p className="mt-2 text-xs">Amostra insuficiente para comparação (n={comparison.olderN}/{comparison.recentN}).</p>}
      <p className="mt-1 text-xs text-muted-foreground">Exige mesma versão da apresentação, dose, via, contexto alimentar e pergunta. Mudanças de sintomas, sono, coexposições e frequência de registros podem explicar diferenças. Não diagnostica tolerância.</p></div>}
    </>:<p className="mt-3 text-sm text-muted-foreground">Ainda não existem observações clínicas comparáveis vinculadas à tomada. O modelo populacional permanece disponível; nenhuma resposta individual foi inventada.</p>}
    <details className="mt-3 text-xs"><summary className="cursor-pointer"><Activity className="mr-1 inline size-3.5"/>Coexposições registradas no contexto ({coexposures.length})</summary>{coexposures.slice(-12).map(d=><p key={d.id} className="mt-1">{clinicalDateTime(d.at)} · {d.substance_name} · {d.route}</p>)}<p className="mt-1 text-muted-foreground">A janela documental não confirma coatividade nem eliminação.</p></details>
    <Link to="/resposta-ao-tratamento" search={{tomada:dose.id}} className="mt-3 inline-block text-xs underline">Revisar check-ins e medidas desta tomada</Link>
   </article>
  </div>
 </Section>;
}
