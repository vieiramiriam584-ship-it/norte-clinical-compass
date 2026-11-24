import { buildReferenceSubstances } from "./catalog-seeds";
import { isCocaineName } from "./cocaine-exposure";
import type { Substance } from "./types";
import { canonicalExposureRoute } from "./dose-selection";

/** Camada de referência somente leitura: não altera registros ou tempos pessoais.
 * Útil quando a atualização de banco ainda não foi aplicada no Lovable.
 */
const reference = buildReferenceSubstances().find(s=>s.id==="seed-cocaine-intranasal")!;

const key=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();

/** Completa campos AUSENTES. Nunca substitui curvas configuradas pelo usuário, inclusive unidades. */
export function withCocaineReference(sub:Substance):Substance {
  if(!isCocaineName([sub.name,sub.generic,...sub.synonyms].join(" ")))return sub;
  const ownCurves=sub.curveProfiles??[];
  const missingCurves=(reference.curveProfiles??[]).filter(ref=>
    !ownCurves.some(x=>canonicalExposureRoute(x.route)===canonicalExposureRoute(ref.route)));
  const existingRules=new Set((sub.interactions??[]).map(r=>key(r.with)));
  const addedRules=reference.interactions.filter(r=>!existingRules.has(key(r.with)));
  return {
    ...sub,
    curveProfiles:[...ownCurves,...missingCurves.map(x=>({...x,id:x.id+"-reference-readonly"}))],
    interactions:[...(sub.interactions??[]),...addedRules.map(x=>({...x,id:x.id+"-reference-readonly"}))],
    sourceLinks:[...new Set([...sub.sourceLinks,...reference.sourceLinks])],
  };
}
