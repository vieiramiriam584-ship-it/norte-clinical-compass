import {useState} from "react";
import {toast} from "sonner";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {useMutate,updateRow,insertRow,currentUser,type Workspace} from "@/lib/db/workspace";
import {useAccountPatient,requireAccountPatient} from "@/lib/db/account-patient";
import {object,patientTargets,type Target} from "@/lib/engine/treatment-checkin";
import {TargetPicker} from "./TargetPicker";
import {diagnosisRows} from "./PatientDiagnosesPanel";

const fields={description:"Descrição",baseline:"Intensidade inicial (0–100)",date:"Data da linha de base",method:"Método de avaliação",frequency:"Frequência e duração",impact:"Repercussão funcional",priority:"Prioridade terapêutica"};
export function PatientTargets({ws,id}:{ws:Workspace;id:string}){
 const account=useAccountPatient(), mutate=useMutate();
 const [edit,setEdit]=useState<{targets:Target[];version?:string;profileId?:string;settings:Record<string,unknown>}|null>(null);
 const [busy,setBusy]=useState(false);
 const current=patientTargets(ws,id);
 const diagnoses=diagnosisRows(account.patient?.confirmed_diagnoses);
 const conditions=diagnoses.map(d=>[d.code,d.name].filter(Boolean).join(" · "));
 async function save(){
   if(!edit||busy)return;
   setBusy(true);
   try{
     if((await requireAccountPatient()).id!==id)throw new Error("O paciente ativo mudou. Reabra o prontuário.");
     const linked=edit.targets.map(t=>({...t,conditionIds:[...new Set([...(t.conditionIds??[]).filter(id=>!diagnoses.some(d=>d.id===id)),...diagnoses.filter(d=>t.conditions?.includes([d.code,d.name].filter(Boolean).join(" · "))).flatMap(d=>d.id?[d.id]:[])])]}));
     const settings=JSON.parse(JSON.stringify({...edit.settings,patientTreatmentTargets:{...object(edit.settings.patientTreatmentTargets),[id]:linked}}));
     await mutate(async()=>edit.profileId?updateRow("clinical_profiles",edit.profileId,{settings},edit.version):insertRow("clinical_profiles",{user_id:(await currentUser()).id,settings}));
     setEdit(null);toast.success("Sintomas-alvo salvos.");
   }catch(e){toast.error((e as Error).message);}finally{setBusy(false);}
 }
 return <section className="my-3 space-y-3 rounded border p-3"><h3>Sintomas-alvo do paciente</h3><p>{current.map(t=>t.label).join(" · ")||"Nenhum sintoma-alvo cadastrado."}</p>
 {edit?<form onSubmit={e=>{e.preventDefault();void save();}}><TargetPicker value={edit.targets} change={targets=>setEdit({...edit,targets})}/>
 {edit.targets.map(t=><details key={t.key} className="my-2 rounded border p-2"><summary>{t.label} · linha de base e condições</summary>
 {Object.entries(fields).map(([key,label])=><label key={key} className="block text-sm">{label}<Input type={key==="date"?"date":key==="baseline"?"number":"text"} min={0} max={100} value={t.clinical?.[key]??""} onChange={e=>setEdit({...edit,targets:edit.targets.map(x=>x.key===t.key?{...x,clinical:{...x.clinical,[key]:e.target.value}}:x)})}/></label>)}
 {[...new Set([...conditions,...(t.conditions??[])])].map(c=><label key={c} className="mr-2"><input type="checkbox" checked={t.conditions?.includes(c)??false} onChange={e=>setEdit({...edit,targets:edit.targets.map(x=>x.key===t.key?{...x,conditions:e.target.checked?[...(x.conditions??[]),c]:(x.conditions??[]).filter(k=>k!==c)}:x)})}/> {c}</label>)}</details>)}
 <Button disabled={busy}>Salvar alvos</Button><Button type="button" variant="ghost" onClick={()=>setEdit(null)}>Cancelar</Button></form>:
 <Button disabled={account.isLoading||!!account.error||account.patient?.id!==id} onClick={()=>{const p=account.account?.profile;setEdit({targets:current.map(t=>({...t,conditions:[...new Set([...(t.conditions??[]),...diagnoses.filter(d=>d.id&&t.conditionIds?.includes(d.id)).map(d=>[d.code,d.name].filter(Boolean).join(" · "))])]})),profileId:p?.id,version:p?.updated_at,settings:object(p?.settings)});}}>Editar sintomas-alvo</Button>}
 </section>;
}
