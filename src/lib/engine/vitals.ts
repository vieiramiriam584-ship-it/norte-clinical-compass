// Sinais vitais: validação, comparação ortostática e associação temporal com exposições.
// Nunca atribui diagnóstico; descreve diferenças e proximidade temporal.
import type { DoseRow, VitalRow } from "@/lib/db/workspace";

export interface VitalInput {
  sys: number | null; dia: number | null; hr: number | null; rr: number | null; spo2: number | null; temperature: number | null; glucose: number | null;
}

export function validateVitals(v: VitalInput): { errors: string[]; review: string[] } {
  const errors: string[] = [];
  const review: string[] = [];
  const any = Object.values(v).some((x) => x !== null && x !== undefined);
  if (!any) errors.push("Informe pelo menos uma medida.");
  if ((v.sys === null) !== (v.dia === null)) errors.push("Para pressão arterial, informe sistólica e diastólica juntas.");
  if (v.sys !== null && v.dia !== null && v.dia >= v.sys) errors.push("A diastólica precisa ser menor que a sistólica.");
  const range = (val: number | null, lo: number, hi: number, label: string) => {
    if (val !== null && (val < lo || val > hi)) errors.push(`${label} fora da faixa aceita (${lo}–${hi}).`);
  };
  range(v.sys, 30, 320, "Sistólica"); range(v.dia, 10, 250, "Diastólica"); range(v.hr, 15, 300, "FC");
  range(v.rr, 2, 80, "FR"); range(v.spo2, 40, 100, "SpO₂"); range(v.temperature, 25, 45, "Temperatura"); range(v.glucose, 10, 1000, "Glicemia");
  if (v.sys !== null && v.dia !== null && (v.sys >= 180 || v.dia >= 120)) review.push("Pressão em faixa muito elevada: se houver sintomas (dor no peito, falta de ar, déficit neurológico, confusão), procure atendimento de emergência.");
  if (v.sys !== null && v.sys < 90) review.push("Sistólica abaixo de 90 mmHg: confira a medida e os sintomas associados.");
  if (v.spo2 !== null && v.spo2 < 92) review.push("SpO₂ abaixo de 92%: confira a medida; se houver falta de ar, procure atendimento.");
  if (v.hr !== null && (v.hr < 50 || v.hr > 120)) review.push("FC fora da faixa habitual de repouso; confira e registre o contexto.");
  return { errors, review };
}

export interface OrthostaticComparison {
  baseline: VitalRow; step: VitalRow; deltaSys: number | null; deltaDia: number | null; deltaHr: number | null; minutes: number;
}

/** Compara cada medição da série com a primeira (referência), mostrando diferenças e horários. */
export function compareOrthostatic(series: VitalRow[]): OrthostaticComparison[] {
  const sorted = [...series].sort((a, b) => (a.orthostatic_step ?? 0) - (b.orthostatic_step ?? 0) || Date.parse(a.at) - Date.parse(b.at));
  const base = sorted[0];
  if (!base) return [];
  return sorted.slice(1).map((s) => ({
    baseline: base, step: s,
    deltaSys: s.sys != null && base.sys != null ? s.sys - base.sys : null,
    deltaDia: s.dia != null && base.dia != null ? s.dia - base.dia : null,
    deltaHr: s.hr != null && base.hr != null ? s.hr - base.hr : null,
    minutes: Math.round((Date.parse(s.at) - Date.parse(base.at)) / 60000),
  }));
}

/** Exposições registradas antes da medição dentro da janela informada (horas). */
export function exposuresBefore(vital: VitalRow, doses: DoseRow[], hours = 12) {
  const t = Date.parse(vital.at);
  return doses
    .filter((d) => !d.archived)
    .map((d) => ({ dose: d, minutes: Math.round((t - Date.parse(d.at)) / 60000) }))
    .filter((x) => x.minutes >= 0 && x.minutes <= hours * 60)
    .sort((a, b) => a.minutes - b.minutes);
}
