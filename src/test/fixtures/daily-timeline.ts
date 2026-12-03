import type {AppData,CurveProfile,DoseLog,Substance} from "@/lib/pharma/types";
import type {DailyDose} from "@/lib/engine/daily-timeline";

/** Synthetic inputs for rendering and invariants only. Never imported by an application route. */
export const timelineAnchor=Date.parse("2026-12-03T05:00:00Z");
export const timelineProfile:CurveProfile={
 id:"synthetic-profile",label:"Perfil sintético",route:"Oral",formulation:"Comprimido IR",release:"IR",
 absorptionLagMin:0,absorptionLagMax:0,tmaxMin:60,tmaxMax:90,halfLifeMin:240,halfLifeMax:300,
 effectOnsetMin:15,effectOnsetMax:15,comeUpDurationMin:30,comeUpDurationMax:30,
 peakDurationMin:60,peakDurationMax:60,plateauDurationMin:null,plateauDurationMax:null,
 offsetDurationMin:180,offsetDurationMax:180,effectDurationMin:null,effectDurationMax:null,
 effectTimelineSource:"https://example.test/synthetic-phases",doseScaling:"proportional_in_range",
 doseRangeMin:1,doseRangeMax:100,doseRangeUnit:"mg",referenceDose:10,
 confidence:"verificado",population:"Cenário sintético para teste",source:"https://example.test/synthetic-pk",limitations:"Dados de teste; não uso clínico.",notes:"",
 model:"first_order",absorptionRatePerMinute:.06,modelSource:"https://example.test/synthetic-model",superpositionValidated:true,
};
export function timelineDose(id:string,at:number,extra:Partial<DailyDose>={}):DailyDose{
 return {id,substance_id:"synthetic-s",substance_name:"Substância sintética",formulation_id:null,formulation:"Comprimido IR",route:"Oral",amount:"10",unit:"mg",at:new Date(at).toISOString(),is_unknown_dose:false,is_dose_estimate:false,archived:false,demo:false,hidden_in_timeline:false,product_snapshot:null,...extra};
}
export function timelineData(rows:DailyDose[],profile:CurveProfile=timelineProfile):AppData{
 const logs=rows.map(d=>({id:d.id,demo:d.demo,substanceId:d.substance_id,substanceName:d.substance_name,formulationId:d.formulation_id,formulation:d.formulation,route:d.route,amount:d.amount,unit:d.unit,at:d.at,context:"",effects:"",notes:"",isUnknownDose:d.is_unknown_dose,isDoseEstimate:d.is_dose_estimate} as DoseLog));
 const s={id:"synthetic-s",name:"Substância sintética",generic:"Substância sintética",curveProfiles:[profile],formulations:[]} as unknown as Substance;
 return {version:1,substances:[s],logs,vitals:[],settings:{displayName:"",units:[],effectCategories:[],tags:[],releaseTypes:[]}};
}
