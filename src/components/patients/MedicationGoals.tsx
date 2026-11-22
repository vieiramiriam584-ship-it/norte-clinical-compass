import {useState} from "react";
import {toast} from "sonner";
import {Button} from "@/components/ui/button";
import {updateRow,type Workspace} from "@/lib/db/workspace";
import {type PatientMedication,useMedicationInventoryMutate} from "@/lib/db/medication-inventory";
import {patientTargets,validTargets} from "@/lib/engine/treatment-checkin";
import {TargetPicker} from "./TargetPicker";
export function MedicationGoals({m,ws,diagnoses}:{m:PatientMedication;ws:Workspace;diagnoses:string[]}){
 const save=useMedicationInventoryMutate(m.patient_id);
 const [draft,setDraft]=useState<null|{targets:ReturnType<typeof validTargets>;diagnoses:string[];version:string}>(null);
 const [busy,setBusy]=useState(false);
 return <div className="my-2 text-sm">{draft?<><TargetPicker value={draft.targets} choices={patientTargets(ws,m.patient_id)} change={targets=>setDraft({...draft,targets})}/>
 {[...new Set([...diagnoses,...draft.diagnoses])].map(d=><label className="mr-3" key={d}><input type="checkbox" checked={draft.diagnoses.includes(d)} onChange={e=>setDraft({...draft,diagnoses:e.target.checked?[...draft.diagnoses,d]:draft.diagnoses.filter(v=>v!==d)})}/> {d}</label>)}
 <div><Button size="sm" disabled={busy} onClick={async()=>{setBusy(true);try{await save(()=>updateRow("patient_medications",m.id,{regimen:JSON.parse(JSON.stringify({...m.regimen,targets:draft.targets,diagnoses:draft.diagnoses}))},draft.version));setDraft(null);toast.success("Objetivos atualizados.");}catch(e){toast.error((e as Error).message);}finally{setBusy(false);}}}>Salvar objetivos</Button><Button variant="ghost" onClick={()=>setDraft(null)}>Cancelar</Button></div></>:<>
 <p>{[...(m.regimen?.diagnoses??[]),...validTargets(m.regimen?.targets).map(t=>t.label)].join(" · ")}</p>
 <Button size="sm" variant="ghost" onClick={()=>setDraft({targets:validTargets(m.regimen?.targets),diagnoses:m.regimen?.diagnoses??[],version:m.updated_at})}>Editar objetivos clínicos</Button></>}</div>;
}
