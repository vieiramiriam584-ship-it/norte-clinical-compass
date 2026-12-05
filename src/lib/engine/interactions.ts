import { calculateProductExposure } from "./product-exposure";
import { buildPdModels, curveUnavailableReason } from "./curves";
// Motor contextual de interações: combina regras específicas cadastradas, tempo/exposição residual,
// perfis de efeito 0–100, tolerância, perfil clínico informado, sinais vitais e sintomas.
// Princípios: (1) gravidade vem só de regras com evidência específica; (2) interações com 3+
// substâncias só existem se houver regra explícita — nunca por soma de pares; (3) efeitos opostos
// nunca são tratados como neutralização de toxicidade; (4) associação temporal ≠ causalidade.
import type { AppData, DoseLog, Interaction, Substance } from "@/lib/pharma/types";
import { exposureMetadata, formatCocaineExposure } from "@/lib/pharma/cocaine-exposure";
import { relativeCurveAt, phaseAt, type CurvePhase } from "@/lib/pharma/curve-engine";
import { findPairRules, matchMultipleRule, mechanismContext } from "@/lib/pharma/interaction-rules";
import { EMERGENCY_SYMPTOMS, normalize, severityLabel, severityRank } from "@/lib/domain";
import type { RuleRow, SymptomRow, VitalRow, Workspace } from "@/lib/db/workspace";
import { mergeReferences, pairKey } from "./canonical";
import { canonicalExposureRoute } from "@/lib/pharma/dose-selection";
import { administrationOverlap, buildExposureTiming, combineOverlaps, type ExposureTiming, type ExposureTimingState, type ModeledEffect, type TemporalOverlap } from "./interaction-timing";

export const ENGINE_VERSION = "norte-interacoes-3.1";
const MIN = 60_000;
const MAX_ADMINISTRATION_DETAILS = 256;

export interface AssessmentInput {
  /** Registros reais do diário. */
  doseIds?: string[];
  /** Exposições hipotéticas (não salvas) para avaliação prévia. */
  hypothetical?: Array<{ substanceId: string; at: string; amount?: string; unit?: string; route?: string; formulation?: string }>;
  referenceTime?: number;
  /** Limite inferior explícito dos achados observados; não altera a seleção de exposições. */
  observationStartTime?: number;
  /** Filtro descritivo 0–100 para comparar fichas, nunca limiar de risco/eficácia. */
  effectReferenceThreshold?: number;
}

export interface ParticipantView {
  key: string; log: DoseLog; substance: Substance; hypothetical: boolean;
  productExposure?:string; pkDisplay?: string; clinicalDisplay?: string; phase: CurvePhase; residual: number | null; curveAvailable: boolean;
  doseText: string; doseFlags: string[]; repeatedIn24h: number;
  effects: Array<{ name: string; intensity: number; category: string; panel: string }>;
  tolerance: string[];
  timing: ExposureTiming; modeledEffects: ModeledEffect[];
}

export interface AdministrationPair {
  doseAId: string; doseBId: string; atA: string; atB: string; doseTextA: string; doseTextB: string;
  routeA: string; routeB: string;
  intervalMin: number;
  /** Positivo: B depois de A. Negativo: B antes de A. Sem arredondar minutos/segundos. */
  signedIntervalMin: number;
  pk: TemporalOverlap; effect: TemporalOverlap;
  residual: TemporalOverlap & { pk: TemporalOverlap; effect: TemporalOverlap };
  phasesAtReference: { a: ExposureTiming; b: ExposureTiming };
  limitations: string[];
}

export interface RuleView {
  id: string; severity: string; severityLabel: string; type: string; domain: string; mechanism: string; evidence: string;
  evidenceSummary?: string; evidenceQuality: string; possibleHarms: string; possibleBenefits: string; cardiovascular: string; respiratory: string;
  neurological: string; otherEffects: string; caution: string; doseRelation: string; timeRelation: string;
  routeFormulationRelation: string; nonNeutralization: string; clinicalRelevance: string; modifyingFactors: string;
  assessmentConduct: string; source: string; limitations: string; reviewStatus: string; specificity: "par" | "classe";
}

