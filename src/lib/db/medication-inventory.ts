/** Patient-specific prescribing context and audited inventory; no automatic exposure deductions. */
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import type {Database} from "@/integrations/supabase/types";
type Tab=Database["public"]["Tables"];
import type { Regimen } from "@/lib/patients/regimen";
export type PatientMedication=Omit<Tab["patient_medications"]["Row"],"regimen"> & {regimen?:Partial<Regimen>};
function asMedication(row: Tab["patient_medications"]["Row"]): PatientMedication {
  return {...row,regimen:row.regimen && typeof row.regimen === "object" && !Array.isArray(row.regimen) ? row.regimen as Partial<Regimen> : {}};
}
export type InventoryLot=Tab["medication_inventory_lots"]["Row"];
export type InventoryMovement=Tab["medication_inventory_movements"]["Row"];
export interface MedicationInventory {medications:PatientMedication[];lots:InventoryLot[];movements:InventoryMovement[]}
const key=(patientId:string)=>["medication-inventory",patientId] as const;
export async function fetchMedicationInventory(patientId:string):Promise<MedicationInventory>{
  const m=await supabase.from("patient_medications").select("*").eq("patient_id",patientId).order("created_at",{ascending:false});
  if(m.error)throw new Error("Tratamento: "+m.error.message);
  const medications=(m.data??[]).map(asMedication);
  if(!medications.length)return {medications,lots:[],movements:[]};
  const l=await supabase.from("medication_inventory_lots").select("*")
    .in("patient_medication_id",medications.map(x=>x.id)).order("created_at",{ascending:false});
  if(l.error)throw new Error("Estoque: "+l.error.message);
  const lots=l.data??[];
  if(!lots.length)return {medications,lots,movements:[]};
  const t=await supabase.from("medication_inventory_movements").select("*")
    .in("lot_id",lots.map(x=>x.id)).order("recorded_at",{ascending:false});
  if(t.error)throw new Error("Movimentações: "+t.error.message);
  return {medications,lots,movements:t.data??[]};
}
export function useMedicationInventory(patientId:string){
  return useQuery({queryKey:key(patientId),queryFn:()=>fetchMedicationInventory(patientId),enabled:Boolean(patientId),staleTime:10_000});
}
export function useMedicationInventoryMutate(patientId:string){
  const qc=useQueryClient();
  return async<T,>(operation:()=>Promise<T>):Promise<T>=>{
    const x=await operation();
    await qc.invalidateQueries({queryKey:key(patientId)});
    return x;
  };
}
async function userId():Promise<string>{
  const {data,error}=await supabase.auth.getUser();
  if(error||!data.user)throw new Error("Autenticação necessária.");
  return data.user.id;
}
export async function createPatientMedication(
  patientId:string, fields:Pick<Tab["patient_medications"]["Insert"],
  "substance_id"|"medication_name"|"indication"|"formulation"|"route"|"prescribed_dose"|"frequency"|"prescriber"|"notes">
):Promise<PatientMedication>{
  if(!fields.medication_name.trim())throw new Error("Escolha o medicamento.");
  const {data,error}=await supabase.from("patient_medications").insert({
    ...fields,patient_id:patientId,user_id:await userId(),status:"ativo",
  }).select("*").single();
  if(error||!data)throw new Error(error?.message||"Falha ao salvar tratamento.");
  return asMedication(data);
}
export async function setMedicationStatus(id:string,status:"ativo"|"pausado"|"encerrado"):Promise<void>{
  await userId();
  const {error}=await supabase.from("patient_medications").update({status}).eq("id",id);
  if(error)throw new Error(error.message);
}
export async function createInventoryLot(input:{
  patient_medication_id:string;lot_code:string;expiry_date:string|null;unit:string;
  opening_quantity:number;low_stock_threshold:number;storage_notes:string;
}):Promise<InventoryLot>{
  if(!Number.isFinite(input.opening_quantity)||input.opening_quantity<0||
    !Number.isFinite(input.low_stock_threshold)||input.low_stock_threshold<0)throw new Error("Quantidade de estoque inválida.");
  const {data,error}=await supabase.from("medication_inventory_lots").insert({...input,user_id:await userId()}).select("*").single();
  if(error||!data)throw new Error(error?.message||"Falha ao cadastrar lote.");
  return data;
}
export async function moveInventory(lotId:string,delta:number,reason:string,notes=""):Promise<InventoryMovement>{
  if(!Number.isFinite(delta)||delta===0||!reason.trim())throw new Error("Informe movimentação não nula e motivo.");
  const {data,error}=await supabase.from("medication_inventory_movements").insert({
    user_id:await userId(),lot_id:lotId,delta,reason:reason.trim(),notes,
  }).select("*").single();
  if(error||!data)throw new Error(error?.message||"Falha ao registrar movimentação.");
  return data;
}
export function stockBalance(lot:InventoryLot,movements:InventoryMovement[]):number{
  return Number(lot.opening_quantity)+movements.filter(x=>x.lot_id===lot.id).reduce((a,b)=>a+Number(b.delta),0);
}
export function medicationStockTotal(medId:string,lots:InventoryLot[],moves:InventoryMovement[]){
  const medLots=lots.filter(l=>l.patient_medication_id===medId);
  return medLots.map(l=>({lot:l,balance:stockBalance(l,moves)}));
}

