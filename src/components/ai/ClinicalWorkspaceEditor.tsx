import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Bot, Check, Loader2, Search, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { severityRank } from "@/lib/domain";
import { Section } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { deleteRow, insertRow, insertRows, updateRow, useMutate } from "@/lib/db/workspace";
import { draftClinicalCommand } from "@/lib/ai/clinical-command.functions";
import { hasReviewedSource, interactionTargets, targetCatalog, validatedEdits, type ClinicalPlan } from "@/lib/ai/workspace-commands";

const INTERACTION_FIELDS=new Set(["mechanism","possible_harms","possible_benefits","cardiovascular_effects","respiratory_effects","neurological_effects","time_relation","clinical_relevance","limitations"]);
const EXAMPLE="Metadona com clonidina pode intensificar sedação e hipotensão. Adicione essa interação à base geral, explique os mecanismos e os limites das evidências.";
type EditorPair={a:string;b:string;labelA:string;labelB:string};
export function ClinicalWorkspaceEditor({pair}:{pair?:EditorPair}={}) {
 const {ws}=useApp();
 const mutate=useMutate();
 const ask=useServerFn(draftClinicalCommand);
 const [text,setText]=useState(pair?"Revisar a regra geral de "+pair.labelA+" + "+pair.labelB+". ":"");
 const [plan,setPlan]=useState<ClinicalPlan|null>(null);
 const [busy,setBusy]=useState(false);
 const [saved,setSaved]=useState("");
 const targets=useMemo(()=>pair?[]:targetCatalog(ws),[ws,pair]);
 const refs=useMemo(()=>new Map(targets.map(t=>[t.table+":"+t.id,t])),[targets]);
 const change=(index:number,value:string)=>setPlan(p=>p?{...p,changes:p.changes.map((c,i)=>i===index?{...c,value}:c)}:p);
 const analyze=async()=>{
  if(busy||!text.trim())return;
  setBusy(true);setSaved("");setPlan(null);
  try{
   const response=await ask({data:{text,
    substances:ws.substances.filter(s=>!s.archived&&(!pair||s.id===pair.a||s.id===pair.b)).slice(0,400).map(s=>({id:s.id,name:s.name,generic:s.generic})),
    targets:targets.slice(0,500),
   }});
   if(!response.ok||!response.plan)throw Error(response.error||"Não foi possível criar a prévia.");
   const p=response.plan;
   if(pair&&(p.kind!=="interaction"||p.substanceIds.length!==2||![pair.a,pair.b].every(id=>p.substanceIds.includes(id))))throw Error("A proposta precisa corresponder às duas substâncias deste par. Revise o texto.");
   if(p.kind==="interaction")interactionTargets(p,ws);
   if(p.kind==="edit")validatedEdits(p,ws);
   setPlan(p);
  }catch(e){toast.error((e as Error).message)}
  finally{setBusy(false)}
 };
 const save=async()=>{
  if(!plan||plan.kind==="unsupported"||busy)return;
  setBusy(true);
  try{
   if(plan.kind==="edit"){
    const edit=validatedEdits(plan,ws);
    const allRecords=[...ws.substances,...ws.formulations,...ws.pkParams,...ws.pdTargets,...ws.curves,...ws.pdProfiles,...ws.effects,...ws.rules,...ws.sources,...ws.journal,...(ws.profile?[ws.profile]:[])];
    const revision=allRecords.find(row=>row.id===edit.id)?.updated_at;
    await mutate(()=>updateRow(edit.table,edit.id,edit.patch as never,revision));
    // A releitura compartilhada invalida todos os módulos que utilizam este registro.
    setSaved("Registro atualizado: "+edit.label);
   }else{
    const {a,b,existing}=interactionTargets(plan,ws);
    const fields=Object.fromEntries(plan.changes.filter(c=>INTERACTION_FIELDS.has(c.field)).map(c=>[c.field,c.value.trim()]));
    if(!String(fields.mechanism??"").trim())throw Error("Uma regra geral exige um mecanismo descrito antes da confirmação.");
    const reviewed=hasReviewedSource(plan);
    const source=plan.references.map(r=>r.title+" — "+r.url).join("; ");
    const references=plan.references.map(r=>({title:r.title,url:r.url,notes:r.excerpt,kind:r.grade}));
    const common={
      title:a.name+" + "+b.name,
      type:"Farmacodinâmica",domain:"PD",
      ...fields,
      source,
      references:references as never,
      evidence:reviewed?"parcial":"nao_verificado",
      evidence_quality:reviewed?"moderada":"não identificada",
      severity:reviewed?"atencao":"evidencia_insuficiente",
      review_status:reviewed?"revisado":"rascunho",
      reviewed_at:reviewed?new Date().toISOString().slice(0,10):null,
      change_reason:"Síntese farmacológica revisada e vinculada às fontes disponíveis",
    };
    if(existing&&!reviewed)throw Error("Para atualizar uma regra existente, forneça uma referência regulatória específica, sem substituir fontes clínicas por hipótese sem validação.");
    await mutate(async()=>{
      if(existing){
        const prevRefs=Array.isArray(existing.references)?existing.references:[];
        const merged=[...prevRefs,...references].filter((r,i,all)=>all.findIndex(x=>JSON.stringify(x)===JSON.stringify(r))===i);
        await updateRow("interaction_rules",existing.id,{
          ...fields,source:[existing.source,source].filter(Boolean).join("; "),
          references:merged as never,
          severity:severityRank(existing.severity)>=severityRank("atencao")?existing.severity:"atencao",
          review_status:"revisado",reviewed_at:new Date().toISOString().slice(0,10),
          change_reason:"Síntese científica revisada, preservando a proveniência e gravidade anteriores",
        },existing.updated_at);
      }else{
        const row=await insertRow("interaction_rules",{...common,source_system:"norte_ai"});
        try{
          await insertRows("interaction_participants",[
            {rule_id:row.id,kind:"substance",substance_id:a.id,value:a.name,position:0},
            {rule_id:row.id,kind:"substance",substance_id:b.id,value:b.name,position:1},
          ]);
        }catch(error){
          try{await deleteRow("interaction_rules",row.id)}catch{/* preservar erro original e sinalizar possível registro incompleto */}
          throw error;
        }
      }
    });
    setSaved((existing?"Regra geral atualizada":"Regra geral cadastrada")+": "+a.name+" + "+b.name+
      (reviewed?". Disponível no motor de interações.":". Pendente de validação bibliográfica; não ativa no motor clínico."));
   }
   setPlan(null);toast.success("Alteração gravada e cache clínico atualizado.");
  }catch(e){toast.error((e as Error).message)}finally{setBusy(false)}
 };
 const selected=plan?.kind==="edit"?refs.get(plan.targetTable+":"+plan.targetId):null;
 const existingPair=plan?.kind==="interaction"?(()=>{try{return interactionTargets(plan,ws).existing}catch{return null}})():null;
 return <Section className="mt-4" title="Assistente de edição clínica" description="Peça alterações em linguagem natural: a IA interpreta, apresenta uma proposta estruturada e só grava após sua confirmação. Interações aprovadas entram na base geral, não apenas em um registro do paciente.">
   <div className="space-y-3">
     <Textarea rows={4} value={text} maxLength={5000} onChange={e=>{setText(e.target.value);setPlan(null);setSaved("")}}
       placeholder={'Ex.: '+EXAMPLE+'\nOu: Na ficha da metadona, corrija o campo mecanismo de ação para ...'} aria-label="Pedido de alteração no sistema"/>
     <div className="flex flex-wrap gap-2">
       <Button onClick={()=>void analyze()} disabled={busy||!text.trim()}>{busy?<Loader2 className="animate-spin"/>:<Bot/>}Interpretar e preparar alteração</Button>
       {!pair&&<Button variant="outline" onClick={()=>{setText(EXAMPLE);setPlan(null)}}>Exemplo: metadona + clonidina</Button>}
     </div>
     {saved&&<div role="status" className="rounded border border-border p-3 text-sm"><Check className="mr-2 inline size-4"/>{saved}</div>}
     {plan&&<div className="space-y-3 rounded border border-border p-3">
       <div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{plan.kind==="interaction"?"Conhecimento geral":plan.kind==="edit"?"Edição de registro":"Pedido fora do escopo implementado"}</Badge><span className="text-xs text-muted-foreground">Prévia — nenhuma alteração foi gravada</span></div>
       <p className="text-sm">{plan.explanation}</p>
       {plan.kind==="interaction"&&<p className="text-sm"><strong>Participantes:</strong> {plan.substanceIds.map(id=>ws.substances.find(s=>s.id===id)?.name??"Não identificado").join(" + ")}{existingPair?" · atualização de regra existente":" · nova regra geral"}</p>}
       {selected&&<p className="text-sm"><strong>Registro:</strong> {selected.label} · {selected.table}</p>}
       {plan.changes.map((c,i)=><label key={i} className="block space-y-1 text-sm">
         <span className="font-medium">{c.field}</span>
         {c.value.length>120?<Textarea rows={3} value={c.value} onChange={e=>change(i,e.target.value)}/>:<Input value={c.value} onChange={e=>change(i,e.target.value)}/>}
       </label>)}
       {plan.references.length>0?<div className="space-y-1 text-sm"><p className="font-medium"><Search className="mr-1 inline size-4"/>Fontes identificadas (conferir antes de aprovar)</p>{plan.references.map((r,i)=><p key={i}><a className="underline" target="_blank" rel="noreferrer" href={r.url}>{r.title}</a> <Badge variant="outline">{r.grade==="documento_regulatorio"?"Regulatório":"Resumo bibliográfico"}</Badge><span className="block text-xs text-muted-foreground">{r.excerpt}</span></p>)}</div>
         : plan.kind==="interaction"&&<p className="text-sm text-sev-moderate">Nenhuma referência documental validada para esta proposta. A regra será apenas rascunho.</p>}
       {plan.uncertainty&&<p className="text-sm text-muted-foreground"><strong>Limites:</strong> {plan.uncertainty}</p>}
       {plan.kind!=="unsupported"&&<Button disabled={busy} onClick={()=>void save()}><ShieldCheck/>Confirmar e aplicar no sistema</Button>}
       <Button variant="ghost" onClick={()=>setPlan(null)}>Descartar prévia</Button>
     </div>}
     <p className="text-xs text-muted-foreground">Sem gravação automática. O assistente só edita campos autorizados de registros existentes e cria/atualiza regras de interação de pares; alterações de esquema do banco, exclusões e prescrições não são executadas por texto livre. Parâmetros sem comprovação não podem se tornar referências clínicas verificadas.</p>
   </div>
 </Section>;
}
