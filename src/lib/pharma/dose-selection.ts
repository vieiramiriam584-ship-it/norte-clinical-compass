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

/**
 * Release (IR/XR) and route (oral/intranasal) are independent dimensions.
 * Recording another administration route does not change the original product.
 * An oral PK profile cannot be reused solely because the same product was recorded.
 * A formulation in the database is documentary, not an approval for that route.
 */
export function canonicalExposureRoute(route:string):string{
 const r=normalize(route);
 const bare=r.replace(/^via\s+/,"");
 const aliases:Record<string,string>={in:"intranasal",vo:"oral",iv:"intravenous",im:"intramuscular",sc:"subcutaneous",sl:"sublingual"};
 if(aliases[bare])return aliases[bare]!;
 const routes:Array<[string,RegExp]>=[
  ["intranasal",/\bintranasal\b|\bnasal\b|\binsuflada\b|\binsufflated\b|\bin\b/],
  ["oral",/\boral\b|\bvo\b|\bper os\b/],
  ["intravenous",/\bintravenos[ao]\b|\bintravenous\b|\biv\b/],
  ["intramuscular",/\bintramuscular\b|\bim\b/],
  ["subcutaneous",/\bsubcutane[ao]\b|\bsubcutaneous\b|\bsc\b/],
  ["sublingual",/\bsublingual\b|\bsl\b/],
  ["buccal",/\bbucal\b|\bbuccal\b/],
  ["transdermal",/\btransdermic[ao]\b|\btransdermal\b|\badesivo\b/],
  ["rectal",/\bretal\b|\brectal\b/],
 ];
 const matches=routes.filter(([,pattern])=>pattern.test(r));
 // A value naming two routes is ambiguous, not the first regex that happens to match.
 return matches.length===1?matches[0]![0]:r;
}
export function routeFormulationChoice(ws:Pick<Workspace,"formulations">,substanceId:string,route:string){
 const target=canonicalExposureRoute(route);
 const choices=ws.formulations.filter(f=>f.substance_id===substanceId&&canonicalExposureRoute(f.route)===target);
 return choices.length===1?choices[0]:null;
}
export function isMethylphenidate(s:{name:string;generic:string}|null|undefined):boolean{
 return /metilfenidat|methylphenidat/.test(normalize((s?.name??"")+" "+(s?.generic??"")));
}
export function exposureFormulationLabel(
 sub:{name:string;generic:string}|null|undefined,
 form:{label:string;route:string;release_type:string}|null|undefined,
):string{
 if(!form)return "";
 if(isMethylphenidate(sub)&&canonicalExposureRoute(form.route)==="intranasal")
   return (form.label.trim()||"Apresentação não informada")+" — uso intranasal (não aprovado)";
 return form.label;
}
export function exposureRouteLabel(sub:{name:string;generic:string}|null|undefined,route:string):string{
 if(isMethylphenidate(sub)&&canonicalExposureRoute(route)==="intranasal")
  return "Intranasal · uso não aprovado";
 return route;
}
