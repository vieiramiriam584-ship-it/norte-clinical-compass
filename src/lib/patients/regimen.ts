export const toleranceLevels = ["Não avaliada", "Não previsível / complexa", "Sem tolerância documentada", "Baixa", "Leve", "Moderada", "Alta"] as const;
export type Regimen = {
  targets?: import("@/lib/engine/treatment-checkin").Target[];
  strength: string; amount: string; unit: string; dailyFrequency: string; time: string;
  continuous: boolean; diagnoses: string[]; tolerance: string;
  scheduleType?: "scheduled" | "as_needed";
  scheduledTimes?: string[];
  minIntervalHours?: string | null;
  formulationId?: string;
  variableDose?: boolean;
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

/** Sequência documental calculada pelo esquema atual e pelos dias civis locais. */
export function treatmentStreak(
  doses: (Parameters<typeof totalForDay>[0][number] & {demo?: boolean})[],
  medication: Parameters<typeof totalForDay>[1],
  regimen: Partial<Regimen>,
  now = new Date(),
) {
  const expected = Number(regimen.amount?.replace(",", "."));
  const frequency = Number(regimen.dailyFrequency);
  if (!medication.substance_id || !regimen.unit || !(expected > 0) ||
      !Number.isFinite(expected) || !Number.isInteger(frequency) || frequency < 1) return null;

  const key = (date: Date) => date.toLocaleDateString("sv-SE");
  const massInMg: Record<string, number> = { g: 1000, mg: 1, mcg: 0.001, "µg": 0.001, "μg": 0.001 };
  const days = new Map<string, {times: Set<number>; review: boolean}>();
  for (const dose of doses) {
    const time = Date.parse(dose.at);
    if (dose.archived || dose.demo || !Number.isFinite(time) || time > +now ||
        dose.substance_id !== medication.substance_id || dose.route !== medication.route ||
        dose.formulation !== medication.formulation) continue;
    const day = key(new Date(time));
    if ((medication.start_date && day < medication.start_date) ||
        (medication.end_date && day > medication.end_date)) continue;
    const entry = days.get(day) ?? {times: new Set<number>(), review: false};
    const parsed = Number(dose.amount.replace(",", "."));
    const actual = dose.unit === regimen.unit ? parsed :
      parsed * (massInMg[dose.unit] ?? NaN) / (massInMg[regimen.unit] ?? NaN);
    if (dose.is_unknown_dose || dose.is_dose_estimate || !Number.isFinite(actual) ||
        Math.abs(actual - expected) > expected * 1e-9 || entry.times.has(time)) entry.review = true;
    entry.times.add(time);
    days.set(day, entry);
  }
  const complete = (date: Date) => {
    const entry = days.get(key(date));
    return !!entry && !entry.review && entry.times.size === frequency;
  };
  const cursor = new Date(now);
  cursor.setHours(12, 0, 0, 0);
  const todayComplete = complete(cursor);
  if (!todayComplete) cursor.setDate(cursor.getDate() - 1);
  let daysInRow = 0;
  while (complete(cursor)) {
    daysInRow++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return {daysInRow, todayComplete};
}
