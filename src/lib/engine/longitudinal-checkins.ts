/** Evolution is descriptive: longitudinal associations cannot establish medication causality. */
export interface CheckinLike {
  id: string; at: string; kind: string; notes: string; scores: unknown; sleep: unknown;
}
export interface SymptomTrend {
  key: string; label: string; baseline: number; current: number; delta: number;
  direction: "melhora" | "piora" | "estável";
  comparison: string; sourceIds: string[]; caveat: string;
}
export interface ClinicianMedicationObservation {
  checkinId: string; at: string; medicationId: string; medicationName: string;
  impression: string; symptom: string; onset: string; clinicianNote: string;
  statement: string;
}
const FIELDS: Record<string, { label: string; improvedWhen: "up" | "down" }> = {
  humor: { label: "Humor", improvedWhen: "up" },
  ansiedade: { label: "Ansiedade", improvedWhen: "down" },
  energia: { label: "Energia", improvedWhen: "up" },
  motivacao: { label: "Motivação", improvedWhen: "up" },
  foco: { label: "Foco / atenção", improvedWhen: "up" },
  funcionamento: { label: "Funcionamento", improvedWhen: "up" },
  qualidade_sono: { label: "Qualidade subjetiva do sono", improvedWhen: "up" },
  sonolencia: { label: "Sonolência", improvedWhen: "down" },
  irritabilidade: { label: "Irritabilidade", improvedWhen: "down" },
  dissociacao: { label: "Sintomas dissociativos", improvedWhen: "down" },
  insonia: { label: "Sintomas de insônia", improvedWhen: "down" },
  desejo_uso: { label: "Fissura / desejo de uso", improvedWhen: "down" },
};
export const CLINICAL_SCORE_FIELDS = FIELDS;
const object = (x: unknown): Record<string, unknown> =>
  x && typeof x === "object" && !Array.isArray(x) ? x as Record<string, unknown> : {};
const validDate = (s: string) => Number.isFinite(Date.parse(s));
const score = (o: unknown, key: string): number | null => {
  const value = object(o)[key];
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
};
const sleepHours = (o: unknown): number | null => {
  const v = object(o).hours;
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 24 ? v : null;
};
const round = (x: number) => Math.round(x * 10) / 10;

export function summarizeClinicalTrends(checkins: CheckinLike[], reference = Date.now()): {
  baseline: CheckinLike | null; followups: CheckinLike[]; trends: SymptomTrend[]; limitations: string[];
} {
  const ordered = checkins.filter(c => validDate(c.at) && Date.parse(c.at) <= reference)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  // A documented waking baseline is preferred; if absent, do not fabricate one.
  const baseline = ordered.find(c => c.kind === "basal") ?? null;
  const followups = baseline
    ? ordered.filter(c => Date.parse(c.at) > Date.parse(baseline.at) && c.id !== baseline.id)
    : [];
  const recent = followups.slice(-7);
  const trends: SymptomTrend[] = [];
  if (baseline) {
    for (const [key, field] of Object.entries(FIELDS)) {
      const base = score(baseline.scores, key);
      const comparable = recent.filter(c => score(c.scores, key) !== null);
      if (base === null || !comparable.length) continue;
      const current = round(comparable.reduce((total, c) => total + (score(c.scores, key) ?? 0), 0) / comparable.length);
      const delta = round(current - base);
      const direction = Math.abs(delta) < 10 ? "estável" : (field.improvedWhen === "up" ? delta > 0 : delta < 0) ? "melhora" : "piora";
      trends.push({
        key, label: field.label, baseline: base, current, delta, direction,
        comparison: `Comparação com linha basal de ${new Date(baseline.at).toLocaleDateString("pt-BR")}; média de ${comparable.length} registro(s) posteriores.`,
        sourceIds: [baseline.id, ...comparable.map(c => c.id)],
        caveat: comparable.length < 2
          ? "Apenas uma observação posterior: variação preliminar, não tendência clínica confirmada."
          : "Escala autorrelatada sem diferença clinicamente importante validada; 10 pontos é limiar visual, não diagnóstico.",
      });
    }
    const baseHours = sleepHours(baseline.sleep);
    const comparable = recent.filter(c => sleepHours(c.sleep) != null);
    if (baseHours != null && comparable.length) {
      const current = round(comparable.reduce((n, c) => n + (sleepHours(c.sleep) ?? 0), 0) / comparable.length);
      const delta = round(current - baseHours);
      trends.push({
        key: "horas_sono", label: "Duração do sono", baseline: baseHours, current, delta,
        direction: "estável", comparison: "Horas de sono: comparação descritiva (mais horas nem sempre é melhora).",
        sourceIds: [baseline.id, ...comparable.map(c => c.id)],
        caveat: "Interpretar junto a regularidade, sonolência, privação e percepção de sono reparador. Valores não representam arquitetura do sono.",
      });
    }
  }
  return {
    baseline, followups, trends,
    limitations: [
      ...(!baseline ? ["Sem check-in basal: tendência relativa à linha de base não calculada."] : []),
      ...(baseline && !recent.length ? ["Sem check-ins posteriores ao basal para comparação."] : []),
      "Variação temporal não estabelece causalidade, eficácia, segurança individual nem diagnóstico.",
    ],
  };
}

export function clinicianMedicationObservations(checkins: CheckinLike[]): ClinicianMedicationObservation[] {
  const observations: ClinicianMedicationObservation[] = [];
  for (const checkin of checkins) {
    const clinical = object(object(checkin.sleep).clinical);
    const medications = Array.isArray(clinical.medications) ? clinical.medications : [];
    for (const item of medications) {
      const med = object(item);
      const medicationId = String(med.medicationId ?? "").trim();
      const medicationName = String(med.medicationName ?? "").trim();
      const symptom = String(med.symptom ?? "").trim();
      const impression = String(med.impression ?? "indeterminado");
      const onset = String(med.onset ?? "");
      const clinicianNote = String(med.note ?? "");
      if (!medicationId || !medicationName || (!symptom && !clinicianNote)) continue;
      observations.push({
        checkinId: checkin.id, at: checkin.at, medicationId, medicationName, symptom, impression, onset, clinicianNote,
        statement: `Avaliação clínica registrada: ${medicationName} — ${symptom || "observação clínica"} (${impression}).`,
      });
    }
  }
  return observations.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
