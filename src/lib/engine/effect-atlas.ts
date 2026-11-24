import { pdValueAt, type PdModel } from "./curves";
import type { Workspace } from "@/lib/db/workspace";
import {productSpecOf} from "@/lib/pharma/product-spec";
import { EFFECT_DIRECTIONS } from "@/lib/domain";

export const regions = [
  {id:"frontal",name:"Córtex pré-frontal",function:"Atenção e controle executivo",pattern:/\b(atencao|foco|executiv\w*|impulsividade|concentracao mental)\b/},
  {id:"striatum",name:"Estriado ventral",function:"Motivação e recompensa",pattern:/\b(motivacao|recompensa|euforia|anedonia)\b/},
  {id:"amygdala",name:"Amígdala",function:"Processamento de ameaça e ansiedade",pattern:/\b(ansiedade|ansiolise|ansiolitic\w*|medo)\b/},
  {id:"brainstem",name:"Tronco encefálico",function:"Vigília e controle respiratório",pattern:/\b(sedacao|sedativ\w*|sonolencia|vigilia|alerta|depressao respiratoria)\b/},
  {id:"cerebellum",name:"Cerebelo",function:"Equilíbrio e coordenação",pattern:/\b(ataxia|equilibrio|coordenacao)\b/},
] as const;
export const levels = [
  {label:"Sem contribuição modelada",color:"#ffffff"},{label:"Discreta",color:"#63bf81"},
  {label:"Leve",color:"#f6d85e"},{label:"Moderada",color:"#fa9b4c"},{label:"Intensa",color:"#df6159"},
];
export function effectLevel(score:number){
  return score<=0?0:score<25?1:score<50?2:score<75?3:4;
}
export function effectsAt(models:PdModel[],ws:Pick<Workspace,"effects"|"pdTargets"|"substances">&Partial<Pick<Workspace,"formulations">>,time:number){
  return models.flatMap(m=>{
    if(m.category==="cronologia"||m.key.startsWith("phase:")||time<m.startMs)return [];
    const score=pdValueAt(m,time);
    if(!Number.isFinite(score)||score<=0)return [];
    const ref=ws.effects.find(e=>e.substance_id===m.substanceId&&!e.dose_entry_id&&e.information_type==="referencia"&&e.effect_name===m.effect);
    if(ref?.direction==="neutro")return [];
    const name=m.effect.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
    const regionIds=regions.filter(r=>r.pattern.test(name)).map(r=>r.id);
    const formulation=ws.formulations?.find(f=>f.id===m.formulationId&&f.substance_id===m.substanceId);
    const selected=formulation?productSpecOf(formulation.product_spec).pharmacodynamicTargetIds:undefined;
    const explicit=Array.isArray(selected);
    const targets=ws.pdTargets.filter(t=>t.substance_id===m.substanceId&&t.target&&(!explicit||selected.includes(t.id))).map(t=>[t.target,t.action].filter(Boolean).join(" · "));
    const elapsed=(time-m.startMs)/60000;
    const substance=ws.substances.find(s=>s.id===m.substanceId);
    return [{model:m,score,regionIds,targets:explicit?targets:targets.length?targets:substance?.targets??[],mechanism:substance?.mechanism?.trim(),direction:EFFECT_DIRECTIONS.find(d=>d.value===ref?.direction)?.label??"Direção não especificada",
      phase:elapsed<m.comeUpEnd?"subida":elapsed<=m.peakEnd?"pico / platô":"declínio"}];
  }).sort((a,b)=>b.score-a.score);
}
export type EffectAtTime=ReturnType<typeof effectsAt>[number];
