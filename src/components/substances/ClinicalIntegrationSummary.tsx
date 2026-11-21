import { Link } from "@tanstack/react-router";
import type {Workspace} from "@/lib/db/workspace";
import {doseRowToLog,substanceRowToLegacy} from "@/lib/db/adapter";
import {doseProfilesOf} from "@/lib/pharma/dose-profiles";
import {matchCurveProfile,matchVisualCurveProfile,quantitativeProfileReason} from "@/lib/pharma/curve-engine";
import {configuredEffectWindow} from "@/lib/engine/effect-window";
import {visualPkProxyForDose} from "@/lib/engine/visual-pk-proxy";

/** Single read-only status view across Doses, Formulations, PK and PD.
 * It never edits user values or auto-links ambiguous historical administrations.
 */
export function ClinicalIntegrationSummary({ws,substanceId}:{ws:Workspace;substanceId:string}){
 const sub=ws.substances.find(s=>s.id===substanceId);
 if(!sub)return null;
 const legacy=substanceRowToLegacy(sub,ws);
 const profiles=legacy.curveProfiles??[];
 const forms=ws.formulations.filter(f=>f.substance_id===substanceId);
 const doseProfiles=doseProfilesOf(sub.advanced);
 const effects=ws.pdProfiles.filter(p=>p.substance_id===substanceId);
 const doses=ws.doses.filter(d=>!d.archived&&d.substance_id===substanceId)
   .sort((a,b)=>b.at.localeCompare(a.at));
 const linked=doses.map(d=>{
  const log=doseRowToLog(d),profile=matchVisualCurveProfile(legacy,log);
  const proxy=visualPkProxyForDose(legacy,log);
  const strict=matchCurveProfile(legacy,log);
  const clinical=strict?quantitativeProfileReason(strict):"Sem vínculo clínico estrito: confirmar a formulação no registro";
  const phases=profile?configuredEffectWindow(profile):null;
  return {dose:d,profile,proxy,clinical,phases};
 });
 return <section aria-label="Integração entre os módulos farmacológicos" className="mb-4 rounded-xl border bg-card p-3 sm:p-4">
   <div className="flex flex-wrap items-center justify-between gap-2">
     <h3 className="font-semibold">Integração dos módulos farmacológicos</h3>
     <Link to="/curvas" className="text-xs text-primary underline">Consultar curvas</Link>
   </div>
   <p className="mt-1 text-xs text-muted-foreground">A mesma substância conecta as doses, apresentações, parâmetros PK e fases PD. O vínculo exige identificação não ambígua: dados não são copiados ou modificados automaticamente.</p>
   <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
     <p className="rounded border p-2"><strong>{doseProfiles.length}</strong> perfis de dose</p>
     <p className="rounded border p-2"><strong>{forms.length}</strong> formulações</p>
     <p className="rounded border p-2"><strong>{profiles.length}</strong> perfis PK/fases</p>
     <p className="rounded border p-2"><strong>{effects.length}</strong> efeitos PD por perfil</p>
   </div>
   <p className="mt-2 text-xs text-muted-foreground">Doses registradas: {doses.length}; com perfil associado: {linked.filter(x=>x.profile).length}; com proxy PK visual: {linked.filter(x=>x.proxy).length}; com curva diária de efeitos: {linked.filter(x=>x.phases).length}. O perfil quantitativo exige vínculo inequívoco e validação científica separada.</p>
   <details className="mt-2 text-xs">
     <summary className="cursor-pointer font-medium">Diagnóstico por administração e formulação</summary>
     {doses.length===0&&<p className="mt-2 text-muted-foreground">Nenhuma dose desta substância foi registrada. O gráfico da sessão não mostra substâncias apenas por estarem cadastradas; é necessário um evento de administração.</p>}
     {linked.slice(0,8).map(x=><div key={x.dose.id} className="mt-2 border-t pt-2">
       <strong>{new Date(x.dose.at).toLocaleString("pt-BR")} · {x.dose.amount} {x.dose.unit} · {x.dose.route}</strong>
       <p>Formulação: {x.dose.formulation||"não informada"}{x.dose.formulation_id?" · ID vinculado":""}</p>
       <p>Perfil visual: {x.profile?.label||"não associado (verifique via, apresentação, liberação ou duplicidade)"}</p>
       <p>Forma relativa PK: {x.proxy?"proxy visual disponível":"indisponível ou requer revisão"} · Curva diária de efeitos: {x.phases?"disponível":"faltam onset, come-up, pico ou offset"}</p>
       <p>PK quantitativa: {x.profile?(x.clinical||"elegível pelos parâmetros da ficha"):"sem perfil"}</p>
     </div>)}
     {doses.length>8&&<p className="mt-1">Exibidas as oito administrações mais recentes.</p>}
     <p className="mt-2 text-muted-foreground">Doses fora da janela temporal visível podem estar ocultas na página de curvas. Os dados preenchidos na ficha não são alterados por este diagnóstico.</p>
   </details>
 </section>;
}
