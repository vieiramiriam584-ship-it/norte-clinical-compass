import type { CurveProfile, Substance } from "./types";
import { canonicalExposureRoute } from "./dose-selection";
import { normalize } from "@/lib/domain";
import { cocainePresentationKey, isCocaineName } from "./cocaine-exposure";

const profileKey=(p:CurveProfile)=>[canonicalExposureRoute(p.route),normalize(p.formulation),normalize(p.release)].join("|");

/** Read-only supplement for an explicitly linked global library card.
 * Personal parameters are authoritative. Never copy foreign formulation UUIDs
 * and never infer a missing value or merge two distinct release mechanisms.
 */
export function supplementLibraryProfiles(personal:Substance,reference:Substance):Substance{
  const own=personal.curveProfiles??[];
  const known=new Set(own.map(profileKey));
  const extra:CurveProfile[]=[];
  for(const p of reference.curveProfiles??[]){
    if(!p.route?.trim()||!p.formulation?.trim()||(!p.source?.trim()&&!p.effectTimelineSource?.trim()))continue;
    const key=profileKey(p);
    if(known.has(key))continue;
    // Alias-equivalent documentary cocaine profiles must not compete with
    // the user\u0027s own profile or a reference already added in this pass.
    const cocaineKey=isCocaineName(personal.name)?cocainePresentationKey(p.route,p.formulation):null;
    if(cocaineKey&&[...own,...extra].some(x=>cocainePresentationKey(x.route,x.formulation)===cocaineKey))continue;
    // A personal profile with the same route and presentation but unspecified
    // release must remain authoritative, rather than creating ambiguity.
    if(own.some(x=>canonicalExposureRoute(x.route)===canonicalExposureRoute(p.route)&&normalize(x.formulation)===normalize(p.formulation)&&(!x.release?.trim()||!p.release?.trim())))continue;
    known.add(key);
    extra.push({...p,id:"library-reference:"+personal.id+":"+p.id,formulationId:null,
      limitations:[p.limitations,"Perfil de referência da biblioteca; não persistido na ficha pessoal."].filter(Boolean).join(" ")});
  }
  return extra.length?{...personal,curveProfiles:[...own,...extra]}:personal;
}
