import type { Workspace } from "@/lib/db/workspace";
import type { CurveProfile, DoseLog, Substance } from "@/lib/pharma/types";
import { estimateCurve, matchCurveProfile, phaseAt, quantitativeProfileReason, type CurveEstimate, type CurvePhase } from "@/lib/pharma/curve-engine";
import { canonicalExposureRoute } from "@/lib/pharma/dose-selection";
import { pdValueAt, type PdModel } from "./curves";
import { communityTimelineSource, effectPhase, referenceWindows, temporalProxy } from "./effect-window";

const MIN = 60_000;
export interface TimeInterval { startMs: number; endMs: number; uncertain?: boolean }
export interface WindowEvidence { intervals: TimeInterval[]; complete: boolean; limitations: string[] }
export interface TemporalOverlap {
  status: "sobreposição estimada" | "sem sobreposição estimada" | "inconclusiva";
  intervals: TimeInterval[];
  /** Null means that the available timing does not establish presence/absence at this instant. */
  activeAtReference: boolean | null;
  limitations: string[];
}
export interface EffectTiming {
  label: string; phase: string; source: string;
  basis: "perfil_pd" | "modelo_de_fases" | "referencia_temporal";
  onsetRangeMs: [number, number]; endRangeMs: [number, number] | null; residualEndMs: number | null;
}
export interface ExposureTiming {
  atMs: number; elapsedMin: number; pkPhase: CurvePhase;
  pkBasis: "modelo_quantitativo" | "aproximacao_temporal" | "indisponivel";
  pkWindow: TimeInterval | null; effectPhases: EffectTiming[];
}
export interface ModeledEffect {
  effect: string; valueAtReference: number | null; referenceIntensity: number | null;
  phase: string; source: string; qualitativeOnly: boolean; limitations: string[];
}
export interface ExposureTimingState {
  timing: ExposureTiming; modeledEffects: ModeledEffect[];
  candidate: CurveEstimate | null; estimate: CurveEstimate | null;
  pk: WindowEvidence; effect: WindowEvidence; pkResidual: WindowEvidence; effectResidual: WindowEvidence;
  limitations: string[];
}

const distinct = (items: string[]) => [...new Set(items.filter(Boolean))];
const emptyEvidence = (reason: string): WindowEvidence => ({ intervals: [], complete: false, limitations: [reason] });

/** Union preserves gaps: a morning and an evening overlap never become an all-day window. */
export function mergeTimeIntervals(intervals: TimeInterval[]): TimeInterval[] {
  const sorted = intervals.filter(i => Number.isFinite(i.startMs) && Number.isFinite(i.endMs) && i.endMs > i.startMs)
    .map(i => ({ ...i })).sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const merged: TimeInterval[] = [];
  for (const current of sorted) {
    const last = merged.at(-1);
    if (last && current.startMs <= last.endMs && Boolean(last.uncertain) === Boolean(current.uncertain)) last.endMs = Math.max(last.endMs, current.endMs);
    else merged.push(current);
  }
  return merged;
}

function summarizeOverlap(intervals: TimeInterval[], complete: boolean, limitations: string[], referenceTime: number): TemporalOverlap {
  const merged = mergeTimeIntervals(intervals);
  const active = merged.filter(i => i.startMs <= referenceTime && referenceTime < i.endMs);
  return {
    status: merged.length ? "sobreposição estimada" : complete ? "sem sobreposição estimada" : "inconclusiva",
    intervals: merged,
    activeAtReference: active.some(i => !i.uncertain) ? true : active.length || !complete ? null : false,
    limitations: distinct(limitations),
  };
}

export function overlapWindows(a: WindowEvidence, b: WindowEvidence, referenceTime: number): TemporalOverlap {
  const intervals: TimeInterval[] = [];
  for (const x of a.intervals) for (const y of b.intervals) {
    const startMs = Math.max(x.startMs, y.startMs), endMs = Math.min(x.endMs, y.endMs);
    if (endMs > startMs) intervals.push({ startMs, endMs, ...(x.uncertain || y.uncertain ? { uncertain: true } : {}) });
  }
  return summarizeOverlap(intervals, a.complete && b.complete, [...a.limitations, ...b.limitations], referenceTime);
}

