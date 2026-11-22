import {useState} from "react";
import {toast} from "sonner";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {requireAccountPatient} from "@/lib/db/account-patient";
import {currentUser,insertRow,useMutate,type Workspace} from "@/lib/db/workspace";
import {useMedicationInventory} from "@/lib/db/medication-inventory";
import {patientTargets,object} from "@/lib/engine/treatment-checkin";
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
 const selected=domains[section]??[];
 const fields=section==="Anamnese"||section==="Exame Psicopatológico"?[domain||selected[0]]:selected;
 const history=Object.values(draft).join(" ");
 const prompts:string[]=[];
 if(section==="Anamnese"&&/desaten|impulsiv/i.test(history))prompts.push("Início e contextos de manifestação","Prejuízo funcional e relação com sono ou humor");
 if(section==="Anamnese"&&/opioide|opióide|metadona|heroína|fentanil/i.test(history))prompts.push("Padrão de consumo, craving e abstinência","Tratamentos anteriores e eventos de risco");
 const timeline=[
 ...records.map(r=>({at:r.at,label:r.title,detail:r.body,id:r.id})),
 ...ws.checkins.map(c=>({at:c.at,label:"Check-in "+c.kind,detail:c.notes,id:c.id})),
 ...ws.doses.filter(d=>!d.demo&&!d.archived).map(d=>({at:d.at,label:"Administração · "+d.substance_name,detail:[d.amount,d.unit,d.route].filter(v=>v!=null).join(" "),id:d.id})),
 ...ws.journal.filter(j=>!j.archived).map(j=>({at:j.at,label:j.title,detail:j.body,id:j.id}))].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
 const [limit,setLimit]=useState(15);
 const lastConsult=records.filter(r=>object(r.legacy_payload).section==="Consultas e Documentos").map(r=>Date.parse(r.at)).sort((a,b)=>b-a)[0];
 const interval=timeline.filter(e=>(!lastConsult||Date.parse(e.at)>lastConsult)&&Date.parse(e.at)<=(when?Date.parse(fromLocalInput(when)):0));
 const recent=(rows:typeof timeline)=><>{rows.slice(0,limit).map(e=><details key={e.id} className="border-b py-2"><summary>{fmtDateTime(e.at)} · {e.label}</summary><p className="whitespace-pre-wrap">{e.detail}</p></details>)}{!rows.length&&<p>Nenhum registro no período.</p>}{rows.length>limit&&<Button variant="outline" onClick={()=>setLimit(limit+25)}>Ver mais registros</Button>}</>;
 async function save(){
  if(busy)return;setBusy(true);
  try{
   if((await requireAccountPatient()).id!==id)throw new Error("O paciente ativo mudou.");
   const values=Object.fromEntries(Object.entries(draft).filter(([,v])=>v.trim()));
   if(!Object.keys(values).length)throw new Error("Preencha ao menos um achado.");
   const user=await currentUser();
   await mutate(()=>insertRow("journal_entries",{user_id:user.id,source_system:"patient_chart_v1",at:fromLocalInput(when),title:section+" · "+(values["Nome do exame"]||values["Objetivo clínico"]||values["Instrumento e versão aplicada"]||Object.keys(values)[0]),body:Object.entries(values).map(([k,v])=>k+": "+v).join("\n"),legacy_payload:{version:1,patient_id:id,section,origin,values,target,condition}}));
   setDraft({});toast.success("Registro acrescentado ao histórico.");
  }catch(e){toast.error((e as Error).message);}finally{setBusy(false);}
 }
 if(section==="Visão Geral")return <section className="space-y-3 rounded border p-4"><h2>Resumo do prontuário</h2><p>Condições registradas · {conditions.join(", ")||"Nenhuma registrada"}</p><p>Tratamentos ativos · {(inventory.data?.medications??[]).filter(m=>m.status==="ativo").map(m=>m.medication_name).join(", ")||(inventory.isLoading?"Carregando":"Nenhum registrado")}</p><p>Sintomas-alvo · {patientTargets(ws,id).map(t=>t.label).join(", ")||"Nenhum cadastrado"}</p><h3>Registros recentes</h3>{recent(timeline)}</section>;
 if(section==="Evolução Longitudinal")return <section className="rounded border p-4"><h2>Linha do tempo do prontuário</h2>{recent(timeline)}</section>;
 return <section className="space-y-3 rounded border p-4"><h2>{section}</h2>
 {section==="Escalas Clínicas"&&<p>Transcrição do resultado de uma aplicação externa. Registre a versão e a referência utilizadas.</p>}
 {section==="Consultas e Documentos"&&<details open><summary>Registros desde a última consulta documentada</summary>{recent(interval)}</details>}
 <form className="space-y-2" onSubmit={e=>{e.preventDefault();void save();}}>
 <label className="block">Data e hora<Input type="datetime-local" required value={when} onChange={e=>setWhen(e.target.value)}/></label>
 <label className="block">Origem <select value={origin} onChange={e=>setOrigin(e.target.value)}>{["Autorrelato","Observação profissional declarada","Informação documental","Relato de terceiro"].map(v=><option key={v}>{v}</option>)}</select></label>
 {fields!==selected&&<label className="block">Domínio <select value={domain||selected[0]} onChange={e=>setDomain(e.target.value)}>{selected.map(v=><option key={v}>{v}</option>)}</select></label>}
 {[...fields,...prompts].map(k=><label key={k} className="block">{k}{k==="Data de acompanhamento"?<Input type="date" value={draft[k]??""} onChange={e=>setDraft({...draft,[k]:e.target.value})}/>:<Textarea rows={2} value={draft[k]??""} onChange={e=>setDraft({...draft,[k]:e.target.value})}/>}</label>)}
 <label className="block">Condição associada <select value={condition} onChange={e=>setCondition(e.target.value)}><option value="">Sem vínculo</option>{conditions.map(c=><option key={c}>{c}</option>)}</select></label>
 <label className="block">Sintoma-alvo associado <select value={target} onChange={e=>setTarget(e.target.value)}><option value="">Sem vínculo</option>{patientTargets(ws,id).map(t=><option key={t.key} value={t.key}>{t.label}</option>)}</select></label>
 <Button disabled={busy}>Acrescentar registro</Button></form><h3>Histórico</h3>{recent(timeline.filter(e=>entries.some(r=>r.id===e.id)))}</section>;
}
