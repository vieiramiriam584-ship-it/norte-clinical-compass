import type { ClinicalContext, CurveProfile, DoseLog, ScientificParameter, Substance } from "./types";

export function parseNonnegative(value: string): number | null {
  const text = value.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function validateCurveProfile(p: CurveProfile): string[] {
  const errors: string[] = [];
  const pairs = [
    ["Tmax", p.tmaxMin, p.tmaxMax], ["Meia-vida", p.halfLifeMin, p.halfLifeMax],
    ["Lag", p.absorptionLagMin, p.absorptionLagMax], ["Início", p.effectOnsetMin, p.effectOnsetMax],
    ["Duração", p.effectDurationMin, p.effectDurationMax], ["Come-up", p.comeUpDurationMin, p.comeUpDurationMax],
    ["Pico subjetivo", p.peakDurationMin, p.peakDurationMax], ["Platô", p.plateauDurationMin, p.plateauDurationMax],
    ["Offset", p.offsetDurationMin, p.offsetDurationMax], ["After-effects", p.afterEffectsMin, p.afterEffectsMax],
    ["Duração total", p.subjectiveTotalMin, p.subjectiveTotalMax],
    ["Steady state", p.steadyStateMin, p.steadyStateMax],
    ["Faixa de dose", p.doseRangeMin, p.doseRangeMax]
  ] as const;
  for (const [label, min, max] of pairs) {
    if ([min, max].some((v) => v != null && (!Number.isFinite(v) || v < 0 || ((label === "Meia-vida" || label === "Tmax" || label === "Steady state") && v === 0)))) errors.push(`${label}: valores devem ser finitos e ${label === "Meia-vida" || label === "Tmax" ? "positivos" : "não negativos"}.`);
    if (min != null && max != null && min > max) errors.push(`${label}: mínimo maior que máximo.`);
  }
  if (p.absorptionLagMax != null && p.tmaxMin != null && p.absorptionLagMax >= p.tmaxMin) errors.push("Lag deve preceder Tmax.");
  if (p.referenceDose != null && (!Number.isFinite(p.referenceDose) || p.referenceDose <= 0)) errors.push("Dose de referência deve ser positiva.");
  if (p.model === "first_order" && (!p.absorptionRatePerMinute || !Number.isFinite(p.absorptionRatePerMinute) || p.absorptionRatePerMinute <= 0 || !p.modelSource?.trim())) errors.push("Primeira ordem exige Ka positiva (min⁻¹) e fonte do modelo.");
  if (p.superpositionValidated && (p.doseScaling !== "proportional_in_range" || !p.modelSource?.trim())) errors.push("Superposição exige proporcionalidade documentada e fonte.");
  return errors;
}

export function validateScientificParameter(p: ScientificParameter): string[] {
  if (!p.numeric || !p.value.trim()) return [];
  const value = parseNonnegative(p.value);
  if (value === null) return [`${p.name || "Parâmetro"}: informe número não negativo, usando ponto ou vírgula decimal.`];
  if (p.unit.trim() === "%" && value > 100) return [`${p.name}: percentual deve estar entre 0 e 100.`];
  if (/meia.vida|clearance|\bka\b|tmax/i.test(p.name) && value === 0) return [`${p.name}: valor deve ser positivo.`];
  return [];
}

export function validateSubstanceParameters(s: Substance): string[] {
  return [
    ...(s.curveProfiles ?? []).flatMap((p) => validateCurveProfile(p).map((e) => `${p.label || "Perfil"}: ${e}`)),
    ...(s.scientificParameters ?? []).flatMap(validateScientificParameter),
    ...s.pk.flatMap((p) => p.min != null && p.max != null && p.min > p.max ? [`${p.label}: mínimo maior que máximo.`] : [p.min, p.max].some((v) => v != null && (!Number.isFinite(v) || v < 0)) ? [`${p.label}: tempo inválido.`] : []),
    ...(s.metabolites ?? []).flatMap((m) => {
      if (!m.modelEnabled) return [];
      const valid = m.active && m.source.trim() && m.modelProfileId && (s.curveProfiles ?? []).some((p) => p.id === m.modelProfileId) && m.halfLifeMin != null && m.halfLifeMax != null && m.halfLifeMin > 0 && m.halfLifeMax >= m.halfLifeMin && m.formationHalfLifeMin != null && m.formationHalfLifeMin > 0 && [m.halfLifeMin, m.halfLifeMax, m.formationHalfLifeMin, m.formationLagMin ?? 0].every((v) => Number.isFinite(v) && v >= 0);
      return valid ? [] : [`${m.name || "Metabólito"}: modelo exige atividade, perfil, fonte, meias-vidas positivas e lag válido.`];
    }),
  ];
}

export function validateExposure(log: DoseLog): string[] {
  const errors: string[] = [];
  if (!log.substanceName.trim()) errors.push("Informe a substância.");
  if (!Number.isFinite(Date.parse(log.at))) errors.push("Informe data e horário válidos.");
  if (log.amount.trim() && (parseNonnegative(log.amount) === null || parseNonnegative(log.amount) === 0)) errors.push("Quantidade deve ser positiva ou permanecer vazia quando desconhecida.");
  if (log.amount.trim() && !log.unit.trim()) errors.push("Informe a unidade da quantidade.");
  return errors;
}

export function validateClinicalContext(c: ClinicalContext): string[] {
  const errors: string[] = [];
  if (c.age?.trim() && parseNonnegative(c.age) === null) errors.push("Idade deve ser não negativa.");
  if (c.weightKg?.trim() && (parseNonnegative(c.weightKg) === null || parseNonnegative(c.weightKg) === 0)) errors.push("Peso deve ser positivo.");
  return errors;
}