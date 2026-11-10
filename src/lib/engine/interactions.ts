// Motor contextual de interações: combina regras específicas cadastradas, tempo/exposição residual,
// perfis de efeito 0–100, tolerância, perfil clínico informado, sinais vitais e sintomas.
// Princípios: (1) gravidade vem só de regras com evidência específica; (2) interações com 3+
// substâncias só existem se houver regra explícita — nunca por soma de pares; (3) efeitos opostos
// nunca são tratados como neutralização de toxicidade; (4) associação temporal ≠ causalidade.
import type { AppData, DoseLog, Interaction, Substance } from "@/lib/pharma/types";
import { estimateCurve, relativeCurveAt, phaseAt, type CurvePhase } from "@/lib/pharma/curve-engine";
import { findPairRules, matchMultipleRule, mechanismContext } from "@/lib/pharma/interaction-rules";
import { EMERGENCY_SYMPTOMS, normalize, severityLabel, severityRank } from "@/lib/domain";
import type { RuleRow, SymptomRow, VitalRow, Workspace } from "@/lib/db/workspace";

export const ENGINE_VERSION = "norte-interacoes-2.0";
const MIN = 60_000;

export interface AssessmentInput {
  /** Registros reais do diário. */
  doseIds?: string[];
  /** Exposições hipotéticas (não salvas) para avaliação prévia. */
  hypothetical?: Array<{ substanceId: string; at: string; amount?: string; unit?: string; route?: string; formulation?: string }>;
  referenceTime?: number;
}

export interface ParticipantView {
  key: string; log: DoseLog; substance: Substance; hypothetical: boolean;
  phase: CurvePhase; residual: number | null; curveAvailable: boolean;
  doseText: string; doseFlags: string[]; repeatedIn24h: number;
  effects: Array<{ name: string; intensity: number; category: string; panel: string }>;
  tolerance: string[];
}

export interface RuleView {
  id: string; severity: string; severityLabel: string; type: string; domain: string; mechanism: string; evidence: string;
  evidenceQuality: string; possibleHarms: string; possibleBenefits: string; cardiovascular: string; respiratory: string;
  neurological: string; otherEffects: string; caution: string; doseRelation: string; timeRelation: string;
  routeFormulationRelation: string; nonNeutralization: string; clinicalRelevance: string; modifyingFactors: string;
  assessmentConduct: string; source: string; limitations: string; reviewStatus: string; specificity: "par" | "classe";
}

export interface PairFinding {
  a: string; b: string; labelA: string; labelB: string;
  evidence: "especifica" | "mecanistica" | "insuficiente";
  rules: RuleView[];
  temporal: { status: "sobreposição estimada" | "sem sobreposição estimada" | "inconclusiva"; overlapStartMs: number | null; overlapEndMs: number | null; intervalMin: number };
  additive: string[]; opposing: string[]; mechanisms: string[];
}

export interface GroupFinding { participants: string[]; label: string; rules: RuleView[]; statement: string }

export interface AssessmentResult {
  engineVersion: string; referenceTime: number;
  participants: ParticipantView[]; pairs: PairFinding[]; groups: GroupFinding[];
  maxSeverity: string; potentialRisks: string[]; observed: string[]; nonNeutralization: string[];
  contextFactors: string[]; emergency: string[]; limitations: string[];
  nearbyVitals: VitalRow[]; nearbySymptoms: SymptomRow[];
}

const SEDATIVE = ["Sedação", "Sonolência", "Relaxamento", "Lentificação psicomotora", "Sedação excessiva", "Comprometimento cognitivo", "Confusão", "Amnésia", "Hipotensão", "Tendência à bradicardia"];
const OPPOSITES: Array<[string[], string[], string]> = [
  [["Sedação", "Sonolência", "Sedação excessiva"], ["Estimulação", "Alerta"], "sedação × estimulação"],
  [["Tendência à bradicardia", "Bradicardia"], ["Tendência à taquicardia", "Taquicardia"], "bradicardia × taquicardia"],
  [["Hipotensão"], ["Hipertensão"], "hipotensão × hipertensão"],
  [["Vasodilatação"], ["Vasoconstrição"], "vasodilatação × vasoconstrição"],
  [["Ansiólise", "Relaxamento"], ["Ansiedade"], "ansiólise × ansiedade"],
];
const THRESHOLD = 40;

