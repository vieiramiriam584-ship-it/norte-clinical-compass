import { PatientCourse } from "./PatientCourse";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { LoadingBlock, Section } from "@/components/kit";
import { useQueryClient } from "@tanstack/react-query";
import { useAccountPatient, selectAccountPatient } from "@/lib/db/account-patient";
import { useApp } from "@/lib/db/use-app";
import { diagnosisRows, PatientDiagnosesPanel } from "./PatientDiagnosesPanel";
import { TreatmentInventoryPanel } from "./TreatmentInventoryPanel";
import { patientSettings } from "@/lib/db/patient-scope";
import { deleteArchivedPatient, createPatient, updatePatient, patientQueryKey } from "@/lib/db/patients";
import { invalidateWorkspace } from "@/lib/db/workspace";

export function AccountProfile() {
 const {ws,ready,patient:scopedPatient}=useApp();
 const [tab,setTab]=useState("Evolução");
 const q=useAccountPatient(), qc=useQueryClient();
 const [code,setCode]=useState(""), [label,setLabel]=useState(""), [busy,setBusy]=useState(false);
 const [include,setInclude]=useState(false), [confirm,setConfirm]=useState(false);
 const run=async(fn:()=>Promise<unknown>)=>{setBusy(true);try{await fn();await Promise.all([invalidateWorkspace(qc),qc.invalidateQueries({queryKey:patientQueryKey})]);toast.success("Perfil atualizado.");}catch(e){toast.error((e as Error).message);}finally{setBusy(false);}};
 if(q.isLoading)return <LoadingBlock/>;
 if(q.error)return <Section title="Perfil indisponível"><p role="alert">{String(q.error)}</p><Button onClick={()=>void q.refetch()}>Tentar novamente</Button></Section>;
 const p=q.patient, active=q.workspace?.patients.filter(p=>!p.archived)??[];
 return <div className="space-y-4"><header className="chart-heading"><div><p className="text-xs uppercase tracking-widest">Prontuário do paciente</p><h1 className="mt-1 text-3xl font-semibold">{p?.display_label||p?.code||"Seleção de paciente"}</h1></div>{p&&<span className="text-sm">Código {p.code}{p.age!=null?" · "+p.age+" anos":""}</span>}</header>

  {p ? <div className="space-y-3" key={p.id}>
   <nav aria-label="Abas do prontuário" className="chart-tabs">{["Evolução","História e diagnósticos","Tratamento","Cadastro"].map(t=><button key={t} aria-current={t===tab?"page":undefined} onClick={()=>setTab(t)}>{t}</button>)}</nav>
   {tab==="Evolução"&&(ready&&scopedPatient?.id===p.id?<PatientCourse ws={ws}/>:<LoadingBlock/>)}
   {tab==="Cadastro"&&<Section title="Identificação"><form className="grid gap-2 sm:grid-cols-3" onSubmit={e=>{
     e.preventDefault(); const fields=new FormData(e.currentTarget);
     const age=String(fields.get("age")??"");
     void run(()=>updatePatient(p.id,{code:String(fields.get("code")).trim(),display_label:String(fields.get("name")).trim(),age:age===""?null:Number(age)}));
   }}>
     <label>Código<Input name="code" required maxLength={80} defaultValue={p.code}/></label>
     <label>Nome de exibição<Input name="name" defaultValue={p.display_label}/></label>
     <label>Idade (anos)<Input name="age" type="number" min="0" max="125" defaultValue={p.age??""}/></label>
     <Button type="submit" disabled={busy}>Salvar identificação</Button>
   </form></Section>}
   {tab==="História e diagnósticos"&&<><Section title="História clínica"><div className="grid gap-4 md:grid-cols-2">{(["psychiatric","neurodevelopmental","cognitive_baseline","substance_use_history","current_treatment","risk_history","safety_plan","care_notes"] as const).map((k,i)=><label className="block text-sm" key={k}>{["História psiquiátrica","Neurodesenvolvimento","Linha de base cognitiva","História de substâncias","Tratamento atual","História de risco","Plano de segurança","Notas clínicas"][i]}<Textarea defaultValue={p[k]} onBlur={e=>{if(e.target.value!==p[k])void run(()=>updatePatient(p.id,{[k]:e.target.value}));}}/></label>)}
   </div></Section><PatientDiagnosesPanel patientId={p.id} existing={p.confirmed_diagnoses}/></>}
   {tab==="Tratamento" && q.account && <TreatmentInventoryPanel patientId={p.id} ws={ws} diagnoses={diagnosisRows(p.confirmed_diagnoses).map(d=>[d.code,d.name].filter(Boolean).join(" · "))}/>}
   {tab==="Cadastro"&&<Section title="Gestão do perfil"><label className="flex gap-2 text-sm"><input type="checkbox" disabled={busy}
     checked={patientSettings(q.account?.profile?.settings).account_history_patient_id===p.id}
     onChange={e=>{const checked=e.target.checked; void run(()=>selectAccountPatient(p.id,checked));}}/>
     Incluir os registros sem vínculo da conta que reconheço como pertencentes a este perfil.</label>
   <p className="text-sm text-muted-foreground">Excluir desativa o perfil. Exposições, notas, tratamentos e vínculos permanecem guardados; análises ficam indisponíveis até definir um perfil. Nenhum histórico é apagado.</p>
   <label className="flex gap-2 text-sm"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/>Confirmo a desativação do perfil, preservando o histórico.</label>
   <Button variant="destructive" disabled={busy||!confirm} onClick={()=>void run(async()=>{await updatePatient(p.id,{archived:true});await selectAccountPatient(null);setConfirm(false);})}>Desativar perfil e preservar histórico</Button></Section>}
  </div> : <div className="space-y-3">
   <label className="flex gap-2 text-sm"><input type="checkbox" checked={include} onChange={e=>setInclude(e.target.checked)}/>Confirmo que os registros sem vínculo da conta pertencem a este perfil. Vínculos de outros legados continuam excluídos.</label>
   {active.length ? active.map(p=><Button key={p.id} disabled={busy} variant="outline" onClick={()=>void run(()=>selectAccountPatient(p.id,include))}>Usar {p.code} · {p.display_label}</Button>) : <>
    <label className="block text-sm">Código<Input value={code} onChange={e=>setCode(e.target.value)}/></label>
    <label className="block text-sm">Nome de exibição<Input value={label} onChange={e=>setLabel(e.target.value)}/></label>
    <Button disabled={busy||!code.trim()} onClick={()=>void run(async()=>{const p=await createPatient({code,display_label:label});await selectAccountPatient(p.id,include || (!q.workspace?.patients.length && !!q.account && ![q.account.doses,q.account.checkins,q.account.journal,q.account.symptoms,q.account.vitals,q.account.assessments,q.account.tolerance].some(rows=>rows.length) && !q.account.profile));})}>Criar perfil</Button>
   </>}
   {q.workspace?.patients.filter(p=>p.archived).map(p=><Button key={p.id} disabled={busy||active.length>0} variant="outline" onClick={()=>void run(async()=>{await updatePatient(p.id,{archived:false});await selectAccountPatient(p.id,include);})}>Restaurar perfil {p.code}</Button>)}
  </div>}
  {(!p||tab==='Cadastro')&&q.workspace?.patients.filter(row=>row.archived).map(row=><Button key={row.id} variant="destructive" disabled={busy} onClick={()=>{
    if(window.confirm(`Excluir definitivamente o cadastro ${row.code}, suas notas clínicas e os vínculos com doses e check-ins? Os registros originais ficam na conta sem vínculo. Esta ação não pode ser desfeita.`)) void run(()=>deleteArchivedPatient(row.id));
  }}>Excluir definitivamente {row.code}</Button>)}
 </div>;
}
