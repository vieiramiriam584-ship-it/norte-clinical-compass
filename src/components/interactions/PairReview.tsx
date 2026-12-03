import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { prepareInteractionReview } from "@/lib/ai/interpret.functions";
import { Button } from "@/components/ui/button";
import { insertRow, useMutate, type AssessmentRow } from "@/lib/db/workspace";

import { fmtDateTime } from "@/lib/format";

export function splitExplanation(text: string) {
  const match = /\s*[,.;]?\s+\b(porque|pois|uma vez que|já que)\b\s*/i.exec(text);
  return match ? { conclusion:text.slice(0,match.index).trim(), reason:text.slice(match.index+match[0].length).trim() }
    : { conclusion:text.trim(), reason:"" };
}

export function pairReviewHistory(assessments:AssessmentRow[],patientId:string,findingKey:string,exposures:string[]) {
  const doseIds=[...new Set(exposures)].sort();
  return assessments.filter(a=>{
    const s=a.snapshot;
    return s && typeof s==="object" && !Array.isArray(s) && s.patient_id===patientId &&
      s.review_pair===findingKey && [...a.dose_entry_ids].sort().join(",")===doseIds.join(",");
  }).sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id));
}

export function ConfirmedInterpretation({assessments,patientId,findingKey,exposures}:{assessments:AssessmentRow[];patientId:string;findingKey:string;exposures:string[]}) {
  const last=pairReviewHistory(assessments,patientId,findingKey,exposures)[0];
  if(!last)return null;
  const details=last.findings;
  if(details && typeof details==="object" && !Array.isArray(details) && details.restored===true)return null;
  return <div className="my-2 rounded-md border-l-2 border-primary bg-muted p-2"><strong>Interpretação clínica confirmada</strong><p>{last.note}</p>
    <small>Para estas administrações · {fmtDateTime(last.reference_time??last.created_at)}</small></div>;
}

type ReviewProps={
  findingKey:string; title:string; exposures:string[]; original:unknown; context?:string; patientId:string; assessments:AssessmentRow[]; time:number; version:string;
};
export function PairReview(props:ReviewProps) {
  const scope=JSON.stringify([props.patientId,props.findingKey,[...new Set(props.exposures)].sort()]);
  return <ReviewForm key={scope} {...props}/>;
}
function ReviewForm({findingKey,title,exposures,original,context,patientId,assessments,time,version}:ReviewProps) {
  const mutate = useMutate();
  const prepare = useServerFn(prepareInteractionReview);
  const [editing,setEditing] = useState(false);
  const [review,setReview]=useState<{time:number;context?:string;original:unknown;version:string}|null>(null);
  const [source,setSource]=useState("");
  const [input,setInput] = useState("");
  const [draft,setDraft] = useState<ReturnType<typeof splitExplanation>|null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const doseIds = [...new Set(exposures)].sort();
  const history = pairReviewHistory(assessments, patientId, findingKey, doseIds);
  const last=history[0];
  async function interpret() {
    setBusy(true);setError("");
    try {
      const response=await prepare({data:{text:input,context:[title,review?.context].filter(Boolean).join(" · ").slice(0,1600)}});
      if(!response.ok)throw new Error();
      setDraft(response.draft);
    }catch{
      setDraft(splitExplanation(input));
      setError("IA indisponível. A revisão está aberta com seu texto para edição manual.");
    }finally{setBusy(false);}
  }
  async function save(restore=false) {
    if(busy || (!restore && !draft?.conclusion.trim())) return;
    setBusy(true);setError("");
    try {
      await mutate(()=>insertRow("interaction_assessments",{
        title:"Revisão clínica · "+title,
        dose_entry_ids:doseIds, reference_time:new Date(restore?time:review!.time).toISOString(), engine_version:restore?version:review!.version,
        status:"em_revisao", note:restore?"Restaurada a interpretação automática":draft!.conclusion.trim(),
        findings:{ justification:restore?"":draft!.reason, explanation:restore?"":input, source:restore?"":source.trim(), restored:restore },
        snapshot:{patient_id:patientId,review_pair:findingKey,original:JSON.parse(JSON.stringify(restore?original:review!.original))},
      }));
      setEditing(false);setReview(null);setInput("");setSource("");setDraft(null);
    } catch(e){setError(e instanceof Error?e.message:"Falha ao salvar a revisão.");}
    finally{setBusy(false);}
  }
  return <div className="mt-3 rounded border p-3 text-sm">
    {last&&<div><strong>Última revisão clínica</strong><p>{last.note}</p><small>{fmtDateTime(last.reference_time??last.created_at)} · horário analisado</small></div>}
    <Button size="sm" variant="outline" aria-expanded={editing} disabled={busy} onClick={()=>{if(!editing)setReview({time,context,original,version});else{setDraft(null);setInput("");setSource("");}setEditing(!editing);}}>Verificar / editar interpretação</Button>
    <p className="mt-1 text-xs text-muted-foreground">Para transformar um achado em regra farmacológica permanente, use o <a href="/inteligencia" className="underline">Assistente de edição clínica</a>. Esta revisão altera apenas a avaliação das administrações selecionadas.</p>
    {editing&&<div className="mt-2 grid gap-2">
      {review&&<p className="text-xs text-muted-foreground">Revisão do horário {fmtDateTime(new Date(review.time).toISOString())}</p>}
      <label>Fonte ou observação que sustenta a correção (opcional)<input className="block w-full rounded border bg-background p-2" maxLength={1200} value={source} disabled={busy} onChange={e=>setSource(e.target.value)}/></label>
      <label>O que você corrigiria e por quê?<textarea className="block w-full rounded border bg-background p-2" rows={3} disabled={busy} maxLength={4000} value={input}
        onChange={e=>{setInput(e.target.value);setDraft(null);}}/></label>
      <Button size="sm" variant="secondary" disabled={!input.trim()||busy} onClick={()=>setDraft(splitExplanation(input))}>Organizar localmente</Button>
      <Button size="sm" variant="outline" disabled={!input.trim()||busy} onClick={interpret}>Interpretar com IA</Button>
      <small>A IA recebe o texto digitado, o nome do par e a síntese automática. Omita identificadores do paciente.</small>
      {draft&&<><label>Interpretação clínica<textarea className="block w-full rounded border bg-background p-2" value={draft.conclusion} onChange={e=>setDraft({...draft,conclusion:e.target.value})}/></label>
        <label>Justificativa<textarea className="block w-full rounded border bg-background p-2" value={draft.reason} onChange={e=>setDraft({...draft,reason:e.target.value})}/></label>
        <Button disabled={busy||!draft.conclusion.trim()} onClick={()=>save()}>Confirmar revisão destas administrações</Button></>}
    </div>}
    {history.length>0&&<details className="mt-2"><summary>Histórico de revisões ({history.length})</summary>{history.map(a=>{
      const f=a.findings; const detail=f&&typeof f==="object"&&!Array.isArray(f)?f:null;
      const reason=detail?.justification, reference=detail?.source;
      return <p key={a.id} className="mt-1 text-xs">{fmtDateTime(a.created_at)} · {a.note}{typeof reason==="string"&&reason&&" · "+reason}{typeof reference==="string"&&reference&&<span className="block break-words">Fonte informada · {reference}</span>}</p>;
    })}<Button size="sm" variant="ghost" disabled={busy} onClick={()=>save(true)}>Restaurar interpretação automática</Button></details>}
    {error&&<p role="alert">{error}</p>}
  </div>;
}