export function combineOverlaps(items: TemporalOverlap[], referenceTime: number): TemporalOverlap {
  const intervals = items.flatMap(i => i.intervals);
  const complete = items.length > 0 && items.every(i => i.status !== "inconclusiva" && i.activeAtReference !== null);
  const summary = summarizeOverlap(intervals, complete, items.flatMap(i => i.limitations), referenceTime);
  // An inconclusive sibling must not erase a positively modeled overlap at the reference instant.
  if (items.some(i => i.activeAtReference === true)) summary.activeAtReference = true;
  return summary;
}

function modelPhase(model: PdModel, elapsedMin: number): string {
  if (elapsedMin < model.onset) return "antes do início do efeito modelado";
  if (elapsedMin < model.comeUpEnd) return "subida do efeito modelado";
  if (elapsedMin <= model.peakEnd) return "pico/platô do efeito modelado";
  if (elapsedMin <= model.offsetEnd) return "declínio do efeito modelado";
  if (model.residualEnd != null && elapsedMin <= model.residualEnd) return "efeitos residuais: magnitude não documentada";
  return model.residualEnd == null ? "após o efeito principal; resíduos indeterminados" : "após a janela de efeito documentada";
}

function validModel(model: PdModel): boolean {
  return [model.startMs, model.onset, model.comeUpEnd, model.peakEnd, model.offsetEnd, model.intensity].every(Number.isFinite)
    && model.onset >= 0 && model.comeUpEnd >= model.onset && model.peakEnd >= model.comeUpEnd && model.offsetEnd > model.peakEnd
    && model.intensity >= 0 && model.intensity <= 100
    && (model.residualEnd == null || Number.isFinite(model.residualEnd) && model.residualEnd >= model.offsetEnd);
}

function intervalRange(profile: CurveProfile, side: "Min" | "Max"): number | null {
  const values = [profile[`effectOnset${side}`], profile[`comeUpDuration${side}`], profile[`peakDuration${side}`], profile[`offsetDuration${side}`]];
  if (values.some(x => x == null || !Number.isFinite(x) || x < 0)) return null;
  return (values as number[]).reduce((a, b) => a + b, 0) + (profile[`plateauDuration${side}`] ?? 0);
}

