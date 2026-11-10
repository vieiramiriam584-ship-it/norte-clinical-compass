import type { AppData, AnalysisConfidence, DoseLog, EvidenceQuality, Substance } from "./types";
import { buildTemporalInteractionFindings, estimateCurve, matchCurveProfile, relativeCurveAt, resolveLogSubstance, type CurveEstimate, type InteractionFinding } from "./curve-engine";
import { identifyExposure, normalizeIdentity, participantMatches } from "./substance-identity";
import { detailedPhase, metaboliteRelativeAt } from "./pk-models";
import { matchMultipleRule, mechanismContext, ruleDomain } from "./interaction-rules";
import { validateCurveProfile } from "./pharmacology-validation";

export type DetailedTemporalStatus = "sobreposição estimada" | "possível exposição residual" | "regra existente, situação temporal inconclusiva" | "sem sobreposição no modelo" | "dados insuficientes";
export interface AdvancedFinding extends InteractionFinding {
  temporalDetail: DetailedTemporalStatus;
  confidence: AnalysisConfidence;
  evidenceQuality: EvidenceQuality;
  domain: ReturnType<typeof ruleDomain>;
  mechanismNotes: string[];
  clinicalFactors: string[];
  metaboliteNotes: string[];
  missing: string[];
  detailedPhaseA: string;
  detailedPhaseB: string;
  repeatedDoseCountA: number;
  repeatedDoseCountB: number;
  relativeAAtB: number | null;
}

const MINUTE = 60_000;
export function logsInPeriod(logs: DoseLog[], days: number, now: number): DoseLog[] {
  return logs.filter((l) => !l.demo && (!Number.isFinite(Date.parse(l.at)) || (Date.parse(l.at) >= now - days * 86_400_000 && Date.parse(l.at) <= now)));
}

export function curveFailureReason(log: DoseLog, substances: Substance[], now = Date.now()): string | null {
  const identity = identifyExposure(log, substances);
  const s = identity.substance;
  if (!s) return identity.status === "ambiguous" ? "Identidade ambígua; revisão manual necessária" : "Substância não reconhecida";
  if (!Number.isFinite(Date.parse(log.at))) return "Horário ausente ou inválido; período não confirmado";
  if (Date.parse(log.at) > now) return "Administração futura; análise retrospectiva indisponível";
  if (!s.curveProfiles?.length) return "Perfil PK não cadastrado";
  if (!s.curveProfiles.some((p) => normalizeIdentity(p.route) === normalizeIdentity(log.route))) return "Via incompatível ou não informada";
  const p = matchCurveProfile(s, log);
  if (!p) return "Formulação/liberação incompatível ou não informada";
  if (validateCurveProfile(p).length) return `Parâmetros inválidos: ${validateCurveProfile(p).join(" ")}`;
  if ([p.tmaxMin, p.tmaxMax, p.halfLifeMin, p.halfLifeMax].some((v) => v == null)) return "Parâmetros PK insuficientes";
  return null;
}

export function accumulationAt(estimates: CurveEstimate[], atMs: number): Array<{ key: string; substance: Substance; profileId: string; value: number; count: number }> {
  const groups = new Map<string, { key: string; substance: Substance; profileId: string; value: number; count: number }>();
  for (const e of estimates) {
    if (!e.profile.superpositionValidated || !e.doseScaled || !e.profile.modelSource?.trim() || e.startMs > atMs) continue;
    const key = `${e.substance.id}:${e.profile.id}`;
    const group = groups.get(key) ?? { key, substance: e.substance, profileId: e.profile.id, value: 0, count: 0 };
    group.value += relativeCurveAt(e.profile, (atMs - e.startMs) / MINUTE, e.amplitude);
    group.count += 1;
    groups.set(key, group);
  }
  return [...groups.values()];
}