function ruleView(row: RuleRow | undefined, legacy: Interaction, specificity: RuleView["specificity"]): RuleView {
  return {
    id: legacy.id, severity: row?.severity ?? "evidencia_insuficiente", severityLabel: severityLabel(row?.severity ?? "evidencia_insuficiente"),
    type: row?.type ?? legacy.type, domain: row?.domain ?? legacy.domain ?? "", mechanism: row?.mechanism ?? legacy.mechanism,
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
  const refTime = input.referenceTime ?? Date.now();
  const logs: Array<{ log: DoseLog; hypothetical: boolean }> = [];
  for (const id of input.doseIds ?? []) {
    const log = data.logs.find((l) => l.id === id);
    if (log) logs.push({ log, hypothetical: false });
  }
  (input.hypothetical ?? []).forEach((h, i) => {
    const s = data.substances.find((x) => x.id === h.substanceId);
    if (!s) return;
    logs.push({
      hypothetical: true,
      log: {
        id: `hyp-${i}`, demo: false, substanceId: s.id, substanceName: s.name, amount: h.amount ?? "", unit: h.unit ?? "",
        formulation: h.formulation ?? "", route: h.route ?? "", at: h.at, context: "Exposição hipotética para avaliação", notes: "", effects: "",
      },
    });
  });

  const participants: ParticipantView[] = [];
  for (const { log, hypothetical } of logs) {
    const substance = data.substances.find((s) => s.id === log.substanceId);
    if (!substance) continue;
    const est = estimateCurve(substance, log, Math.max(refTime, Date.parse(log.at)));
    const elapsed = (refTime - Date.parse(log.at)) / MIN;
    const residual = est && elapsed >= 0 ? relativeCurveAt(est.profile, elapsed, 1) : null;
    const doseFlags: string[] = [];
    if (log.isUnknownDose || !log.amount) doseFlags.push("Quantidade desconhecida/não informada.");
    if (log.isDoseEstimate) doseFlags.push("Quantidade estimada.");
    if (est?.doseMessage) doseFlags.push(est.doseMessage);
    const repeated = data.logs.filter((l) => l.substanceId === substance.id && Math.abs(Date.parse(l.at) - Date.parse(log.at)) <= 24 * 60 * MIN).length;
    const tolerance = ws.tolerance
      .filter((t) => t.substance_id === substance.id || normalize(t.participant_value) === normalize(substance.name))
      .map((t) => `Tolerância ${t.status} (${t.type}${t.effect ? `; ${t.effect}` : ""}) — contexto descritivo; não reduz gravidade.`);
    if (log.toleranceContext) tolerance.push(`Informada no registro: ${log.toleranceContext}`);
    participants.push({
      key: log.id, log, substance, hypothetical,
      phase: est ? phaseAt(est.profile, elapsed) : "não estimável", residual, curveAvailable: Boolean(est),
      doseText: log.amount ? `${log.amount} ${log.unit}`.trim() : "quantidade não informada",
      doseFlags, repeatedIn24h: repeated,
      effects: ws.effects.filter((e) => e.substance_id === substance.id && !e.dose_entry_id && e.information_type === "referencia")
        .map((e) => ({ name: e.effect_name, intensity: e.intensity, category: e.category, panel: e.panel })),
      tolerance,
    });
  }

  const pairs: PairFinding[] = [];
  const nonNeutralization = new Set<string>();
  const potentialRisks = new Set<string>();
  let maxRank = -1; let maxSeverity = "evidencia_insuficiente";

  for (let i = 0; i < participants.length; i++) for (let j = i + 1; j < participants.length; j++) {
    const A = participants[i]!; const B = participants[j]!;
    if (A.substance.id === B.substance.id) continue;
    const legacy = findPairRules(A.substance, B.substance, data);
    const rules = legacy.map((r) => ruleView(ws.rules.find((x) => x.id === r.id), r, participantMatchesBoth(r, A.substance, B.substance)));
    for (const r of rules) {
      const rank = severityRank(r.severity);
      if (rank > maxRank) { maxRank = rank; maxSeverity = r.severity; }
      if (r.possibleHarms) potentialRisks.add(`${A.substance.name} + ${B.substance.name}: ${r.possibleHarms}`);
      if (r.nonNeutralization) nonNeutralization.add(r.nonNeutralization);
    }
    const ea = estimateCurve(A.substance, A.log, Math.max(refTime, Date.parse(A.log.at)));
    const eb = estimateCurve(B.substance, B.log, Math.max(refTime, Date.parse(B.log.at)));
    const oStart = ea && eb ? Math.max(ea.startMs + (ea.profile.absorptionLagMin ?? 0) * MIN, eb.startMs + (eb.profile.absorptionLagMin ?? 0) * MIN) : null;
    const oEnd = ea && eb ? Math.min(ea.endMs, eb.endMs) : null;
    const status = !ea || !eb ? "inconclusiva" : oStart !== null && oEnd !== null && oEnd >= oStart ? "sobreposição estimada" : "sem sobreposição estimada";
    const eff = (p: ParticipantView, names: string[]) => p.effects.filter((e) => names.includes(e.name) && e.intensity >= THRESHOLD);
    const additive = [...new Set(A.effects.filter((e) => e.intensity >= THRESHOLD && SEDATIVE.includes(e.name))
      .flatMap((e) => B.effects.filter((f) => f.name === e.name && f.intensity >= THRESHOLD).map(() => `${e.name} (${A.substance.name} ${e.intensity}; ${B.substance.name} ${B.effects.find((f) => f.name === e.name)!.intensity})`)))];
    const opposing: string[] = [];
    for (const [left, right, label] of OPPOSITES) {
      if ((eff(A, left).length && eff(B, right).length) || (eff(A, right).length && eff(B, left).length)) opposing.push(label);
    }
    if (opposing.length) {
      nonNeutralization.add(`Efeitos aparentemente opostos entre ${A.substance.name} e ${B.substance.name} (${opposing.join(", ")}) não demonstram neutralização: a redução de um sinal não exclui os demais riscos de cada substância.`);
    }
    pairs.push({
      a: A.key, b: B.key, labelA: A.substance.name, labelB: B.substance.name,
      evidence: rules.length ? "especifica" : additive.length || opposing.length || mechanismContext(A.substance, B.substance).length ? "mecanistica" : "insuficiente",
      rules,
      temporal: { status, overlapStartMs: status === "sobreposição estimada" ? oStart : null, overlapEndMs: status === "sobreposição estimada" ? oEnd : null, intervalMin: Math.round(Math.abs(Date.parse(A.log.at) - Date.parse(B.log.at)) / MIN) },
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
  const winStart = times.length ? Math.min(...times) - 60 * MIN : refTime;
  const winEnd = Math.max(refTime, ...(times.length ? times : [refTime])) + 6 * 60 * MIN;
  const nearbyVitals = ws.vitals.filter((v) => { const t = Date.parse(v.at); return t >= winStart && t <= winEnd; });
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
    "Achados observados indicam associação temporal, não causalidade.",
    ...(participants.some((x) => !x.curveAvailable) ? ["Uma ou mais exposições não possuem curva estimável para a via/formulação registradas."] : []),
  ];
  if (!pairs.some((x) => x.rules.length) && participants.length >= 2) maxSeverity = "evidencia_insuficiente";
  return {
    engineVersion: ENGINE_VERSION, referenceTime: refTime, participants, pairs, groups, maxSeverity,
    potentialRisks: [...potentialRisks], observed, nonNeutralization: [...nonNeutralization], contextFactors, emergency, limitations,
    nearbyVitals, nearbySymptoms,
  };
}
