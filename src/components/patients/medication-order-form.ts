import type { PatientMedication } from "@/lib/db/medication-inventory";
import { emptyRegimen, interpretSig, type Regimen } from "@/lib/patients/regimen";
import type { TreatmentFormulationOption } from "@/lib/patients/treatment-inputs";
import { validTargets } from "@/lib/engine/treatment-checkin";

export type MedicationOrderDraft = {
  id: string; updated_at: string; patientId: string;
  substanceId: string; medicationName: string; formulationId: string;
  manualPresentation: boolean; formulation: string; route: string;
  sig: string; frequencyText: string; indication: string; source: string; notes: string;
  status: string; start: string; end: string; scheduleType: "" | "scheduled" | "as_needed";
  times: string; minIntervalHours: string; regimen: Regimen;
};

export function medicationOrderDraft(
  medication: PatientMedication | undefined, patientId: string, formulations: TreatmentFormulationOption[],
): MedicationOrderDraft {
  const prior = medication?.regimen ?? {};
  const exact = formulations.filter(f => f.substance_id === medication?.substance_id
    && f.label === medication?.formulation && f.route === medication?.route);
  const priorId = typeof prior.formulationId === "string" ? prior.formulationId : "";
  const explicit = priorId ? formulations.find(f => f.id === priorId && f.substance_id === medication?.substance_id) : undefined;
  const selected = priorId ? explicit : exact.length === 1 ? exact[0] : undefined;
  const regimen = {
    ...emptyRegimen, ...prior,
    strength: String(prior.strength ?? ""), amount: String(prior.amount ?? ""),
    unit: String(prior.unit ?? emptyRegimen.unit), dailyFrequency: String(prior.dailyFrequency ?? ""),
    time: String(prior.time ?? ""), tolerance: String(prior.tolerance ?? emptyRegimen.tolerance),
    diagnoses: Array.isArray(prior.diagnoses) ? prior.diagnoses.filter(d => typeof d === "string") : [],
    targets: validTargets(prior.targets),
    reviews: Array.isArray(prior.reviews) ? prior.reviews.filter(r => r && typeof r.at === "string" && typeof r.level === "string") : [],
  };
  return {
    id: medication?.id ?? "new:" + patientId, updated_at: medication?.updated_at ?? "",
    patientId: medication?.patient_id ?? patientId,
    substanceId: medication?.substance_id ?? "", medicationName: medication?.medication_name ?? "",
    formulationId: selected?.id ?? "", manualPresentation: Boolean(medication && !selected),
    formulation: medication?.formulation ?? "", route: medication?.route ?? "",
    sig: medication?.prescribed_dose ?? "", frequencyText: medication?.frequency ?? "", indication: medication?.indication ?? "",
    source: medication?.prescriber ?? "", notes: medication?.notes ?? "",
    status: medication?.status ?? "ativo", start: medication?.start_date ?? "", end: medication?.end_date ?? "",
    scheduleType: prior.scheduleType === "as_needed" ? "as_needed"
      : prior.scheduleType === "scheduled" || Boolean(regimen.dailyFrequency.trim()) ? "scheduled" : "",
    times: Array.isArray(prior.scheduledTimes) ? prior.scheduledTimes.filter(t => typeof t === "string").join(", ") : regimen.time,
    minIntervalHours: prior.minIntervalHours == null ? "" : String(prior.minIntervalHours),
    regimen,
  };
}

export function parseTreatmentTimes(text: string): { times: string[]; error: string | null } {
  const values = text.split(/[,;\s]+/).map(v => v.trim()).filter(Boolean);
  if (values.some(v => !/^([01]?\d|2[0-3]):[0-5]\d$/.test(v))) {
    return { times: [], error: "Informe horários em HH:MM, separados por vírgula (ex.: 08:00, 14:00, 22:00)." };
  }
  const times = values.map(value => value.padStart(5, "0")).sort();
  if (new Set(times).size !== times.length) return { times, error: "Há horários repetidos. Confira o esquema." };
  return { times, error: null };
}

export const regimenNumber = (value: string) => value.trim() ? Number(value.replace(",", ".")) : null;

export function medicationOrderErrors(draft: MedicationOrderDraft): string[] {
  const errors: string[] = [];
  const amount = regimenNumber(draft.regimen.amount), strength = regimenNumber(draft.regimen.strength);
  if (!draft.medicationName.trim()) errors.push("Informe o medicamento ou selecione sua ficha.");
  if (![amount, strength].every(n => n === null || Number.isFinite(n) && n > 0)) errors.push("Dose e quantidade por unidade devem ser positivas, ou ficar em branco quando desconhecidas.");
  if (amount !== null && !draft.regimen.unit.trim()) errors.push("Informe a unidade da dose.");
  if (!["ativo", "pausado", "encerrado"].includes(draft.status)) errors.push("Escolha o status do tratamento.");
  if (draft.start && draft.end && !draft.regimen.continuous && draft.end < draft.start) errors.push("O término precisa ocorrer após o início.");
  const frequency = regimenNumber(draft.regimen.dailyFrequency);
  const times = parseTreatmentTimes(draft.times);
  if (draft.scheduleType !== "as_needed") {
    if (frequency !== null && (!Number.isSafeInteger(frequency) || frequency < 1)) errors.push("A frequência fixa deve ser um número inteiro positivo.");
    if (times.error) errors.push(times.error);
    if (frequency !== null && times.times.length && times.times.length !== frequency) errors.push("O número de horários difere da frequência confirmada. Confira os dois campos.");
  }
  const interval = regimenNumber(draft.minIntervalHours);
  if (interval !== null && (!Number.isFinite(interval) || interval <= 0)) errors.push("O intervalo mínimo documentado deve ser positivo, em horas.");
  const read = interpretSig(draft.sig);
  if (!draft.regimen.variableDose && read.units !== null && amount !== null && strength !== null && Math.abs(read.units - amount / strength) > 0.0001) {
    errors.push("A quantidade de unidades na posologia difere da dose por tomada. Confira o texto e a apresentação.");
  }
  return errors;
}
