export const toleranceLevels = ["Não avaliada", "Não previsível / complexa", "Sem tolerância documentada", "Baixa", "Leve", "Moderada", "Alta"] as const;
export type Regimen = {
  targets?: import("@/lib/engine/treatment-checkin").Target[];
  strength: string; amount: string; unit: string; dailyFrequency: string; time: string;
  continuous: boolean; diagnoses: string[]; tolerance: string;
  reviews: {at: string; level: string}[];
};
export const emptyRegimen: Regimen = {strength:"",amount:"",unit:"mg",dailyFrequency:"",time:"",continuous:false,diagnoses:[],tolerance:toleranceLevels[0],reviews:[]};
export function interpretSig(text: string) {
  const s=text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
  const count=s.match(/(?:^|tomar\s+)(\d+(?:[.,]\d+)?)\s*(?:comprimido|capsula|unidade)/);
  // Infer frequency only for complete, unambiguous instructions; retain the original wording.
  const single=/^(?:tomar\s+)?\d+(?:[.,]\d+)?\s*(?:comprimidos?|capsulas?|unidades?)\s+(?:(?:pela|de|a|na)\s+(?:manha|noite|tarde)|uma vez ao dia|1\s*x\s*(?:ao dia|\/dia))\.?$/.test(s);
  const interval=s.match(/^(?:tomar\s+)?\d+(?:[.,]\d+)?\s*(?:comprimidos?|capsulas?|unidades?)\s+(?:a cada\s+(\d+)\s*(?:h|horas?)|(\d+)\s*\/\s*\2\s*h)\.?$/);
  const hours=Number(interval?.[1]??interval?.[2]);
  return {units:count?Number(count[1].replace(",",".")):null, perDay:single?1:hours>0 && 24%hours===0?24/hours:null};
}
export function totalForDay(doses: {substance_id:string|null; at:string; unit:string; amount:string; archived:boolean; is_unknown_dose:boolean; is_dose_estimate:boolean; route:string; formulation:string}[], medication:{substance_id:string|null;route:string;formulation:string;start_date:string|null;end_date:string|null}, unit:string, now=new Date()) {
  const day=(d:Date)=>d.toLocaleDateString("sv-SE");
  const rows=doses.filter(d=>!d.archived && d.substance_id && d.substance_id===medication.substance_id && d.route===medication.route && day(new Date(d.at))===day(now) && Date.parse(d.at)<=+now);
  const validDate=(!medication.start_date||medication.start_date<=day(now)) && (!medication.end_date||medication.end_date>=day(now));
  let total=0, unknown=0;
  for (const r of rows) {
    const n=Number(r.amount.replace(",","."));
    if(r.formulation!==medication.formulation || r.unit!==unit || r.is_unknown_dose || r.is_dose_estimate || !r.amount.trim() || !Number.isFinite(n)||n<=0) unknown++;
    else total+=n;
  }
  return {total,unknown,count:rows.length,validDate};
}

export function recentTreatmentDays(doses: Parameters<typeof totalForDay>[0], medication: Parameters<typeof totalForDay>[1], unit: string, now=new Date()) {
  return Array.from({length:7},(_,index)=>{
    const day=new Date(now);
    day.setDate(day.getDate()-index);
    if(index) day.setHours(23,59,59,999);
    return {date:day.toLocaleDateString("pt-BR"), ...totalForDay(doses,medication,unit,day)};
  }).filter(day=>day.count && day.validDate);
}
