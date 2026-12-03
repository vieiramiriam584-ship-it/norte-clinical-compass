const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/** Review filters selected by the clinician; these are not diagnostic cut-offs. */
export interface ClinicalPreferences {
  lookbackHours: number;
  effectReferenceThreshold: number;
  anxietyMin: number;
  lowEnergyMax: number;
  sleepHoursMax: number;
  sleepQualityMax: number;
  sleepLatencyMin: number;
  stimulantSleepHours: number;
  stimulantAnxietyHours: number;
  sedationHours: number;
  sleepEnabled: boolean;
  anxietyEnabled: boolean;
  sedationEnabled: boolean;
}

export const DEFAULT_CLINICAL_PREFERENCES: ClinicalPreferences = {
  lookbackHours: 24, effectReferenceThreshold: 40,
  anxietyMin: 70, lowEnergyMax: 25, sleepHoursMax: 6,
  sleepQualityMax: 35, sleepLatencyMin: 60,
  stimulantSleepHours: 24, stimulantAnxietyHours: 12, sedationHours: 24,
  sleepEnabled: true, anxietyEnabled: true, sedationEnabled: true,
};

export const CLINICAL_PREFERENCE_FIELDS: Array<{
  key: keyof Pick<ClinicalPreferences, "lookbackHours" | "effectReferenceThreshold" | "anxietyMin" | "lowEnergyMax" | "sleepHoursMax" | "sleepQualityMax" | "sleepLatencyMin" | "stimulantSleepHours" | "stimulantAnxietyHours" | "sedationHours">;
  label: string; min: number; max: number; step: number;
}> = [
  { key: "lookbackHours", label: "Janela inicial de revisão (h)", min: 1, max: 168, step: 1 },
  { key: "effectReferenceThreshold", label: "Intensidade de referência mínima para destacar convergências (0–100)", min: 0, max: 100, step: 1 },
  { key: "anxietyMin", label: "Ansiedade: revisar a partir de (0–100)", min: 0, max: 100, step: 1 },
  { key: "lowEnergyMax", label: "Energia: revisar até (0–100)", min: 0, max: 100, step: 1 },
  { key: "sleepHoursMax", label: "Sono: revisar duração abaixo de (h)", min: 0, max: 24, step: 0.25 },
  { key: "sleepQualityMax", label: "Qualidade do sono: revisar até (0–100)", min: 0, max: 100, step: 1 },
  { key: "sleepLatencyMin", label: "Latência do sono: revisar a partir de (min)", min: 0, max: 1440, step: 1 },
  { key: "stimulantSleepHours", label: "Busca de estimulantes antes da observação de sono (h)", min: 1, max: 168, step: 1 },
  { key: "stimulantAnxietyHours", label: "Busca de estimulantes antes da ansiedade (h)", min: 1, max: 168, step: 1 },
  { key: "sedationHours", label: "Busca de depressores antes da sonolência (h)", min: 1, max: 168, step: 1 },
];

export function parseClinicalPreferences(value: unknown): ClinicalPreferences {
  const saved = object(value), result = { ...DEFAULT_CLINICAL_PREFERENCES };
  for (const field of CLINICAL_PREFERENCE_FIELDS) {
    const n = saved[field.key];
    if (typeof n === "number" && Number.isFinite(n) && n >= field.min && n <= field.max) result[field.key] = n;
  }
  for (const key of ["sleepEnabled", "anxietyEnabled", "sedationEnabled"] as const) {
    if (typeof saved[key] === "boolean") result[key] = saved[key];
  }
  return result;
}

export function clinicalPreferences(settings: unknown, patientId: string): ClinicalPreferences {
  return parseClinicalPreferences(object(object(settings).clinicalAnalysisByPatient)[patientId]);
}

export function withClinicalPreferences(settings: unknown, patientId: string, next: ClinicalPreferences) {
  if (!patientId) throw new Error("Selecione o prontuário antes de salvar os critérios.");
  return { ...object(settings), clinicalAnalysisByPatient: {
    ...object(object(settings).clinicalAnalysisByPatient), [patientId]: { ...parseClinicalPreferences(next), version: 1 },
  } };
}
