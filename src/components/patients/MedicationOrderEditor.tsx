import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { currentUser, insertRow, updateRow, type Workspace } from "@/lib/db/workspace";
import { useMedicationInventoryMutate, type PatientMedication } from "@/lib/db/medication-inventory";
import { emptyRegimen, interpretSig, toleranceLevels } from "@/lib/patients/regimen";
import { treatmentFormulations } from "@/lib/patients/treatment-inputs";

import {TargetPicker} from "./TargetPicker";
import {patientTargets,validTargets} from "@/lib/engine/treatment-checkin";
type Props={patientId:string; ws:Workspace; diagnoses:string[]; medication?:PatientMedication; close:()=>void};
export function MedicationOrderEditor({patientId,ws,diagnoses,medication:m,close}:Props) {
  const mutate=useMedicationInventoryMutate(patientId);
  const [r,setR]=useState({...emptyRegimen,...m?.regimen});
  const [subId,setSub]=useState(m?.substance_id??"");
  const forms=treatmentFormulations(ws.formulations,subId);
  const [formId,setForm]=useState(forms.find(f=>f.label===m?.formulation && f.route===m.route)?.id??"");
  const [manualForm,setManualForm]=useState(m?.formulation??"");
  const [manualRoute,setManualRoute]=useState(m?.route??"");
  const [sig,setSig]=useState(m?.prescribed_dose??"");
  const [busy,setBusy]=useState(false);
  const parsed=interpretSig(sig);
  const units=Number(r.amount)/Number(r.strength);
  return <form className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2" onSubmit={async e=>{
    e.preventDefault(); if(busy)return;
    const fields=new FormData(e.currentTarget), val=(key:string)=>String(fields.get(key)??"").trim();
    const sub=ws.substances.find(s=>s.id===subId), form=forms.find(f=>f.id===formId) ?? (!forms.length && manualForm.trim() && manualRoute.trim()?{label:manualForm.trim(),route:manualRoute.trim()}:null);
    if(!sub||!form||!(Number(r.strength)>0 && Number(r.amount)>0)) {toast.error("Confira substância, apresentação e quantidades.");return;}
    if(parsed.units!==null && Math.abs(parsed.units-units)>0.0001){toast.error("A quantidade de unidades na posologia difere da dose por tomada.");return;}
    const start=val("start"), end=r.continuous?"":val("end");
    if(end && start>end){toast.error("O término precisa ocorrer após o início.");return;}
    const changed=!m || m.regimen?.tolerance!==r.tolerance;
    const regimen={...r,reviews:changed?[...r.reviews,{at:new Date().toISOString(),level:r.tolerance}]:r.reviews};
    const payload={substance_id:sub.id,medication_name:sub.name,formulation:form.label,route:form.route,indication:val("indication"),prescribed_dose:sig,frequency:r.dailyFrequency? r.dailyFrequency+" tomada(s)/dia":m?.frequency??"",prescriber:val("source"),notes:val("notes"),start_date:start,end_date:end||null,regimen};
    setBusy(true);
    try{await mutate(async()=>m?updateRow("patient_medications",m.id,payload,m.updated_at):insertRow("patient_medications",{...payload,patient_id:patientId,user_id:(await currentUser()).id}));toast.success("Tratamento salvo.");close();}
    catch(err){toast.error((err as Error).message);}finally{setBusy(false);}
  }}>
    <h3 className="font-semibold sm:col-span-2">{m?"Editar tratamento":"Novo tratamento"}</h3>
    <label>Substância<select required className="block w-full" value={subId} onChange={e=>{setSub(e.target.value);setForm("");setManualForm("");setManualRoute("");}}><option value="">Selecione</option>{ws.substances.filter(s=>!s.archived || s.id===subId).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label>Apresentação e via<select required={!!forms.length} disabled={!forms.length} className="block w-full" value={formId} onChange={e=>setForm(e.target.value)}><option value="">Selecione</option>{forms.map(f=><option key={f.id} value={f.id}>{f.label} · {f.route}</option>)}</select></label>
    {subId && !forms.length && <><label>Apresentação documentada<Input required value={manualForm} onChange={e=>setManualForm(e.target.value)}/></label><label>Via documentada<Input required value={manualRoute} onChange={e=>setManualRoute(e.target.value)}/></label></>}
    <label>Quantidade por unidade da apresentação<Input required type="number" min="0.000001" step="any" value={r.strength} onChange={e=>setR({...r,strength:e.target.value})}/></label>
    <label>Unidade<select className="block w-full" value={r.unit} onChange={e=>setR({...r,unit:e.target.value})}>{["mg","mcg","g","UI","mL"].map(u=><option key={u}>{u}</option>)}</select></label>
    <label>Dose por tomada ({r.unit})<Input required type="number" step="any" min="0.000001" value={r.amount} onChange={e=>setR({...r,amount:e.target.value})}/></label>
    <p className="self-end">{Number.isFinite(units)&&units>0?units.toLocaleString("pt-BR")+" unidade(s) por tomada":""}</p>
    <label>Posologia original<Input required value={sig} onChange={e=>setSig(e.target.value)} placeholder="Tomar 2 comprimidos pela manhã"/></label>
    <label>Tomadas por dia confirmadas<Input type="number" min="1" step="1" value={r.dailyFrequency} onChange={e=>setR({...r,dailyFrequency:e.target.value})}/></label>
    {sig && <div className="sm:col-span-2 text-sm">{parsed.perDay ? <Button type="button" variant="outline" onClick={()=>setR({...r,dailyFrequency:String(parsed.perDay)})}>Confirmar leitura da posologia · {parsed.perDay} tomada(s)/dia</Button>:"Frequência não determinada pelo texto. Registre a frequência quando fixa."}</div>}
    <label>Horário opcional<Input type="time" value={r.time} onChange={e=>setR({...r,time:e.target.value})}/></label>
    <label>Finalidade clínica<Input name="indication" defaultValue={m?.indication}/></label>
    <fieldset className="sm:col-span-2"><legend>Diagnósticos relacionados</legend>{[...new Set([...diagnoses,...r.diagnoses])].map(d=><label key={d} className="mr-4 inline-flex gap-1"><input type="checkbox" checked={r.diagnoses.includes(d)} onChange={e=>setR({...r,diagnoses:e.target.checked?[...r.diagnoses,d]:r.diagnoses.filter(x=>x!==d)})}/>{d}</label>)}{!diagnoses.length && <small> Cadastre os diagnósticos no prontuário.</small>}</fieldset>
    <TargetPicker value={validTargets(r.targets)} choices={patientTargets(ws,patientId)} change={targets=>setR({...r,targets})}/>
    <label>Início do tratamento<Input required name="start" type="date" defaultValue={m?.start_date??""}/></label>
    <label>Término previsto<Input disabled={r.continuous} required={!r.continuous} type="date" name="end" defaultValue={m?.end_date??""}/></label>
    <label><input type="checkbox" checked={r.continuous} onChange={e=>setR({...r,continuous:e.target.checked})}/> Uso contínuo, sem término previsto</label>
    <label>Tolerância avaliada<select className="block w-full" value={r.tolerance} onChange={e=>setR({...r,tolerance:e.target.value})}>{toleranceLevels.map(t=><option key={t}>{t}</option>)}</select></label>
    <label>Prescritor / fonte<Input name="source" defaultValue={m?.prescriber}/></label><label>Observações<Input name="notes" defaultValue={m?.notes}/></label>
    <div className="flex gap-2"><Button type="submit" disabled={busy}>Salvar tratamento</Button><Button type="button" variant="outline" onClick={close}>Cancelar</Button></div>
  </form>;
}
