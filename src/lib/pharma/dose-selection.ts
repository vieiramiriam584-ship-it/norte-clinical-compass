import type { Workspace } from "@/lib/db/workspace";
import { normalize } from "@/lib/domain";
/** Only active substances are eligible. Never auto-link a new exposure to an archived historical copy. */
export function resolveSubstanceForExposure(ws: Pick<Workspace, "substances" | "aliases" | "formulations">, name: string) {
  const n=normalize(name);
  const active=ws.substances.filter(s=>!s.archived);
  const exact=active.filter(s=>normalize(s.name)===n);
  if(exact.length>1)return {substance:null,formulation:null,ambiguity:true};
  const matches=exact.length?exact:active.filter(s=>normalize(s.generic)===n ||
    ws.aliases.some(a=>a.substance_id===s.id&&a.normalized===n));
  if(matches.length!==1)return {substance:null,formulation:null,ambiguity:matches.length>1};
  const sub=matches[0]!;
  const forms=ws.formulations.filter(f=>f.substance_id===sub.id&&(!f.route||normalize(f.route)==="oral"));
  return {substance:sub,formulation:forms.length===1?forms[0]:null,ambiguity:false};
}
export function preferredExposureUnit(s: {name:string;custom:unknown}|null|undefined):string{
  const info=Array.isArray(s?.custom)?s.custom.find((x:unknown)=>x && typeof x==="object" && "key" in x && (x as {key:string}).key==="doseUnit"):null;
  const unit=info && typeof info.value==="string"?info.value:"";
  return ["mg","µg","ug","mcg"].includes(unit)?unit:/clonidina|clonidine/i.test(s?.name??"")?"µg":"mg";
}
