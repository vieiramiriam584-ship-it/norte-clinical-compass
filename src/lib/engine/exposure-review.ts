import type { CheckinRow, DoseRow, VitalRow, Workspace } from "@/lib/db/workspace";
import { CLINICAL_SCORE_FIELDS } from "./longitudinal-checkins";
import { object } from "./night-diary";

const HOUR = 3_600_000;
export const eligibleReviewDoses = (doses: DoseRow[], now: number) =>
  doses.filter(d => !d.demo && !d.archived && Date.parse(d.at) <= now)
    .sort((a,b) => Date.parse(b.at)-Date.parse(a.at) || a.id.localeCompare(b.id));

type Reading = { id: string; at: string; value: number; context?: string };
type Measure = { label: string; unit: string; before?: Reading; after?: Reading };
const measures = [
  ["sys", "Pressão sistólica", "mmHg"], ["dia", "Pressão diastólica", "mmHg"],
  ["hr", "Frequência cardíaca", "bpm"],
] as const;

function clinicalData(c: CheckinRow) { return object(object(c.sleep).clinical); }

export function referenceForCheckin(c: CheckinRow, doseId: string) {
  if (c.dose_entry_id === doseId || clinicalData(c).reference_dose_id === doseId) return "Tomada de referência";
  if (c.related_dose_ids?.includes(doseId)) return "Exposição no contexto do check-in";
  return "Coincidência de horário";
}

/** Caller supplies the active patient's already scoped workspace. All comparisons
 * use actual observations and their own timestamps; future records never enter. */
export function exposureReview(ws: Pick<Workspace,"doses"|"vitals"|"checkins">, doseId: string, hours: number, now: number) {
  const doses = eligibleReviewDoses(ws.doses, now);
  const dose = doses.find(d => d.id === doseId);
  if (!dose || ![2,6,12,24].includes(hours)) return null;
  const at = Date.parse(dose.at), from = at - hours*HOUR, through = Math.min(now, at + hours*HOUR);
  const inWindow = (date: string) => Date.parse(date) >= from && Date.parse(date) <= through;
  const byTime = (a: {at:string;id:string},b: {at:string;id:string}) => Date.parse(a.at)-Date.parse(b.at) || a.id.localeCompare(b.id);
  const vitals = ws.vitals.filter(v => !v.demo && inWindow(v.at)).sort(byTime);
  const checkins = ws.checkins.filter(c => inWindow(c.at)).sort(byTime);
  const concurrent = doses.filter(d => d.id!==doseId && inWindow(d.at)).sort(byTime);
  const readings = new Map<string, Measure>();
  function add(key: string,label: string,unit: string,reading: Reading) {
    if (!Number.isFinite(reading.value)) return;
    const measure = readings.get(key) ?? {label,unit};
    const t = Date.parse(reading.at);
    if (t < at) measure.before = reading;
    if (t > at && !measure.after) measure.after = reading;
    if (t !== at) readings.set(key,measure);
  }
  for (const v of vitals) {
    if (!["medido","observado","relatado"].includes(v.data_nature)) continue;
    for (const [key,label,unit] of measures) {
      const value = v[key];
      if (typeof value==="number") add(key,label,unit,{id:v.id,at:v.at,value,context:[v.data_nature,v.position?.replace(/_/g," ")].filter(Boolean).join(" · ")});
    }
  }
  for (const c of checkins) {
    // Version 2 stores both input scales in the same 0–100 convention.
    // Older imports retain their original scores in the observation list.
    if (clinicalData(c).form_version !== 2) continue;
    const savedQuestions = object(clinicalData(c).unified).questions;
    const captured = Array.isArray(savedQuestions) ? savedQuestions.map(object) : [];
    for (const [key,value] of Object.entries(object(c.scores))) {
      const q = captured.find(item=>item.key === key);
      const field = CLINICAL_SCORE_FIELDS[key];
      const label = typeof q?.label==="string" ? q.label : field?.label;
      const direction = q?.direction ?? field?.improvedWhen;
      if (!label || (direction!=="up" && direction!=="down")) continue;
      if (typeof value==="number" && value>=0 && value<=100) add([key,direction,label].join("|"),label,"/100",{id:c.id,at:c.at,value,context:referenceForCheckin(c,doseId)});
    }
  }
  return {dose,from,through,readings:[...readings.values()],checkins,vitals,concurrent};
}

export function vitalSummary(v: VitalRow) {
  return measures.flatMap(([key,label,unit]) => v[key] == null ? [] : [label+" "+v[key]+" "+unit]).join(" · ");
}
