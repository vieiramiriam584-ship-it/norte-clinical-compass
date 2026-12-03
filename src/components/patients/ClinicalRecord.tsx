import {scoreGad7,gadForm} from "@/lib/engine/gad-seven";
import {useServerFn} from "@tanstack/react-start";
import {useQuery} from "@tanstack/react-query";
import {organizeConsult} from "@/lib/ai/consult-outline.functions";
import {fetchAudit} from "@/lib/db/workspace";
import {useState} from "react";
import {toast} from "sonner";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {requireAccountPatient} from "@/lib/db/account-patient";
import {currentUser,insertRow,useMutate,type Workspace} from "@/lib/db/workspace";
import {useMedicationInventory} from "@/lib/db/medication-inventory";
import {patientTargets,object} from "@/lib/engine/treatment-checkin";
import {observedCheckinText} from "@/lib/engine/checkin-narrative";
import {fmtDateTime,toLocalInput,fromLocalInput} from "@/lib/format";

const domains:Record<string,string[]>={
 "Anamnese":["Queixa principal","História da doença atual","Antecedentes psiquiátricos","Tratamentos anteriores","Neurodesenvolvimento","História familiar","Antecedentes clínicos e cirúrgicos","Alergias e reações adversas","Sono e ritmos","Alimentação e hábitos","Uso de substâncias","História psicossocial","Trauma e eventos significativos","Funcionamento","Internações e urgências","Risco clínico e psicossocial"],
 "Exame Psicopatológico":["Aparência e comportamento","Consciência e orientação","Atenção e memória","Psicomotricidade","Humor e afeto","Pensamento","Sensopercepção","Linguagem","Cognição","Juízo crítico","Insight","Impulsividade","Risco"],
 "Plano Terapêutico":["Objetivo clínico","Intervenção farmacológica","Intervenção psicoterapêutica","Medidas não farmacológicas","Monitorização","Critério de resposta","Critério de reavaliação","Responsável","Data de acompanhamento"],
 "Exames e Monitorização":["Nome do exame","Valor ou achado","Unidade","Intervalo de referência","Origem do resultado"],
 "Consultas e Documentos":["Subjetivo","Objetivo","Avaliação","Plano","Pendências"],
 "Escalas Clínicas":["Instrumento e versão aplicada","Período de referência","Resultado documentado","Unidade e faixa","Referência do instrumento","Interpretação do avaliador"],
};
export function ClinicalRecord({section,ws,id,conditions}:{section:string;ws:Workspace;id:string;conditions:string[]}){
 const records=ws.chartEntries??[], inventory=useMedicationInventory(id);
 const [draft,setDraft]=useState<Record<string,string>>({}),[domain,setDomain]=useState(""),[origin,setOrigin]=useState("Autorrelato");
 const [target,setTarget]=useState(""),[condition,setCondition]=useState(""),[when,setWhen]=useState(()=>toLocalInput(new Date().toISOString()));
 const [busy,setBusy]=useState(false);const mutate=useMutate();
 const entries=records.filter(r=>object(r.legacy_payload).section===section);
 const [gad,setGad]=useState(false),[answers,setAnswers]=useState<string[]>(Array(7).fill(""));
 const scored=gad?scoreGad7(answers):null;
 const selected=domains[section]??[];
 const fields=gad?[]:section==="Anamnese"||section==="Exame Psicopatológico"?[domain||selected[0]]:selected;
 const history=Object.values(draft).join(" ");
 const prompts:string[]=[];
 if(section==="Anamnese"&&/desaten|impulsiv/i.test(history))prompts.push("Início e contextos de manifestação","Prejuízo funcional e relação com sono ou humor");
 if(section==="Anamnese"&&/opioide|opióide|metadona|heroína|fentanil/i.test(history))prompts.push("Padrão de consumo, craving e abstinência","Tratamentos anteriores e eventos de risco");
 const organize=useServerFn(organizeConsult);
 const [outline,setOutline]=useState<{section:string;ids:string[]}[]>([]),[organizing,setOrganizing]=useState(false),[used,setUsed]=useState<string[]>([]);
 const medIds=(inventory.data?.medications??[]).map(m=>m.id).sort();
 const audit=useQuery({queryKey:["chart-treatment-events",id,medIds],enabled:medIds.length>0&&["Visão Geral","Evolução Longitudinal","Consultas e Documentos"].includes(section),queryFn:async()=>{
  const records=(await Promise.all(medIds.map(m=>fetchAudit(300,m)))).flat();
  return records.filter(r=>r.table_name==="patient_medications"&&(object(r.new_data).patient_id===id||object(r.old_data).patient_id===id)).flatMap(r=>{
   const before=object(r.old_data),after=object(r.new_data);
   const changes=["prescribed_dose","formulation","frequency","route","status","start_date","end_date"].filter(k=>before[k]!==after[k]).map(k=>k+" · "+String(before[k]??"—")+" → "+String(after[k]??"—"));
   return changes.length?[{at:r.changed_at,label:"Alteração de tratamento · "+String(after.medication_name??before.medication_name??""),detail:changes.join("\n"),id:r.id}]:[];
  });
 }});
 const timeline=[...(audit.data??[]),
 ...records.map(r=>{
  const meta=object(r.legacy_payload),goal=patientTargets(ws,id).find(t=>t.key===meta.target);
  const sourceIds=Array.isArray(meta.source_ids)?meta.source_ids.filter(x=>typeof x==="string"):[];
  const context=[meta.origin&&"Origem · "+meta.origin,meta.condition&&"Condição · "+meta.condition,meta.target&&"Alvo · "+(goal?.label??meta.target),sourceIds.length?"Fontes do rascunho · "+sourceIds.join(", "):""].filter(Boolean);
  return {at:r.at,label:r.title,detail:[...context,r.body].join("\n"),id:r.id};
 }),
 ...ws.checkins.map(c=>({at:c.at,label:"Check-in "+c.kind,detail:[observedCheckinText(c),...Object.entries(object(c.scores)).filter(([,v])=>typeof v==="number").map(([k,v])=>k+" "+v+"/100")].filter(Boolean).join(" · "),id:c.id})),
 ...ws.doses.filter(d=>!d.demo&&!d.archived).map(d=>({at:d.at,label:"Administração · "+d.substance_name,detail:[d.amount,d.unit,d.route].filter(v=>v!=null).join(" "),id:d.id})),
 ...ws.journal.filter(j=>!j.archived).map(j=>({at:j.at,label:j.title,detail:j.body,id:j.id}))].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
 const [limit,setLimit]=useState(15);
 const reference=when?Date.parse(fromLocalInput(when)):0;
 const lastConsult=records.filter(r=>object(r.legacy_payload).section==="Consultas e Documentos").map(r=>Date.parse(r.at)).filter(t=>t<reference).sort((a,b)=>b-a)[0];
 const [start,setStart]=useState(""),[end,setEnd]=useState("");
 const filteredTimeline=timeline.filter(e=>(!start||Date.parse(e.at)>=new Date(start+"T00:00:00").getTime())&&(!end||Date.parse(e.at)<=new Date(end+"T23:59:59.999").getTime()));
 const interval=timeline.filter(e=>(!lastConsult||Date.parse(e.at)>lastConsult)&&Date.parse(e.at)<=reference);
 const facts=interval.slice(0,60).map(e=>({id:e.id,text:(fmtDateTime(e.at)+" · "+e.label+" · "+e.detail).slice(0,850)}));
 const followups=records.filter(r=>object(r.legacy_payload).section==="Plano Terapêutico").flatMap(r=>{
  const fields=object(object(r.legacy_payload).values),date=fields["Data de acompanhamento"];return typeof date==="string"&&date?[{id:r.id,date,title:r.title}]:[];
 }).sort((a,b)=>a.date.localeCompare(b.date));
 const recent=(rows:typeof timeline)=><>{rows.slice(0,limit).map(e=><details key={e.id} className="border-b py-2"><summary>{fmtDateTime(e.at)} · {e.label}</summary><p className="whitespace-pre-wrap">{e.detail}</p></details>)}{!rows.length&&<p>Nenhum registro no período.</p>}{rows.length>limit&&<Button variant="outline" onClick={()=>setLimit(limit+25)}>Ver mais registros</Button>}</>;
 async function save(){
  if(busy)return;setBusy(true);
  try{
   if((await requireAccountPatient()).id!==id)throw new Error("O paciente ativo mudou.");
   const values=Object.fromEntries(Object.entries(draft).filter(([,v])=>v.trim()));
   if(gad){
    if(!scored)throw new Error("Preencha os sete itens do formulário original.");
    Object.assign(values,{"Instrumento e versão aplicada":"GAD-7 · português do Brasil","Referência do instrumento":gadForm,"Período de referência":"Últimas duas semanas","Resultado documentado":scored.total+"/21 · intensidade "+scored.band},Object.fromEntries(answers.map((v,i)=>["Item "+(i+1),v])));
   }
   if(!Object.keys(values).length)throw new Error("Preencha ao menos um achado.");
   const user=await currentUser();
   await mutate(()=>insertRow("journal_entries",{user_id:user.id,source_system:"patient_chart_v1",at:fromLocalInput(when),title:section+" · "+(values["Nome do exame"]||values["Objetivo clínico"]||values["Instrumento e versão aplicada"]||Object.keys(values)[0]),body:Object.entries(values).map(([k,v])=>k+": "+v).join("\n"),legacy_payload:{version:1,patient_id:id,section,origin,values,target,condition,source_ids:used}}));
   setDraft({});setOutline([]);setUsed([]);setAnswers(Array(7).fill(""));toast.success("Registro acrescentado ao histórico.");
  }catch(e){toast.error((e as Error).message);}finally{setBusy(false);}
 }
 if(section==="Visão Geral")return <section className="space-y-3 rounded border p-4"><h2>Resumo do prontuário</h2><p>Condições registradas · {conditions.join(", ")||"Nenhuma registrada"}</p><p>Tratamentos ativos · {(inventory.data?.medications??[]).filter(m=>m.status==="ativo").map(m=>m.medication_name).join(", ")||(inventory.isLoading?"Carregando":"Nenhum registrado")}</p><p>Sintomas-alvo · {patientTargets(ws,id).map(t=>t.label).join(", ")||"Nenhum cadastrado"}</p>{followups.length>0&&<details><summary>Acompanhamentos previstos · {followups.length}</summary>{followups.map(p=><p key={p.id}>{p.date} · {p.title}</p>)}</details>}<h3>Registros recentes</h3>{recent(timeline)}</section>;
 if(section==="Evolução Longitudinal")return <section className="rounded border p-4"><h2>Linha do tempo do prontuário</h2><label>De <Input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>Até <Input type="date" min={start} value={end} onChange={e=>setEnd(e.target.value)}/></label>{recent(filteredTimeline)}</section>;
 return <section className="space-y-3 rounded border p-4"><h2>{section}</h2>
 {section==="Escalas Clínicas"&&<label>Instrumento <select value={gad?"gad":"externo"} onChange={e=>{setDraft({});setGad(e.target.value==="gad");}}><option value="externo">Registro externo</option><option value="gad">GAD-7 · português do Brasil</option></select></label>}
 {gad&&<fieldset className="space-y-2"><legend>GAD-7 · últimas duas semanas</legend><a className="underline" href={gadForm} target="_blank" rel="noreferrer">Abrir formulário original em português</a><p>Transcreva as respostas na ordem do formulário aplicado.</p>{answers.map((v,i)=><label className="block" key={i}>Item {i+1} <select value={v} onChange={e=>setAnswers(answers.map((x,j)=>i===j?e.target.value:x))}><option value="">Sem resposta</option>{["Nenhuma vez","Vários dias","Mais da metade dos dias","Quase todos os dias"].map((v,n)=><option key={n} value={n}>{n} · {v}</option>)}</select></label>)}{scored&&<p>Total {scored.total}/21 · intensidade de sintomas {scored.band}.</p>}</fieldset>}
 {section==="Escalas Clínicas"&&!gad&&<p>Transcrição do resultado de uma aplicação externa. Registre a versão e a referência utilizadas.</p>}
 {section==="Consultas e Documentos"&&<details open><summary>Registros desde a última consulta documentada</summary>{recent(interval)}<Button type="button" variant="outline" disabled={organizing||!facts.length} onClick={async()=>{setOrganizing(true);try{const r=await organize({data:{facts}});setOutline(r.items);if(!r.items.length)toast.info("Sem sugestão disponível. Revise os registros acima.");}catch{toast.error("Não foi possível organizar o rascunho.");}finally{setOrganizing(false);}}}>Organizar rascunho SOAP com IA</Button>
 {outline.map((group,i)=><div key={i}><b>{group.section}</b>{group.ids.map(k=><p key={k}>{facts.find(f=>f.id===k)?.text}</p>)}</div>)}
 {outline.length>0&&<Button type="button" onClick={()=>{const next={...draft};const ids=new Set(used);for(const group of outline){const cited=facts.filter(f=>group.ids.includes(f.id));if(cited.length){next[group.section]=[next[group.section],...cited.map(f=>f.text)].filter(Boolean).join("\n");cited.forEach(f=>ids.add(f.id));}}setDraft(next);setUsed([...ids]);setOutline([]);}}>Usar trechos revisados no rascunho</Button>}</details>}
 <form className="space-y-2" onSubmit={e=>{e.preventDefault();void save();}}>
 <label className="block">Data e hora<Input type="datetime-local" required value={when} onChange={e=>setWhen(e.target.value)}/></label>
 <label className="block">Origem <select value={origin} onChange={e=>setOrigin(e.target.value)}>{["Autorrelato","Observação profissional declarada","Informação documental","Relato de terceiro"].map(v=><option key={v}>{v}</option>)}</select></label>
 {!gad&&fields!==selected&&<label className="block">Domínio <select value={domain||selected[0]} onChange={e=>setDomain(e.target.value)}>{selected.map(v=><option key={v}>{v}</option>)}</select></label>}
 {[...fields,...prompts].map(k=><label key={k} className="block">{k}{k==="Data de acompanhamento"?<Input type="date" value={draft[k]??""} onChange={e=>setDraft({...draft,[k]:e.target.value})}/>:<Textarea rows={2} value={draft[k]??""} onChange={e=>setDraft({...draft,[k]:e.target.value})}/>}</label>)}
 <label className="block">Condição associada <select value={condition} onChange={e=>setCondition(e.target.value)}><option value="">Sem vínculo</option>{conditions.map(c=><option key={c}>{c}</option>)}</select></label>
 <label className="block">Sintoma-alvo associado <select value={target} onChange={e=>setTarget(e.target.value)}><option value="">Sem vínculo</option>{patientTargets(ws,id).map(t=><option key={t.key} value={t.key}>{t.label}</option>)}</select></label>
 <Button disabled={busy}>Acrescentar registro</Button></form><h3>Histórico</h3>{recent(timeline.filter(e=>entries.some(r=>r.id===e.id)))}</section>;
}