/** Builds one cached, route-specific timeline per administration; never uses illustrative curves. */
export function buildExposureTiming(ws: Workspace, log: DoseLog, substance: Substance, models: PdModel[], referenceTime: number): ExposureTimingState {
  const atMs = Date.parse(log.at), elapsedMin = (referenceTime - atMs) / MIN;
  const profile = matchCurveProfile(substance, log);
  const candidate = estimateCurve(substance, log, referenceTime);
  const estimate = candidate && !quantitativeProfileReason(candidate.profile) ? candidate : null;
  const proxy = candidate && temporalProxy(candidate.profile);
  const pkWindow = estimate ? { startMs: atMs + (estimate.profile.absorptionLagMin ?? 0) * MIN, endMs: estimate.endMs } : null;
  const pkLimitation = "Janela PK computacional até Tmax máximo + 4 meias-vidas; não é eliminação completa, duração terapêutica ou limiar de segurança.";
  const pk = pkWindow ? { intervals: [pkWindow], complete: true, limitations: [pkLimitation] } : emptyEvidence("Sem modelo PK quantitativo validado para esta via/apresentação; Tmax/t½ isolados não identificam a curva.");
  const pkResidual = estimate ? {
    intervals: [{ startMs: atMs + (estimate.profile.tmaxMax! + estimate.profile.halfLifeMax!) * MIN, endMs: estimate.endMs }],
    complete: true, limitations: [pkLimitation, "Cauda PK residual não comprova efeito clínico residual."],
  } : emptyEvidence("Cauda PK não estimável para esta administração.");
  const effectPhases: EffectTiming[] = [], modeledEffects: ModeledEffect[] = [], effectIntervals: TimeInterval[] = [], residualIntervals: TimeInterval[] = [];
  const limitations: string[] = [], effectLimitations: string[] = [], residualLimitations: string[] = [];
  let effectComplete = true, residualComplete = true;
  const routes = new Set((substance.curveProfiles ?? []).map(p => canonicalExposureRoute(p.route)).filter(Boolean));
  const unambiguousGlobalPd = routes.size === 1 && substance.curveProfiles?.length === 1;
  if (!unambiguousGlobalPd && ws.pdProfiles.some(p => p.substance_id === substance.id && !p.curve_profile_id)) {
    limitations.push("Perfis PD gerais sem vínculo inequívoco com via/apresentação não definem intensidade nem cronologia de efeitos nesta exposição.");
  }
  for (const model of models) {
    const specific = ws.pdProfiles.find(p => p.substance_id === substance.id && p.effect_name === model.effect && p.curve_profile_id === profile?.id);
    const routeSpecific = profile && (model.kind === "modelo_de_fases" ? model.source.trim() === profile.effectTimelineSource?.trim() : Boolean(specific) || unambiguousGlobalPd);
    const oralOnlyMethylphenidateSource = canonicalExposureRoute(log.route) === "intranasal" && /metilfenidat|methylphenidat/i.test(substance.name + " " + substance.generic)
      && /dailymed|medicines\.org\.uk|accessdata\.fda\.gov/i.test(model.source);
    if (!routeSpecific || oralOnlyMethylphenidateSource || communityTimelineSource(model.source) || !model.source?.trim() || !validModel(model)) {
      limitations.push(`Efeito ${model.effect}: faltam fases válidas, fonte ou vínculo inequívoco com via/apresentação; cronologia excluída da avaliação.`);
      continue;
    }
    const qualitativeOnly = model.key.startsWith("phase:");
    let onsetRange: [number, number] = [model.onset, model.onset], endRange: [number, number] = [model.offsetEnd, model.offsetEnd];
    if (model.kind === "modelo_de_fases" && profile) {
      const min = intervalRange(profile, "Min"), max = intervalRange(profile, "Max");
      if (profile.effectOnsetMin != null && profile.effectOnsetMax != null) onsetRange = [profile.effectOnsetMin, profile.effectOnsetMax];
      if (min != null && max != null) endRange = [min, max];
    }
    const uncertain = onsetRange[0] !== onsetRange[1] || endRange[0] !== endRange[1];
    const phase = modelPhase(model, elapsedMin);
    effectPhases.push({ label: model.effect, phase, source: model.source, basis: model.kind,
      onsetRangeMs: [atMs + onsetRange[0] * MIN, atMs + onsetRange[1] * MIN],
      endRangeMs: [atMs + endRange[0] * MIN, atMs + endRange[1] * MIN], residualEndMs: model.residualEnd == null ? null : atMs + model.residualEnd * MIN });
    effectIntervals.push({ startMs: atMs + onsetRange[0] * MIN, endMs: atMs + endRange[1] * MIN, ...(uncertain ? { uncertain: true } : {}) });
    if (uncertain) effectLimitations.push("Sobreposição de faixas temporais indica possibilidade; não confirma presença contínua nem resposta individual.");
    if (model.residualEnd == null) residualComplete = false;
    else if (model.residualEnd > model.offsetEnd) residualIntervals.push({ startMs: atMs + model.offsetEnd * MIN, endMs: atMs + model.residualEnd * MIN, uncertain: true });
    const afterMain = elapsedMin > model.offsetEnd;
    modeledEffects.push({ effect: model.effect, valueAtReference: qualitativeOnly || afterMain ? null : pdValueAt(model, referenceTime),
      referenceIntensity: qualitativeOnly ? null : model.intensity, phase, source: model.source, qualitativeOnly,
      limitations: distinct([...model.notes, "A intensidade de referência não é ajustada por dose ou tolerância sem modelo exposição–resposta validado.",
        ...(afterMain ? ["Fim da curva principal não significa ausência de efeitos residuais; magnitude residual não estimada."] : [])]) });
  }
  // Explicit zero is data, not a missing score. It must not inherit a positive substance-wide potential.
  for (const pd of ws.pdProfiles.filter(p => p.substance_id === substance.id && p.peak_intensity === 0 && profile &&
    (p.curve_profile_id === profile.id || !p.curve_profile_id && unambiguousGlobalPd))) {
    if (modeledEffects.some(m => m.effect === pd.effect_name)) continue;
    modeledEffects.push({ effect: pd.effect_name, valueAtReference: null, referenceIntensity: 0, phase: "potencial registrado como 0/100; resposta individual não inferida",
      source: pd.source_text, qualitativeOnly: false, limitations: ["Zero explícito na ficha da apresentação; não demonstra ausência de resposta individual e não foi substituído pelo potencial geral da substância."] });
  }
  // Qualitative knowledge contextualizes effects without manufacturing a time window or a score.
  const effectName = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const modeledNames = new Set(modeledEffects.map(m => effectName(m.effect)));
  for (const reference of substance.qualitativeEffects ?? []) {
    if (reference.routes?.length && !reference.routes.some(route => canonicalExposureRoute(route) === canonicalExposureRoute(log.route))) continue;
    if (modeledNames.has(effectName(reference.name))) continue;
    modeledEffects.push({ effect: reference.name, valueAtReference: null, referenceIntensity: reference.intensity,
      phase: "referência qualitativa; presença no horário não estimada", source: reference.source, qualitativeOnly: true,
      limitations: distinct([
        `${reference.domain} · ${reference.direction} · ${reference.role}`, reference.mechanism, reference.evidence,
        reference.temporal, reference.doseRelation, reference.routeContext, reference.limitations,
        substance.qualitativeEffectOrigin === "referencia_embutida" ? "Referência curada embutida; ainda não salva na ficha pessoal." : "Referência da ficha pessoal; não é relato de resposta observada.",
      ]),
    });
  }
  // Reference ranges may contextualize timing, but discrete study assessments and drawings are not continuous effect windows.
  for (const window of referenceWindows(log, substance).filter(w => !w.schematic && w.evidence !== "community" && !communityTimelineSource(w.source))) {
    const onset = window.onsetRange ?? [window.onset, window.onset];
    const end = window.endRange ?? (window.end == null ? null : [window.end, window.end]);
    effectPhases.push({ label: window.label, phase: effectPhase(window, elapsedMin), source: window.source, basis: "referencia_temporal",
      onsetRangeMs: [atMs + onset[0] * MIN, atMs + onset[1] * MIN], endRangeMs: end ? [atMs + end[0] * MIN, atMs + end[1] * MIN] : null, residualEndMs: null });
    if (end && !window.observedAt?.length) effectIntervals.push({ startMs: atMs + onset[0] * MIN, endMs: atMs + end[1] * MIN, uncertain: true });
    else effectComplete = false;
    effectLimitations.push(window.detail, "Faixas de referência não medem a resposta individual nem a intensidade no horário analisado.");
    residualComplete = false;
  }
  const effect = effectIntervals.length ? { intervals: mergeTimeIntervals(effectIntervals), complete: effectComplete, limitations: distinct(effectLimitations) }
    : emptyEvidence("Sem janela contínua de efeito documentada para esta via/apresentação; pontos de estudo e curvas demonstrativas não definem duração individual.");
  residualLimitations.push("Resíduos de efeito dependem de cronologia documentada; não são deduzidos da meia-vida plasmática e sua magnitude não foi quantificada.");
  const effectResidual: WindowEvidence = { intervals: mergeTimeIntervals(residualIntervals), complete: residualComplete && effectPhases.length > 0, limitations: residualLimitations };
  return { timing: { atMs, elapsedMin, pkPhase: candidate && (estimate || proxy) ? phaseAt(candidate.profile, elapsedMin) : "não estimável",
    pkBasis: estimate ? "modelo_quantitativo" : proxy ? "aproximacao_temporal" : "indisponivel", pkWindow, effectPhases },
    modeledEffects, candidate, estimate, pk, effect, pkResidual, effectResidual, limitations };
}

function includingResidual(effect: WindowEvidence, residual: WindowEvidence): WindowEvidence {
  return { intervals: mergeTimeIntervals([...effect.intervals, ...residual.intervals]), complete: effect.complete && residual.complete, limitations: distinct([...effect.limitations, ...residual.limitations]) };
}

export function administrationOverlap(a: ExposureTimingState, b: ExposureTimingState, referenceTime: number) {
  const pk = overlapWindows(a.pk, b.pk, referenceTime), effect = overlapWindows(a.effect, b.effect, referenceTime);
  const residualPk = combineOverlaps([overlapWindows(a.pkResidual, b.pk, referenceTime), overlapWindows(a.pk, b.pkResidual, referenceTime)], referenceTime);
  const residualEffect = combineOverlaps([
    overlapWindows(a.effectResidual, includingResidual(b.effect, b.effectResidual), referenceTime),
    overlapWindows(includingResidual(a.effect, a.effectResidual), b.effectResidual, referenceTime),
  ], referenceTime);
  return { pk, effect, residual: { ...combineOverlaps([residualPk, residualEffect], referenceTime), pk: residualPk, effect: residualEffect } };
}
