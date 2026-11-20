import type { Workspace } from "@/lib/db/workspace";

/** Apenas colunas de conteúdo editáveis; nunca permite trocar propriedade, IDs,
 * relações, snapshots de dose, auditoria nem permissões via texto livre. */
export const EDITABLE = {
  substances: ["name","generic","drug_class","mechanism","indications","warnings","contraindications","notes","profile_notes","presentation","emergency_signs","allergies"],
  substance_formulations: ["label","presentation","route","release_type","release_mechanism","absorption_notes","food_effect","manipulation_cautions","notes","source_text"],
  pharmacokinetic_parameters: ["parameter","category","value_numeric","value_text","range_min","range_max","unit","route","formulation_label","population","limitations","notes","source_text"],
  pharmacodynamic_targets: ["target","action","mechanism","notes","source_text"],
  pk_curve_profiles: ["label","route","formulation","release","population","source","limitations","notes"],
  pd_effect_profiles: ["effect_name","category","hysteresis_note","limitations","source_text","tolerance_note"],
  substance_effects: ["name","category","description","source_text","notes"],
  interaction_rules: ["title","mechanism","possible_harms","possible_benefits","cardiovascular_effects","respiratory_effects","neurological_effects","other_effects","dose_relation","time_relation","clinical_relevance","modifying_factors","assessment_conduct","caution","limitations","evidence_summary","source"],
  evidence_sources: ["title","url","authors","journal","year","study_type","evidence_level","population","limitations","notes"],
  journal_entries: ["title","body"],
  clinical_profiles: ["notes","cardiovascular","respiratory","renal","hepatic","neurological","concomitant_meds","sensitivity"],
} as const;
export type EditableTable = keyof typeof EDITABLE;
export interface TargetRef { table: EditableTable; id:string; label:string; fields:string[]; }
export interface ProposedChange { field:string; value:string; }
export interface LiteratureReference { title:string; url:string; excerpt:string; grade:"documento_regulatorio"|"resumo_bibliografico"; }
export interface ClinicalPlan {
  kind:"interaction"|"edit"|"unsupported";
  explanation:string;
  substanceIds:string[];
  targetTable:string;
  targetId:string;
  changes:ProposedChange[];
  references:LiteratureReference[];
  uncertainty:string;
}
const numeric=new Set(["value_numeric","range_min","range_max","year"]);
const isTargetTable=(v:string):v is EditableTable=>Object.prototype.hasOwnProperty.call(EDITABLE,v);
export function targetCatalog(ws:Workspace):TargetRef[] {
  const collections:Partial<Record<EditableTable,Array<{id:string}>>> = {
    substances:ws.substances, substance_formulations:ws.formulations,
    pharmacokinetic_parameters:ws.pkParams, pharmacodynamic_targets:ws.pdTargets,
    pk_curve_profiles:ws.curves, pd_effect_profiles:ws.pdProfiles, substance_effects:ws.effects,
    interaction_rules:ws.rules, evidence_sources:ws.sources, journal_entries:ws.journal,
    clinical_profiles:ws.profile?[ws.profile]:[],
  };
  const nameOf=(r:Record<string,unknown>)=>String(r.name??r.label??r.parameter??r.target??r.effect_name??r.title??r.with_label??r.id);
  const out:TargetRef[]=[];
  for(const table of Object.keys(EDITABLE) as EditableTable[]) {
    for(const row of collections[table]??[]) {
      if(!row.id)continue;
      out.push({table,id:row.id,label:nameOf(row as Record<string,unknown>),fields:[...EDITABLE[table]].filter(f=>f in row)});
    }
  }
  return out;
}
export function validatedEdits(plan:ClinicalPlan,ws:Workspace):{table:EditableTable;id:string;patch:Record<string,string|number|null>;label:string} {
  if(plan.kind!=="edit"||!isTargetTable(plan.targetTable))throw Error("Destino de edição não reconhecido.");
  const target=targetCatalog(ws).find(t=>t.table===plan.targetTable&&t.id===plan.targetId);
  if(!target)throw Error("O registro não existe mais no workspace atual. Reanalise o pedido.");
  if(!plan.changes.length)throw Error("Nenhuma alteração proposta.");
  const patch:Record<string,string|number|null>={};
  for(const {field,value} of plan.changes) {
    if(!target.fields.includes(field))throw Error("Campo não autorizado para edição por IA: "+field);
    if(typeof value!=="string"||value.length>3000)throw Error("Conteúdo do campo inválido.");
    if(numeric.has(field)){
      const n=value.trim()===""?null:Number(value.replace(",","."));
      if(n!==null&&!Number.isFinite(n))throw Error("Número inválido: "+field);
      patch[field]=n;
    }else patch[field]=value.trim();
  }
  // Alterações quantitativas exigem comprovação no próprio registro ou na mesma operação.
  if(plan.targetTable==="pharmacokinetic_parameters" && ["value_numeric","range_min","range_max"].some(f=>f in patch)) {
    const prior=ws.pkParams.find(r=>r.id===target.id);
    if(!(String(patch.source_text??prior?.source_text??"").trim()))
      throw Error("Valor farmacocinético quantitativo exige fonte científica identificável.");
  }
  return {table:plan.targetTable,id:target.id,patch,label:target.label};
}
export function interactionTargets(plan:ClinicalPlan,ws:Workspace) {
  const unique=[...new Set(plan.substanceIds)];
  if(plan.kind!=="interaction"||unique.length!==2)throw Error("Uma regra de par exige exatamente duas substâncias distintas.");
  const selected=unique.map(id=>ws.substances.find(s=>s.id===id&&!s.archived));
  if(selected.some(s=>!s))throw Error("Participantes não identificados nas substâncias cadastradas.");
  const [a,b]=selected as [Workspace["substances"][number],Workspace["substances"][number]];
  const existing=ws.rules.find(rule=>!rule.archived&&
    new Set(ws.participants.filter(p=>p.rule_id===rule.id&&p.kind==="substance").map(p=>p.substance_id)).size===2&&
    ws.participants.filter(p=>p.rule_id===rule.id).length===2&&
    [a.id,b.id].every(id=>ws.participants.some(p=>p.rule_id===rule.id&&p.substance_id===id)));
  return {a,b,existing};
}
export function hasReviewedSource(plan:ClinicalPlan):boolean {
  return plan.references.some(ref=>ref.grade==="documento_regulatorio" && /^https:\/\//.test(ref.url));
}
