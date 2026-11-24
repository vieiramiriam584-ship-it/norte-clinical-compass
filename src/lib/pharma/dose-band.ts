import { doseProfilesOf, type DoseProfile, type DoseLevel } from "./dose-profiles";
import { sampleMassMg } from "./cocaine-exposure";
import { canonicalExposureRoute } from "./dose-selection";

const bands:Record<DoseLevel,string>={
 threshold:"Limiar",light:"Fraca",common:"Mediana",strong:"Forte",heavy:"Muito alta",
};
export interface DocumentaryDoseBand {
 label:string;
 reason:string;
 source:string;
 valid:boolean;
}
/** Faixas exclusivamente documentais de um perfil cadastrado, NÃO limiares de overdose.
 * A ausência de dados nunca se converte numa classificação numérica.
 */
export function classifyDocumentaryDose(amount:string,unit:string,route:string,formulationId:string|null,advanced:unknown):DocumentaryDoseBand {
 const generic:DocumentaryDoseBand={label:"Não classificável",reason:"Faixa referencial da dose ausente ou não verificável para esta via/formulação.",source:"",valid:false};
 const mg=sampleMassMg(amount,unit);
 const candidates=doseProfilesOf(advanced).filter(p=>
   canonicalExposureRoute(p.route)===canonicalExposureRoute(route)
   && (!p.formulation_id || p.formulation_id===formulationId)
   && p.mode==="descritivo"
   && p.source_text.trim()
   && p.evidence_type!=="nao_classificada"
   && p.dose_unit==="mg"
 );
 if(mg===null || candidates.length!==1)return {...generic,reason:mg===null?"Quantidade ou unidade não convertível em mg com dados disponíveis.":candidates.length>1?"Existem perfis concorrentes; selecione formulação inequívoca.":generic.reason};
 const p:DoseProfile=candidates[0]!;
 const values=(Object.entries(p.tiers) as Array<[DoseLevel, {min:number|null;max:number|null}]>)
  .filter(([,range])=>range.min!==null&&range.max!==null&&mg>=range.min&&mg<=range.max);
 if(values.length!==1)return {...generic,reason:"Não existe categoria exclusiva documentada para esta quantidade; não extrapolar nem interpretar como segurança."};
 return {label:bands[values[0]![0]],reason:"Categoria meramente descritiva do perfil cadastrado; pureza, resposta individual e toxicidade não são estimadas.",source:p.source_text,valid:true};
}