export interface PairFinding {
  /** IDs das substâncias (a < b na chave canônica). Uma única entrada por combinação, em qualquer ordem. */
  a: string; b: string; labelA: string; labelB: string;
  canonicalKey: string; exposuresA: string[]; exposuresB: string[];
  /** Regras de origem com gravidades diferentes → revisão necessária. */
  conflict: boolean; references: Array<Record<string, unknown>>;
  evidence: "especifica" | "mecanistica" | "insuficiente";
  rules: RuleView[];
  /** Compatibilidade: esta janela é exclusivamente PK; os intervalos preservam lacunas. */
  temporal: TemporalOverlap & { overlapStartMs: number | null; overlapEndMs: number | null; intervalMin: number; intervalMaxMin: number; administrationPairCount: number };
  administrations: AdministrationPair[]; omittedAdministrationPairs: number;
  effectTemporal: TemporalOverlap; residualTemporal: TemporalOverlap;
  additive: string[]; opposing: string[]; mechanisms: string[];
}

export interface GroupFinding { participants: string[]; label: string; rules: RuleView[]; statement: string }

/** Exposições repetidas da MESMA substância: série/acúmulo, nunca interação A+A. */
export interface RepeatedSeries {
  substanceId: string; substanceName: string; doseIds: string[]; count: number; firstAt: string; lastAt: string;
  intervalsMin: number[]; minIntervalMin: number | null; overlappingAdministrations: number; curveAvailable: boolean;
  maxIntervalMin: number | null; routes: string[];
  sequence: Array<{ doseId: string; at: string; doseText: string; route: string; intervalFromPreviousMin: number | null; timing: ExposureTiming }>;
  unknownAmounts: number; statement: string;
}

export interface AssessmentResult {
  engineVersion: string; referenceTime: number;
  participants: ParticipantView[]; pairs: PairFinding[]; groups: GroupFinding[]; repeated: RepeatedSeries[];
  maxSeverity: string; potentialRisks: string[]; observed: string[]; nonNeutralization: string[];
  contextFactors: string[]; emergency: string[]; limitations: string[];
  nearbyVitals: VitalRow[]; nearbySymptoms: SymptomRow[];
  effectReferenceThreshold: number;
}

const SEDATIVE = ["Sedação", "Sonolência", "Relaxamento", "Lentificação psicomotora", "Sedação excessiva", "Comprometimento cognitivo", "Confusão", "Amnésia", "Hipotensão", "Tendência à bradicardia"];
const OPPOSITES: Array<[string[], string[], string]> = [
  [["Sedação", "Sonolência", "Sedação excessiva"], ["Estimulação", "Alerta"], "sedação × estimulação"],
  [["Tendência à bradicardia", "Bradicardia"], ["Tendência à taquicardia", "Taquicardia"], "bradicardia × taquicardia"],
  [["Hipotensão"], ["Hipertensão"], "hipotensão × hipertensão"],
  [["Vasodilatação"], ["Vasoconstrição"], "vasodilatação × vasoconstrição"],
  [["Ansiólise", "Relaxamento"], ["Ansiedade"], "ansiólise × ansiedade"],
];

