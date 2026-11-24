import type { CurveRow, FormulationRow, Insert } from "@/lib/db/workspace";
import { canonicalExposureRoute } from "./dose-selection";
import { normalize } from "@/lib/domain";

/** Explicit product identity is authoritative. Legacy unbound rows may be
 * selected manually but are never silently copied from another formulation. */
export function profilesForFormulation(form:FormulationRow,curves:CurveRow[]){
 const same=curves.filter(c=>c.substance_id===form.substance_id);
 const bound=same.filter(c=>c.formulation_id===form.id);
 const candidates=same.filter(c=>!c.formulation_id && Boolean(form.route) &&
   canonicalExposureRoute(c.route)===canonicalExposureRoute(form.route));
 return {bound,candidates};
}
export function initialFormulationProfile(form:FormulationRow):Insert<"pk_curve_profiles">{
 if(!form.route.trim()||!(form.label||form.presentation).trim())throw Error("Informe a via e o nome na apresentação.");
 return {substance_id:form.substance_id,formulation_id:form.id,route:form.route,
   formulation:form.label||form.presentation,label:form.label||form.presentation,release:form.release_type,
   model:"temporal_proxy",dose_scaling:"shape_only",confidence:"nao_verificado",
   effect_timeline_confidence:"nao_verificado",superposition_validated:false};
}
export function linkFormulationProfile(form:FormulationRow,row:CurveRow){
 if(row.formulation_id||row.substance_id!==form.substance_id||
   !form.route.trim()||canonicalExposureRoute(row.route)!==canonicalExposureRoute(form.route))
   throw Error("Perfil incompatível com esta apresentação.");
 // Linking is explicit; it does not rewrite the saved model, release, timings or sources.
 return {formulation_id:form.id};
}
export function pdRangeErrors(v:Record<string,unknown>){
 const fields=["onset_min","peak_start_min","peak_end_min","offset_end_min","residual_end_min"];
 const entries=fields.map(k=>v[k]).filter(x=>x!==null&&x!==undefined&&x!=="").map(Number);
 const errors:string[]=[];
 if(entries.some(x=>!Number.isFinite(x)||x<0)||entries.some((x,i)=>i>0&&x<entries[i-1]!))errors.push("As fases PD devem ser não negativas e cronologicamente ordenadas.");
 const intensity=v.peak_intensity;
 if(intensity!=null&&(!Number.isFinite(Number(intensity))||Number(intensity)<0||Number(intensity)>100))errors.push("Intensidade deve estar entre 0 e 100.");
 return errors;
}
export function matchingParameter(row:{parameter:string;formulation_id:string|null},formId:string,parameter:string){
 return row.formulation_id===formId && normalize(row.parameter)===normalize(parameter);
}