export function buildAdvancedFindings(data: AppData, days = 30, now = Date.now()): AdvancedFinding[] {
  const logs = logsInPeriod(data.logs, days, now);
  const countFor = (s: Substance) => logs.filter((l) => resolveLogSubstance(l, data.substances)?.id === s.id).length;
  return buildTemporalInteractionFindings(data, days, now).map((f) => {
    const a = estimateCurve(f.substanceA, f.logA, now);
    const b = estimateCurve(f.substanceB, f.logB, now);
    const atB = Date.parse(f.logB.at);
    const atA = Date.parse(f.logA.at);
    const missing = [
      ...(!f.logA.amount.trim() ? [`Quantidade de ${f.substanceA.name} ausente.`] : []),
      ...(!f.logB.amount.trim() ? [`Quantidade de ${f.substanceB.name} ausente.`] : []),
      ...(!Number.isFinite(atA) || !Number.isFinite(atB) ? ["Horário ausente/ inválido; inclusão no período não confirmada."] : []),
      ...(!a ? [`${f.substanceA.name}: ${curveFailureReason(f.logA, data.substances, now)}.`] : []),
      ...(!b ? [`${f.substanceB.name}: ${curveFailureReason(f.logB, data.substances, now)}.`] : []),
      ...(!f.rule.source.trim() && !(f.rule.references ?? []).some((r) => r.url || r.doi) ? ["Fonte verificável da regra não informada."] : []),
    ];
    const metaboliteNotes: string[] = [];
    let residual = f.phaseAAtB === "cauda PK residual modelada" && f.temporalStatus === "sobreposição estimada";
    for (const [s, e, at] of [[f.substanceA, a, atB], [f.substanceB, b, atA]] as const) for (const m of s.metabolites ?? []) {
      if (!m.active) continue;
      const value = e && m.modelProfileId === e.profile.id && Number.isFinite(at) ? metaboliteRelativeAt(m, (at - e.startMs) / MINUTE) : null;
      metaboliteNotes.push(`${s.name} → ${m.name}: ${value == null ? "atividade cadastrada; contribuição temporal não estimável" : `perfil independente normalizado ${value.toFixed(3)}; não concentração nem equivalência com o composto original`}. Fonte: ${m.source || "não informada"}.`);
      if (value != null && value > 0 && e && at > e.endMs) residual = true;
    }
    const clinicalFactors = Object.entries(data.clinicalContext ?? {}).filter(([k, v]) => k !== "tolerances" && typeof v === "string" && v.trim()).map(([k, v]) => `${k}: ${v}`);
    for (const t of data.clinicalContext?.tolerances ?? []) if (participantMatches(t.participant, f.substanceA, data.knowledgeTerms) || participantMatches(t.participant, f.substanceB, data.knowledgeTerms)) clinicalFactors.push(`Tolerância ${t.status}, ${t.type}, efeito ${t.effect || "não informado"}, registrada ${t.recordedAt || "sem data"}. Sem ajuste automático da gravidade.`);
    const temporalDetail: DetailedTemporalStatus = !a || !b ? (f.hasRule ? "regra existente, situação temporal inconclusiva" : "dados insuficientes") : residual ? "possível exposição residual" : f.temporalStatus === "sobreposição estimada" ? "sobreposição estimada" : "sem sobreposição no modelo";
    const hasSource = Boolean(f.rule.source.trim() || f.rule.references?.some((r) => r.url || r.doi));
    const evidenceQuality: EvidenceQuality = hasSource ? f.rule.evidenceQuality ?? "não identificada" : "não identificada";
    // Local proxy models are not validated individual predictions: never claim high confidence.
    const confidence: AnalysisConfidence = !a || !b || !f.hasRule ? "inconclusiva" : missing.length || !hasSource || f.rule.evidence === "nao_verificado" ? "baixa" : "moderada";
    return { ...f, temporalDetail, confidence, evidenceQuality, domain: ruleDomain(f.rule), mechanismNotes: mechanismContext(f.substanceA, f.substanceB), clinicalFactors, metaboliteNotes, missing,
      detailedPhaseA: a && Number.isFinite(atB) ? detailedPhase(a.profile, (atB - a.startMs) / MINUTE) : "dados insuficientes",
      detailedPhaseB: b && Number.isFinite(atA) ? detailedPhase(b.profile, (atA - b.startMs) / MINUTE) : "dados insuficientes",
      repeatedDoseCountA: countFor(f.substanceA), repeatedDoseCountB: countFor(f.substanceB),
      relativeAAtB: a && Number.isFinite(atB) ? relativeCurveAt(a.profile, (atB - a.startMs) / MINUTE, a.amplitude) : null };
  });
}

