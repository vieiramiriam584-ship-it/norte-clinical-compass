/**
 * Legacy patient links remain intact; the account identity is managed in Settings.
 * NEVER auto-match records by date/name.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
type T = Database["public"]["Tables"];
export type Patient = T["clinical_patients"]["Row"];
export type ExposureLink = T["patient_exposure_links"]["Row"];
export type CheckinLink = T["patient_checkin_links"]["Row"];

export interface PatientWorkspace {
  patients: Patient[];
  exposures: ExposureLink[];
  checkins: CheckinLink[];
}
export async function fetchPatientWorkspace(): Promise<PatientWorkspace> {
  const userId = await ensureUser();
  const [p,e,c] = await Promise.all([
    supabase.from("clinical_patients").select("*").eq("user_id",userId).order("created_at",{ascending:false}),
    supabase.from("patient_exposure_links").select("*").eq("user_id",userId),
    supabase.from("patient_checkin_links").select("*").eq("user_id",userId),
  ]);
  if(p.error) throw new Error("Pacientes: "+p.error.message);
  if(e.error) throw new Error("Vínculos de exposição: "+e.error.message);
  if(c.error) throw new Error("Vínculos de check-in: "+c.error.message);
  return {patients:p.data??[],exposures:e.data??[],checkins:c.data??[]};
}
export const patientQueryKey=["clinical-patients"];
export function usePatientWorkspace(){
  return useQuery({queryKey:patientQueryKey,queryFn:fetchPatientWorkspace,staleTime:10_000});
}
export function usePatientMutate(){
  const qc=useQueryClient();
  return async <R,>(fn:()=>Promise<R>)=>{
    const r=await fn();
    await qc.invalidateQueries({queryKey:patientQueryKey});
    return r;
  };
}
async function ensureUser():Promise<string>{
  const {data,error}=await supabase.auth.getUser();
  if(error || !data.user)throw new Error("Faça login para manipular dados clínicos.");
  return data.user.id;
}
export async function createPatient(
  v:Pick<T["clinical_patients"]["Insert"],"code"|"display_label">,
):Promise<Patient>{
  const user_id=await ensureUser();
  const existing=await fetchPatientWorkspace();
  if(existing.patients.some(p=>!p.archived))throw new Error("Já existe um perfil. Edite ou escolha o cadastro legado em Configurações.");
  const code=v.code.trim();
  if(!code || code.length>80)throw new Error("Identificador inválido.");
  const {data,error}=await supabase.from("clinical_patients").insert({
    user_id,code,display_label:(v.display_label??"").trim(),
  }).select("*").single();
  if(error||!data)throw new Error(error?.message || "Não foi possível criar o paciente.");
  return data;
}
export async function updatePatient(id:string, v:Partial<T["clinical_patients"]["Update"]>):Promise<Patient>{
  await ensureUser();
  const allow=["code","display_label","age","psychiatric","confirmed_diagnoses","neurodevelopmental","cognitive_baseline",
    "substance_use_history","current_treatment","risk_history","safety_plan","care_notes","archived"] as const;
  const patch: T["clinical_patients"]["Update"] = Object.fromEntries(allow.filter(k=>Object.prototype.hasOwnProperty.call(v,k)).map(k=>[k,v[k]]));
  const {data,error}=await supabase.from("clinical_patients").update(patch).eq("id",id).select("*").single();
  if(error||!data)throw new Error(error?.message||"Erro ao salvar contexto clínico.");
  return data;
}
export async function deleteArchivedPatient(id: string) {
  const userId = await ensureUser();
  const { error, data } = await supabase.from("clinical_patients").delete()
    .eq("id", id).eq("user_id", userId).eq("archived", true).select("id").single();
  if (error?.code === "23503") throw new Error("Há tratamento ou estoque vinculado. O perfil continua desativado e o histórico foi preservado.");
  if (error || !data) throw new Error(error?.message ?? "Cadastro não encontrado.");
}

export async function assignDose(patientId:string,doseId:string):Promise<void>{
  const user_id=await ensureUser();
  const {error}=await supabase.from("patient_exposure_links").insert({user_id,patient_id:patientId,dose_entry_id:doseId});
  if(error)throw new Error(error.code==="23505"?"Esta exposição já está vinculada a um paciente.":error.message);
}
export async function unassignDose(doseId:string):Promise<void>{
  const {error}=await supabase.from("patient_exposure_links").delete().eq("dose_entry_id",doseId);
  if(error)throw new Error(error.message);
}
export async function assignCheckin(patientId:string,checkinId:string):Promise<void>{
  const user_id=await ensureUser();
  const {error}=await supabase.from("patient_checkin_links").insert({user_id,patient_id:patientId,checkin_id:checkinId});
  if(error?.code==="23505"){
    const existing=await supabase.from("patient_checkin_links").select("patient_id").eq("user_id",user_id).eq("checkin_id",checkinId).maybeSingle();
    if(!existing.error&&existing.data?.patient_id===patientId)return;
  }
  if(error)throw new Error(error.message);
}
export function scopeIds(workspace:PatientWorkspace,patientId:string){
  return {
    doseIds:new Set(workspace.exposures.filter(x=>x.patient_id===patientId).map(x=>x.dose_entry_id)),
    checkinIds:new Set(workspace.checkins.filter(x=>x.patient_id===patientId).map(x=>x.checkin_id)),
  };
}
export function unassignedDoseIds(workspace:PatientWorkspace,allIds:string[]){
  const assigned=new Set(workspace.exposures.map(x=>x.dose_entry_id));
  return allIds.filter(id=>!assigned.has(id));
}


export async function replacePatientDiagnoses(id: string, previous: unknown, next: unknown[]) {
  const userId = await ensureUser();
  const { data, error } = await supabase.from("clinical_patients")
    .update({ confirmed_diagnoses: JSON.parse(JSON.stringify(next)) })
    .eq("user_id", userId).eq("id", id)
    .filter("confirmed_diagnoses", "eq", JSON.stringify(previous))
    .select("id").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Os diagnósticos mudaram. Recarregue antes de editar.");
}
