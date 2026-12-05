import type { CurveProfile, MetaboliteProfile } from "./types";

export const PK_MODELS = {
  temporal_proxy: { label: "Proxy temporal simplificado", required: "Tmax e meia-vida por via/formulação", meaning: "Exposição relativa modelada; não concentração" },
  first_order: { label: "Absorção e eliminação de primeira ordem", required: "Ka (min⁻¹), Tmax, meia-vida e fonte do modelo", meaning: "Forma normalizada de Bateman; não concentração individual" },
} as const;

function firstOrderPeak(ka: number, ke: number) {
  return Math.abs(ka-ke) < 1e-9 ? 1/ke : Math.log(ka/ke)/(ka-ke);
}

export function modeledPeakMinutes(p: CurveProfile): number {
  if (p.model === "first_order" && p.absorptionRatePerMinute && p.halfLifeMin && p.halfLifeMax) {
    const lag = ((p.absorptionLagMin ?? 0) + (p.absorptionLagMax ?? p.absorptionLagMin ?? 0))/2;
    return lag + firstOrderPeak(p.absorptionRatePerMinute, Math.LN2/((p.halfLifeMin+p.halfLifeMax)/2));
  }
  return p.tmaxMin == null || p.tmaxMax == null ? NaN : (p.tmaxMin+p.tmaxMax)/2;
}

/** Visual framing for the ascent and early decline, in minutes from administration. */
export function pkRiseEndMinutes(profile: CurveProfile) {
  const peak = modeledPeakMinutes(profile);
  const halfLife = ((profile.halfLifeMin ?? 0) + (profile.halfLifeMax ?? 0)) / 2;
  return peak + Math.min(2 * halfLife, Math.max(2 * peak, 60));
}


export function firstOrderRelative(elapsed: number, ka: number, halfLife: number): number {
  if (elapsed < 0 || ka <= 0 || halfLife <= 0) return 0;
  const ke = Math.LN2 / halfLife;
  if (Math.abs(ka - ke) < 1e-9) return Math.E * ke * elapsed * Math.exp(-ke * elapsed);
  const peak = firstOrderPeak(ka, ke);
  const value = (Math.exp(-ke * elapsed) - Math.exp(-ka * elapsed)) / (Math.exp(-ke * peak) - Math.exp(-ka * peak));
  return Math.max(0, value);
}

export function metaboliteRelativeAt(m: MetaboliteProfile, elapsed: number): number | null {
  if (!m.modelEnabled || !m.active || !m.source.trim() || !m.modelProfileId || !m.halfLifeMin || !m.halfLifeMax || !m.formationHalfLifeMin || m.halfLifeMin <= 0 || m.halfLifeMax < m.halfLifeMin || m.formationHalfLifeMin <= 0 || (m.formationLagMin ?? 0) < 0) return null;
  return firstOrderRelative(elapsed - (m.formationLagMin ?? 0), Math.LN2 / m.formationHalfLifeMin, (m.halfLifeMin + m.halfLifeMax) / 2);
}

export function detailedPhase(p: CurveProfile, elapsed: number): string {
  if (elapsed < 0) return "ainda não administrada";
  if (p.tmaxMin == null || p.tmaxMax == null || p.halfLifeMin == null || p.halfLifeMax == null) return "dados insuficientes";
  if (elapsed < (p.absorptionLagMin ?? 0)) return "pré-absorção";
  if (elapsed < p.tmaxMin * 0.8) return "absorção / subida modelada";
  if (elapsed < p.tmaxMin) return "aproximação do pico";
  if (elapsed <= p.tmaxMax) return "janela de pico / Tmax";
  if (elapsed <= p.tmaxMax + p.halfLifeMax) return "declínio / eliminação";
  return "exposição residual modelada; sem eliminação completa inferida";
}
