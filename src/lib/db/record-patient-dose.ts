import {supabase} from "@/integrations/supabase/client";
import type {DoseRow,Insert} from "./workspace";

/** Single atomic write path for a reviewed administration and its patient link.
 * The request UUID is retained by the caller across retries. */
export async function recordPatientDose(patientId:string,requestId:string,dose:Partial<Insert<"dose_entries">>,newSession:string|null=null):Promise<DoseRow>{
 const {data,error}=await supabase.rpc("record_patient_dose" as never,{p_patient:patientId,p_request:requestId,p_dose:dose,p_new_session:newSession} as never);
 if(error||!data)throw Error(error?.message??"Exposição não retornada pelo banco.");
 return data as unknown as DoseRow;
}