function ruleView(row: RuleRow | undefined, legacy: Interaction, specificity: RuleView["specificity"]): RuleView {
  return {
    id: legacy.id, severity: row?.severity ?? "evidencia_insuficiente", severityLabel: severityLabel(row?.severity ?? "evidencia_insuficiente"),
    type: row?.type ?? legacy.type, domain: row?.domain ?? legacy.domain ?? "", mechanism: row?.mechanism ?? legacy.mechanism,
    evidenceSummary: row?.evidence_summary || legacy.evidenceSummary || "",
    evidence: row?.evidence ?? legacy.evidence, evidenceQuality: row?.evidence_quality ?? legacy.evidenceQuality ?? "",
    possibleHarms: row?.possible_harms ?? legacy.possibleHarms ?? "", possibleBenefits: row?.possible_benefits ?? legacy.possibleBenefits ?? "",
    cardiovascular: row?.cardiovascular_effects ?? legacy.cardiovascularEffects ?? "", respiratory: row?.respiratory_effects ?? "",
    neurological: row?.neurological_effects ?? "", otherEffects: row?.other_effects ?? legacy.otherEffects ?? "",
    caution: row?.caution ?? legacy.caution, doseRelation: row?.dose_relation ?? legacy.doseRelation ?? "",
    timeRelation: row?.time_relation ?? legacy.timeRelation ?? "", routeFormulationRelation: row?.route_formulation_relation ?? legacy.routeFormulationRelation ?? "",
    nonNeutralization: row?.non_neutralization_note ?? "", clinicalRelevance: row?.clinical_relevance ?? "", modifyingFactors: row?.modifying_factors ?? "",
    assessmentConduct: row?.assessment_conduct ?? "", source: row?.source ?? legacy.source, limitations: row?.limitations ?? legacy.limitations ?? "",
    reviewStatus: row?.review_status ?? "", specificity,
  };
}

function participantMatchesBoth(rule: Interaction, a: Substance, b: Substance): "par" | "classe" {
  const label = normalize(rule.with);
  const names = [a, b].flatMap((s) => [s.name, s.generic, ...s.synonyms]).map(normalize).filter((x) => x.length >= 3);
  return names.some((n) => label.includes(n)) ? "par" : "classe";
}

