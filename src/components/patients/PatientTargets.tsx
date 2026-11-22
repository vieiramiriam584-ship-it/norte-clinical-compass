import {useState} from "react";
import {toast} from "sonner";
import {Button} from "@/components/ui/button";
import {useMutate,updateRow,type Workspace} from "@/lib/db/workspace";
import {object,patientTargets,type Target} from "@/lib/engine/treatment-checkin";
import {TargetPicker} from "./TargetPicker";
export function PatientTargets({ws,id}:{ws:Workspace;id:string}){
 const mutate=useMutate(),[edit,setEdit]=useState<{targets:Target[];updated:string}|null>(null),[busy,setBusy]=useState(false);
 const current=patientTargets(ws,id);
 return <div className="my-3 rounded border p-3"><strong>Sintomas-alvo do paciente</strong><p className="text-xs">{current.map(t=>t.label).join(" · ")||"Nenhum alvo geral registrado."}</p>
 {edit?<><TargetPicker value={edit.targets} change={targets=>setEdit({...edit,targets})}/>
 <Button disabled={busy} onClick={async()=>{if(!ws.profile)return;setBusy(true);try{
 const settings=object(ws.profile.settings);await mutate(()=>updateRow("clinical_profiles",ws.profile!.id,{settings:JSON.parse(JSON.stringify({...settings,patientTreatmentTargets:{...object(settings.patientTreatmentTargets),[id]:edit.targets}}))},edit.updated));
 setEdit(null);toast.success("Sintomas-alvo salvos.");}catch(e){toast.error((e as Error).message);}finally{setBusy(false);}}}>Salvar alvos</Button>
 <Button variant="ghost" onClick={()=>setEdit(null)}>Cancelar</Button></>:<Button disabled={!ws.profile} size="sm" variant="outline" onClick={()=>setEdit({targets:current,updated:ws.profile!.updated_at})}>Editar alvos do paciente</Button>}</div>;
}
