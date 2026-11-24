import type {Workspace,FormulationRow} from "@/lib/db/workspace";
import {canonicalExposureRoute} from "@/lib/pharma/dose-selection";
import {normalize} from "@/lib/domain";

export type ExposureIdentity={substanceId:string|null;route:string;formulation:string;formulationId?:string|null};
/** Explicit selection or exact unambiguous description; no route inference. */
export function resolveRecordedFormulation(ws:Pick<Workspace,"formulations"|"substances">,i:ExposureIdentity):FormulationRow|null{
 const substance=ws.substances.find(s=>s.id===i.substanceId&&!s.archived);
 if(!substance||!i.route.trim())return null;
 const forms=ws.formulations.filter(f=>f.substance_id===substance.id&&canonicalExposureRoute(f.route)===canonicalExposureRoute(i.route));
 if(i.formulationId)return forms.find(f=>f.id===i.formulationId)??null;
 const name=normalize(i.formulation);
 if(!name)return null;
 const exact=forms.filter(f=>[f.label,f.presentation].some(x=>normalize(x)===name));
 return exact.length===1?exact[0]!:null;
}
export function selectRecordedFormulation(ws:Pick<Workspace,"formulations"|"substances">,substanceId:string|null,id:string){
 if(!ws.substances.some(s=>s.id===substanceId&&!s.archived))return null;
 const form=ws.formulations.find(f=>f.substance_id===substanceId&&f.id===id);
 return form?{formulationId:form.id,route:form.route,formulation:form.label||form.presentation}:null;
}