export function assessCombination(ws: Workspace, data: AppData, input: AssessmentInput): AssessmentResult {
  const refTime = Number.isFinite(input.referenceTime) ? input.referenceTime! : Date.now();
  const effectReferenceThreshold = Number.isFinite(input.effectReferenceThreshold) ? Math.min(100, Math.max(0, input.effectReferenceThreshold!)) : 40;
  const excluded = new Set<string>();
  const savedById = new Map(ws.doses.map(d => [d.id, d]));
  const validRealLogs = data.logs.filter(l => {
    const saved = savedById.get(l.id), at = Date.parse(l.at);
    return !l.demo && !saved?.archived && !saved?.demo && Number.isFinite(at) && at <= refTime;
  });
  const logsById = new Map(validRealLogs.map(l => [l.id, l]));
  const logs: Array<{ log: DoseLog; hypothetical: boolean }> = [];
  const selectedIds = new Set<string>();
  for (const id of input.doseIds ?? []) {
    const log = logsById.get(id);
    if (log && !selectedIds.has(id)) { logs.push({ log, hypothetical: false }); selectedIds.add(id); }
    else if (!log) excluded.add(id);
  }
  (input.hypothetical ?? []).forEach((h, i) => {
    const s = data.substances.find((x) => x.id === h.substanceId);
    if (!s || !Number.isFinite(Date.parse(h.at)) || Date.parse(h.at) > refTime) { excluded.add(`hyp-${i}`); return; }
    logs.push({
      hypothetical: true,
      log: {
        id: `hyp-${i}`, demo: false, substanceId: s.id, substanceName: s.name, amount: h.amount ?? "", unit: h.unit ?? "",
        formulation: h.formulation ?? "", route: h.route ?? "", at: h.at, context: "Exposição hipotética para avaliação", notes: "", effects: "",
      },
    });
  });
  logs.sort((a, b) => Date.parse(a.log.at) - Date.parse(b.log.at) || a.log.id.localeCompare(b.log.id));

  const participants: ParticipantView[] = [];
  const modelingData = { ...data, logs: logs.map(x => x.log) };
  const modeled = buildPdModels(ws, modelingData, modelingData.logs.map(x => x.id)).models;
  const timingByDose = new Map<string, ExposureTimingState>();
  const modelsByDose = new Map<string, typeof modeled>();
  for (const model of modeled) { const items = modelsByDose.get(model.doseId) ?? []; items.push(model); modelsByDose.set(model.doseId, items); }
  const realRepeats = new Map<string, number>();
  for (const log of validRealLogs) if (log.substanceId && Date.parse(log.at) >= refTime - 24 * 60 * MIN) realRepeats.set(log.substanceId, (realRepeats.get(log.substanceId) ?? 0) + 1);
  for (const { log, hypothetical } of logs) {
    const substance = data.substances.find((s) => s.id === log.substanceId);
    if (!substance) continue;
    const timingState = buildExposureTiming(ws, log, substance, modelsByDose.get(log.id) ?? [], refTime);
    timingByDose.set(log.id, timingState);
    const est = timingState.estimate;
    const elapsed = (refTime - Date.parse(log.at)) / MIN;
    const residual = est && elapsed >= 0 ? relativeCurveAt(est.profile, elapsed, 1) : null;
    const savedDose = !hypothetical && log.structuredProduct ? savedById.get(log.id) : undefined;
    const modeledDose=savedDose?calculateProductExposure(savedDose,refTime):null;
    const atReference=modeledDose?.result?.points.at(-1);
    const productExposure=atReference ? modeledDose!.m!.species+" · "+atReference.concentration.toPrecision(3)+" mg/L estimados nesta tomada" : undefined;
    const pkDisplay = timingState.timing.pkBasis !== "indisponivel" ? timingState.timing.pkPhase + (est ? "" : " · aproximação temporal") : curveUnavailableReason(log, substance);
    const clinicalDisplay = timingState.timing.effectPhases.map(w => w.label + " · " + w.phase).join(" / ");
    const doseFlags: string[] = [];
    if (log.isUnknownDose || !log.amount) doseFlags.push("Quantidade desconhecida/não informada.");
    if (log.isDoseEstimate) doseFlags.push("Quantidade estimada.");
    const cocaineData = exposureMetadata(log.effectiveDose).cocaine;
    if (cocaineData) {
      doseFlags.push(formatCocaineExposure(cocaineData));
      if (cocaineData.estimatedCocaineMg === null) doseFlags.push("Pureza não estimada: magnitude da exposição ativa desconhecida; não atribuir categoria de risco numérica.");
    }
    if (est?.doseMessage) doseFlags.push(est.doseMessage);
    doseFlags.push(...timingState.limitations);
    const repeated = realRepeats.get(substance.id) ?? 0;
    const tolerance = ws.tolerance
      .filter((t) => Number.isFinite(Date.parse(t.recorded_at)) && Date.parse(t.recorded_at) <= refTime && (t.substance_id === substance.id || normalize(t.participant_value) === normalize(substance.name)))
      .map((t) => `Tolerância ${t.status} (${t.type}${t.effect ? `; ${t.effect}` : ""}) — contexto descritivo; não reduz gravidade.`);
    if (log.toleranceContext) tolerance.push(`Informada no registro: ${log.toleranceContext}`);
    participants.push({
      key: log.id, log, substance, hypothetical, productExposure, pkDisplay, clinicalDisplay,
      phase: est ? phaseAt(est.profile, elapsed) : "não estimável", residual, curveAvailable: Boolean(est),
      doseText: log.amount ? `${log.amount} ${log.unit}`.trim() : "quantidade não informada",
      doseFlags, repeatedIn24h: repeated,
      effects: ws.effects.filter((e) => e.substance_id === substance.id && !e.dose_entry_id && e.information_type === "referencia")
        .map((e) => ({ name: e.effect_name, intensity: e.intensity, category: e.category, panel: e.panel })),
      tolerance, timing: timingState.timing, modeledEffects: timingState.modeledEffects,
    });
  }

  const pairs: PairFinding[] = [];
  const nonNeutralization = new Set<string>();
  const potentialRisks = new Set<string>();
  let maxRank = -1; let maxSeverity = "evidencia_insuficiente";

  // Agrupa exposições por substância: a mesma substância nunca forma par consigo mesma.
  const bySub = new Map<string, ParticipantView[]>();
  for (const pv of participants) { const l = bySub.get(pv.substance.id) ?? []; l.push(pv); bySub.set(pv.substance.id, l); }
  const subIds = [...bySub.keys()].sort();

  // Exposições repetidas → série da mesma substância (acúmulo/sobreposição), não interação.
  const repeated: RepeatedSeries[] = [];
  for (const [sid, list] of bySub) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((x, y) => Date.parse(x.log.at) - Date.parse(y.log.at));
    const intervals = sorted.slice(1).map((pv, i) => (Date.parse(pv.log.at) - Date.parse(sorted[i]!.log.at)) / MIN);
    let overlapping = 0;
    for (let i = 1; i < sorted.length; i++) {
      const current = sorted[i]!.timing.pkWindow;
      if (current && sorted.slice(0, i).some(previous => {
        const prior = previous.timing.pkWindow;
        return prior && current.startMs < prior.endMs && current.endMs > prior.startMs;
      })) overlapping++;
    }
    const curveAvailable = sorted.every((pv) => pv.curveAvailable);
    const unknownAmounts = sorted.filter((pv) => pv.log.isUnknownDose || !pv.log.amount).length;
    const routes = [...new Set(sorted.map(pv=>canonicalExposureRoute(pv.log.route||"não informada")))];
    const crossRoute = routes.length>1
      ? " Foram registradas vias diferentes ("+routes.join(" e ")+"). O mesmo fármaco não constitui interação A+A, porém exposições podem coexistir; não se deve somar curvas de biodisponibilidade entre vias, nem utilizar parâmetros orais para a via intranasal."
      : "";
    repeated.push({
      substanceId: sid, substanceName: sorted[0]!.substance.name, doseIds: sorted.map((pv) => pv.log.id), count: sorted.length,
      firstAt: sorted[0]!.log.at, lastAt: sorted[sorted.length - 1]!.log.at, intervalsMin: intervals,
      minIntervalMin: intervals.length ? Math.min(...intervals) : null, maxIntervalMin: intervals.length ? Math.max(...intervals) : null,
      routes, sequence: sorted.map((pv, index) => ({ doseId: pv.key, at: pv.log.at, doseText: pv.doseText, route: pv.log.route,
        intervalFromPreviousMin: index ? intervals[index - 1]! : null, timing: pv.timing })),
      overlappingAdministrations: overlapping, curveAvailable, unknownAmounts,
      statement: `${sorted.length} administrações de ${sorted[0]!.substance.name} analisadas como série da mesma substância (possível acúmulo/sobreposição), não como interação entre substâncias diferentes.` +
        (overlapping ? ` ${overlapping} administração(ões) têm janela PK sobreposta à de pelo menos uma administração anterior.` : curveAvailable ? " Sem sobreposição nas janelas PK computacionais." : "") +
        (!curveAvailable ? " Sem curva estimável para todas as administrações; avaliação de sobreposição incompleta." : "") +
        (unknownAmounts ? ` ${unknownAmounts} com quantidade desconhecida — a exposição acumulada não pode ser somada.` : "") +
        crossRoute + " Tolerância não protege contra toxicidade.",
    });
  }

  for (let i = 0; i < subIds.length; i++) for (let j = i + 1; j < subIds.length; j++) {
    const LA = bySub.get(subIds[i]!)!; const LB = bySub.get(subIds[j]!)!;
    const A = LA[LA.length - 1]!; const B = LB[LB.length - 1]!;
    const legacy = findPairRules(A.substance, B.substance, data);
    const rules = legacy.map((r) => ruleView(ws.rules.find((x) => x.id === r.id), r, participantMatchesBoth(r, A.substance, B.substance)));
    for (const r of rules) {
      const rank = severityRank(r.severity);
      if (rank > maxRank) { maxRank = rank; maxSeverity = r.severity; }
      if (r.possibleHarms) potentialRisks.add(`${A.substance.name} + ${B.substance.name}: ${r.possibleHarms}`);
      if (r.nonNeutralization) nonNeutralization.add(r.nonNeutralization);
    }
    // Todos os pares de administrações contribuem ao resumo; somente a lista detalhada é limitada.
    let minInterval = Infinity, maxInterval = 0;
    let pkSummary: TemporalOverlap | null = null, effectSummary: TemporalOverlap | null = null, residualSummary: TemporalOverlap | null = null;
    const administrations: AdministrationPair[] = [];
    for (const pa of [...LA].reverse()) for (const pb of [...LB].reverse()) {
      const signedIntervalMin = (pb.timing.atMs - pa.timing.atMs) / MIN, intervalMin = Math.abs(signedIntervalMin);
      minInterval = Math.min(minInterval, intervalMin); maxInterval = Math.max(maxInterval, intervalMin);
      const windows = administrationOverlap(timingByDose.get(pa.key)!, timingByDose.get(pb.key)!, refTime);
      pkSummary = pkSummary ? combineOverlaps([pkSummary, windows.pk], refTime) : windows.pk;
      effectSummary = effectSummary ? combineOverlaps([effectSummary, windows.effect], refTime) : windows.effect;
      residualSummary = residualSummary ? combineOverlaps([residualSummary, windows.residual], refTime) : windows.residual;
      if (administrations.length < MAX_ADMINISTRATION_DETAILS) administrations.push({
        doseAId: pa.key, doseBId: pb.key, atA: pa.log.at, atB: pb.log.at, doseTextA: pa.doseText, doseTextB: pb.doseText,
        routeA: pa.log.route, routeB: pb.log.route, intervalMin, signedIntervalMin, ...windows,
        phasesAtReference: { a: pa.timing, b: pb.timing },
        limitations: [...new Set([...pa.doseFlags, ...pb.doseFlags,
          "Horário, dose, via e sobreposição contextualizam a regra; não multiplicam nem reduzem sua gravidade automaticamente.",
          "Ausência de sobreposição nas janelas disponíveis não exclui mecanismos tardios ou persistentes documentados na regra."])],
      });
    }
    const eff = (p: ParticipantView, names: string[]) => p.effects.filter((e) => names.includes(e.name) && e.intensity > 0 && e.intensity >= effectReferenceThreshold);
    const additive = [...new Set(A.effects.filter((e) => e.intensity > 0 && e.intensity >= effectReferenceThreshold && SEDATIVE.includes(e.name))
      .flatMap((e) => B.effects.filter((f) => f.name === e.name && f.intensity > 0 && f.intensity >= effectReferenceThreshold).map(() => `${e.name} (descrição das fichas; não previsão individual)`)))];
    const opposing: string[] = [];
    for (const [left, right, label] of OPPOSITES) {
      if ((eff(A, left).length && eff(B, right).length) || (eff(A, right).length && eff(B, left).length)) opposing.push(label);
    }
    if (opposing.length) {
      nonNeutralization.add(`Efeitos aparentemente opostos entre ${A.substance.name} e ${B.substance.name} (${opposing.join(", ")}) não demonstram neutralização: a redução de um sinal não exclui os demais riscos de cada substância.`);
    }
    const rows = rules.map((r) => ws.rules.find((x) => x.id === r.id)).filter(Boolean) as RuleRow[];
    pairs.push({
      a: A.substance.id, b: B.substance.id, labelA: A.substance.name, labelB: B.substance.name,
      canonicalKey: pairKey(A.substance.id, B.substance.id)!, exposuresA: LA.map((x) => x.log.id), exposuresB: LB.map((x) => x.log.id),
      conflict: new Set(rules.map((r) => r.severity)).size > 1,
      references: mergeReferences(...rows.map((r) => r.references), rows.filter((r) => r.source).map((r) => ({ title: r.source, url: r.source.startsWith("http") ? r.source : "" }))),
      evidence: rules.length ? "especifica" : additive.length || opposing.length || mechanismContext(A.substance, B.substance).length ? "mecanistica" : "insuficiente",
      rules,
      temporal: { ...pkSummary!, overlapStartMs: pkSummary!.intervals.length === 1 ? pkSummary!.intervals[0]!.startMs : null,
        overlapEndMs: pkSummary!.intervals.length === 1 ? pkSummary!.intervals[0]!.endMs : null,
        intervalMin: Number.isFinite(minInterval) ? minInterval : 0, intervalMaxMin: maxInterval, administrationPairCount: LA.length * LB.length },
      administrations, omittedAdministrationPairs: LA.length * LB.length - administrations.length,
      effectTemporal: effectSummary!, residualTemporal: residualSummary!,
      additive, opposing, mechanisms: mechanismContext(A.substance, B.substance),
    });
  }

  // Combinações com 3+ substâncias: apenas regras explícitas.
  const groups: GroupFinding[] = [];
  const distinct = [...new Map(participants.map((p) => [p.substance.id, p.substance])).values()];
  if (distinct.length >= 3) {
    const explicit = (data.interactionRules ?? []).filter((r) => r.participants.length >= 3)
      .map((r) => ({ r, matched: matchMultipleRule(r, distinct, data) })).filter((x) => x.matched);
    for (const { r, matched } of explicit) {
      const view = ruleView(ws.rules.find((x) => x.id === r.id), r, "par");
      if (severityRank(view.severity) > maxRank) { maxRank = severityRank(view.severity); maxSeverity = view.severity; }
      if (view.possibleHarms) potentialRisks.add(`${matched!.map(s => s.name).join(" + ")}: ${view.possibleHarms}`);
      if (view.nonNeutralization) nonNeutralization.add(view.nonNeutralization);
      groups.push({ participants: matched!.map((s) => s.id), label: matched!.map((s) => s.name).join(" + "), rules: [view], statement: "Regra específica para a combinação múltipla cadastrada." });
    }
    if (!explicit.length) {
      groups.push({
        participants: distinct.map((s) => s.id), label: distinct.map((s) => s.name).join(" + "), rules: [],
        statement: "Não há evidência específica cadastrada para esta combinação de " + distinct.length + " substâncias. Nenhuma interação múltipla foi criada pela soma dos pares; considere apenas as evidências por par e as inferências mecanísticas, que não são confirmação.",
      });
    }
  }

  // Contexto clínico informado (somente campos preenchidos).
  const contextFactors: string[] = [];
  const p = ws.profile;
  if (p) {
    const fields: Array<[string, string]> = [["Cardiovascular", p.cardiovascular], ["Respiratório", p.respiratory], ["Função renal", p.renal], ["Função hepática", p.hepatic], ["Neurológico", p.neurological], ["Medicamentos concomitantes", p.concomitant_meds], ["Sensibilidade individual", p.sensitivity], ["Gestação/lactação", p.pregnancy_lactation]];
    for (const [label, v] of fields) if (v?.trim()) contextFactors.push(`${label}: ${v.trim()}`);
    if (p.age != null) contextFactors.push(`Idade informada: ${p.age} anos`);
  }

  // Achados observados na janela (associação temporal, não causalidade).
  const times = participants.map((x) => Date.parse(x.log.at));
  const winStart = Number.isFinite(input.observationStartTime) ? input.observationStartTime! : times.length ? Math.min(...times) - 60 * MIN : refTime;
  const winEnd = refTime;
  const nearbyVitals = ws.vitals.filter((v) => { const t = Date.parse(v.at); return !v.demo && t >= winStart && t <= winEnd; });
  const nearbySymptoms = ws.symptoms.filter((s) => { const t = Date.parse(s.at); return t >= winStart && t <= winEnd; });
  const observed: string[] = [];
  const emergency: string[] = [];
  for (const v of nearbyVitals) {
    const when = new Date(v.at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
    const parts = [v.sys != null && v.dia != null ? `PA ${v.sys}/${v.dia} mmHg` : "", v.hr != null ? `FC ${v.hr} bpm` : "", v.rr != null ? `FR ${v.rr} irpm` : "", v.spo2 != null ? `SpO₂ ${v.spo2}%` : "", v.temperature != null ? `${v.temperature} °C` : ""].filter(Boolean);
    const flags = [v.sys != null && v.sys < 90 ? "sistólica abaixo de 90" : "", v.hr != null && v.hr < 50 ? "FC abaixo de 50" : "", v.hr != null && v.hr > 120 ? "FC acima de 120" : ""].filter(Boolean);
    if (parts.length) observed.push(`Medido às ${when}: ${parts.join(", ")}${v.position && v.position !== "nao_informado" ? ` (${v.position.replace("_", " ")})` : ""}${flags.length ? ` — ${flags.join("; ")}` : ""}.`);
    if (v.sys != null && v.dia != null && (v.sys >= 180 || v.dia >= 120)) emergency.push(`PA ${v.sys}/${v.dia} mmHg às ${when}: valor em faixa que exige avaliação imediata.`);
    if (v.spo2 != null && Number(v.spo2) < 92) emergency.push(`SpO₂ ${v.spo2}% às ${when}.`);
  }
  for (const s of nearbySymptoms) {
    if (s.negated) continue;
    observed.push(`Sintoma relatado: ${s.symptom}${s.intensity != null ? ` (${s.intensity}/100)` : ""} às ${new Date(s.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.`);
    if (EMERGENCY_SYMPTOMS.some((e) => normalize(s.symptom).includes(normalize(e)))) emergency.push(`Sintoma de alerta relatado: ${s.symptom}.`);
  }
  for (const part of participants) if (part.substance.emergencySigns?.trim()) potentialRisks.add(`Sinais de emergência de ${part.substance.name}: ${part.substance.emergencySigns.trim()}`);

  const limitations = [
    "Ferramenta de documentação e apoio informativo; não é prescrição nem orientação de conduta.",
    "Gravidade reflete somente regras com evidência cadastrada; a ausência de regra não significa segurança.",
    "Sobreposição temporal é modelada a partir de parâmetros populacionais; não quantifica risco individual.",
    "PK, efeito principal e resíduos têm cronologias diferentes; meia-vida não define duração terapêutica. Curvas demonstrativas não alimentam esta avaliação.",
    `Filtro descritivo das fichas: ${effectReferenceThreshold}/100. Não é limiar clínico, escore de risco nem multiplicador de dose/tolerância.`,
    "Achados observados indicam associação temporal, não causalidade.",
    ...(excluded.size ? [`${excluded.size} exposição(ões) solicitada(s) excluída(s): futura(s), inválida(s), demonstrativa(s), arquivada(s) ou indisponível(is) no recorte.`] : []),
    ...pairs.filter(pair => pair.omittedAdministrationPairs > 0).map(pair => `${pair.labelA} + ${pair.labelB}: exibidos ${pair.administrations.length} de ${pair.temporal.administrationPairCount} pares de administrações; ${pair.omittedAdministrationPairs} detalhes omitidos. Todos contribuíram aos intervalos e resumos temporais.`),
    ...(participants.some((x) => !x.curveAvailable) ? ["Uma ou mais exposições não possuem curva estimável para a via/formulação registradas."] : []),
  ];
  if (!pairs.some((x) => x.rules.length) && !groups.some(x => x.rules.length) && participants.length >= 2) maxSeverity = "evidencia_insuficiente";
  return {
    engineVersion: ENGINE_VERSION, referenceTime: refTime, participants, pairs, groups, repeated, maxSeverity,
    potentialRisks: [...potentialRisks], observed, nonNeutralization: [...nonNeutralization], contextFactors, emergency, limitations,
    nearbyVitals, nearbySymptoms, effectReferenceThreshold,
  };
}