export interface FindingFilters { severity?: string; evidence?: string; domain?: string; temporal?: string; substance?: string; drugClass?: string; confidence?: string }
export function filterFindings(findings: AdvancedFinding[], filters: FindingFilters): AdvancedFinding[] {
  return findings.filter((f) => (!filters.severity || f.rule.severity === filters.severity) && (!filters.evidence || f.evidenceQuality === filters.evidence) && (!filters.domain || f.domain === filters.domain) && (!filters.temporal || f.temporalDetail === filters.temporal) && (!filters.substance || [f.substanceA.id, f.substanceB.id].includes(filters.substance)) && (!filters.drugClass || [f.substanceA.drugClass, f.substanceB.drugClass, ...f.substanceA.subclasses, ...f.substanceB.subclasses].includes(filters.drugClass)) && (!filters.confidence || f.confidence === filters.confidence));
}

export function groupFindings(findings: AdvancedFinding[]): Array<{ key: string; findings: AdvancedFinding[] }> {
  const groups = new Map<string, AdvancedFinding[]>();
  for (const f of findings) {
    const key = [f.substanceA.id, f.substanceB.id].sort().join(":");
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  return [...groups.entries()].map(([key, entries]) => ({ key, findings: entries }));
}

export function multipleFindings(data: AppData, days: number, now: number) {
  const logs = logsInPeriod(data.logs, days, now);
  const substances = data.substances.filter((s) => logs.some((l) => resolveLogSubstance(l, data.substances)?.id === s.id));
  return (data.interactionRules ?? []).flatMap((rule) => {
    const matched = matchMultipleRule(rule, substances, data);
    return matched ? [{ rule, substances: matched, logs: logs.filter((l) => matched.some((s) => resolveLogSubstance(l, data.substances)?.id === s.id)), temporal: "Ocorrência no período; coexposição conjunta não demonstrada automaticamente." }] : [];
  });
}

export function buildExposurePlot(estimates: CurveEstimate[], now: number) {
  if (!estimates.length) return [];
  const start = Math.min(...estimates.map((e) => e.startMs));
  const end = Math.min(now, Math.max(...estimates.map((e) => e.endMs)));
  const times = new Set<number>([start, end, ...estimates.flatMap((e) => [e.startMs, e.peakStartMs, e.peakEndMs]).filter((t) => t <= end)]);
  const step = Math.max(5 * MINUTE, Math.ceil((end - start) / 300));
  for (let t = start; t <= end; t += step) times.add(t);
  return [...times].sort((a, b) => a - b).map((timestamp) => {
    const row: Record<string, number> = { timestamp };
    for (const e of estimates) {
      row[e.log.id] = relativeCurveAt(e.profile, (timestamp - e.startMs) / MINUTE, e.amplitude);
      for (const m of e.substance.metabolites ?? []) {
        const v = m.modelProfileId === e.profile.id ? metaboliteRelativeAt(m, (timestamp - e.startMs) / MINUTE) : null;
        if (v != null) row[`met:${e.log.id}:${m.id}`] = v;
      }
    }
    for (const g of accumulationAt(estimates, timestamp)) row[`sum:${g.key}`] = g.value;
    return row;
  });
}