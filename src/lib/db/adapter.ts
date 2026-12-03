// Converte as linhas normalizadas do banco no formato consumido pelos motores
// farmacológicos herdados (curvas, interações, contexto narrativo, NLP).
import { withCocaineReference } from "@/lib/pharma/cocaine-reference";
import { exposureMetadata } from "@/lib/pharma/cocaine-exposure";
import type {
  AppData, ClinicalContext, CurveProfile, DoseLog, Effect, Evidence, Interaction, JournalSession,
  KnowledgeRule, PKEvent, SafetyItem, Substance, ToleranceRecord, Vital,
} from "@/lib/pharma/types";
import { severityToLegacy } from "@/lib/domain";
import { readQualitativeEffects } from "@/lib/pharma/qualitative-effects";
import type { CurveRow, DoseRow, EffectRow, RuleRow, SourceRow, SubstanceRow, VitalRow, Workspace } from "./workspace";

const n = (v: number | string | null | undefined) => (v === null || v === undefined || v === "" ? null : Number(v));
const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const obj = <T,>(v: unknown, fallback: T): T => (v && typeof v === "object" && !Array.isArray(v) ? (v as T) : fallback);

export function curveRowToProfile(c: CurveRow): CurveProfile {
  return {
    id: c.id, formulationId:c.formulation_id, label: c.label, route: c.route, formulation: c.formulation, release: c.release,
    absorptionLagMin: n(c.absorption_lag_min), absorptionLagMax: n(c.absorption_lag_max),
    effectOnsetMin: n(c.effect_onset_min), effectOnsetMax: n(c.effect_onset_max),
    tmaxMin: n(c.tmax_min), tmaxMax: n(c.tmax_max), halfLifeMin: n(c.half_life_min), halfLifeMax: n(c.half_life_max),
    effectDurationMin: n(c.effect_duration_min), effectDurationMax: n(c.effect_duration_max),
    subjectiveTotalMin: n(c.subjective_total_min), subjectiveTotalMax: n(c.subjective_total_max),
    comeUpDurationMin: n(c.come_up_min), comeUpDurationMax: n(c.come_up_max),
    peakDurationMin: n(c.peak_duration_min), peakDurationMax: n(c.peak_duration_max),
    plateauDurationMin: n(c.plateau_min), plateauDurationMax: n(c.plateau_max),
    steadyStateMin: n(c.steady_state_min), steadyStateMax: n(c.steady_state_max), steadyStateSource:c.steady_state_source,
    offsetDurationMin: n(c.offset_duration_min), offsetDurationMax: n(c.offset_duration_max),
    afterEffectsMin: n(c.after_effects_min), afterEffectsMax: n(c.after_effects_max),
    effectTimelineSource: c.effect_timeline_source,
    effectTimelineConfidence: c.effect_timeline_confidence as CurveProfile["confidence"],
    effectTimelineLimitations: c.effect_timeline_limitations,
    doseScaling: c.dose_scaling as CurveProfile["doseScaling"],
    doseRangeMin: n(c.dose_range_min), doseRangeMax: n(c.dose_range_max), doseRangeUnit: c.dose_range_unit,
    referenceDose: n(c.reference_dose), confidence: c.confidence as CurveProfile["confidence"],
    population: c.population, source: c.source, limitations: c.limitations, notes: c.notes,
    model: c.model as CurveProfile["model"], absorptionRatePerMinute: n(c.ka_per_min),
    superpositionValidated: c.superposition_validated, modelSource: c.model_source,
  };
}

function effectRowToEffect(e: EffectRow): Effect {
  return {
    id: e.id, name: e.effect_name, category: e.category, score: e.intensity, context: e.context,
    onset: e.onset, duration: e.duration, confidence: (e.confidence as Effect["confidence"]) ?? "desconhecida", source: e.source_text,
  };
}

export function sourceRowToEvidence(s: SourceRow): Evidence {
  return {
    id: s.id, url: s.url, title: s.title, author: s.authors || s.organization, accessedAt: s.accessed_at ?? "",
    type: s.study_type || s.data_nature, strength: (s.evidence_level as Evidence["strength"]) ?? "desconhecida",
    notes: s.notes, status: s.status as Evidence["status"], journal: s.journal, pmid: s.pmid, doi: s.doi,
    population: s.population, limitations: s.limitations, sampleSize: s.sample_size, publishedAt: s.year ? String(s.year) : undefined,
  };
}

export function ruleRowToInteraction(r: RuleRow): Interaction {
  return {
    id: r.id, with: r.with_label, type: r.type, mechanism: r.mechanism, severity: severityToLegacy(r.severity),
    evidence: r.evidence as Interaction["evidence"], caution: r.caution, source: r.source, reviewedAt: r.reviewed_at ?? "",
    possibleBenefits: r.possible_benefits, possibleHarms: r.possible_harms, cardiovascularEffects: r.cardiovascular_effects,
    otherEffects: [r.respiratory_effects, r.neurological_effects, r.other_effects].filter(Boolean).join(" "),
    evidenceSummary: r.evidence_summary, limitations: r.limitations,
    domain: r.domain as Interaction["domain"], evidenceQuality: r.evidence_quality as Interaction["evidenceQuality"],
    doseRelation: r.dose_relation, timeRelation: r.time_relation, routeFormulationRelation: r.route_formulation_relation,
  };
}

export function substanceRowToLegacy(s: SubstanceRow, ws: Workspace, legacyInteractions: Interaction[] = []): Substance {
  const adv = obj<Record<string, unknown>>(s.advanced, {});
  const effects = ws.effects.filter((e) => e.substance_id === s.id && !e.dose_entry_id && e.information_type === "referencia");
  return {
    id: s.id, demo: s.demo, archived: s.archived, sourceStatus: s.source_status as Substance["sourceStatus"],
    name: s.name, generic: s.generic, synonyms: [...s.synonyms, ...ws.aliases.filter((a) => a.substance_id === s.id).map((a) => a.alias)],
    brands: s.brands, drugClass: s.drug_class, subclasses: s.subclasses, mechanism: s.mechanism, targets: s.targets,
    indications: s.indications, forms: s.forms, routes: s.routes, presentation: s.presentation, release: s.release,
    profileNotes: s.profile_notes, sourceLinks: s.source_links,
    qualitativeEffects: readQualitativeEffects(s.pd_profile), qualitativeEffectOrigin: "ficha_pessoal",
    targetActions: ws.pdTargets.filter((t) => t.substance_id === s.id).map((t) => ({
      id: t.id, target: t.target, system: t.system, action: t.action, affinityValue: t.affinity_value?.toString() ?? "",
      affinityMetric: t.affinity_metric, potencyValue: t.potency_text, efficacy: t.efficacy_text, selectivity: t.selectivity,
      functionalNotes: t.functional_notes, experimentalContext: t.experimental_context, evidence: t.confidence, source: t.source_text,
    })),
    metabolicFactors: arr(adv.metabolicFactors), metabolites: arr(adv.metabolites), pharmacogenomics: arr(adv.pharmacogenomics),
    neuropsychopharm: arr(adv.neuropsychopharm), clinicalUses: arr(adv.clinicalUses), monitoring: arr(adv.monitoring),
    exposureResponse: arr(adv.exposureResponse), populationNotes: arr(adv.populationNotes), scientificParameters: arr(adv.scientificParameters),
    formulations: ws.formulations.filter((f) => f.substance_id === s.id).map((f) => ({
      id: f.id, route:f.route, presentation: f.presentation || f.label, releaseMechanism: f.release_mechanism || f.release_type,
      absorptionNotes: f.absorption_notes, foodEffect: f.food_effect, manipulationCautions: f.manipulation_cautions, source: f.source_text,
    })),
    curveProfiles: ws.curves.filter((c) => c.substance_id === s.id).map(curveRowToProfile),
    pk: arr<PKEvent>(s.pk_events), pkProps: obj(s.pk_props, {}), safety: obj<Record<string, SafetyItem>>(s.safety, {}),
    benefits: effects.filter((e) => e.panel !== "adverso").map(effectRowToEffect),
    adverse: effects.filter((e) => e.panel === "adverso").map(effectRowToEffect),
    contraindications: s.contraindications, warnings: s.warnings, emergencySigns: s.emergency_signs, allergies: s.allergies,
    interactions: legacyInteractions,
    evidence: ws.sources.filter((e) => e.substance_id === s.id).map(sourceRowToEvidence),
    tags: s.tags, notes: s.notes, custom: arr(s.custom), history: [], createdAt: s.created_at, updatedAt: s.updated_at,
  };
}

export function doseRowToLog(d: DoseRow): DoseLog {
  const snapshot = obj<Record<string, unknown>>(d.product_snapshot, {});
  const product = obj<Record<string, unknown>>(snapshot.product_spec, {});
  const recordedProduct = Object.fromEntries([
    ["id", snapshot.id], ["versionAt", snapshot.version_at], ["label", snapshot.label],
    ["presentation", snapshot.presentation], ["route", snapshot.route],
    ["release", snapshot.release_type], ["technology", product.technology],
  ].filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  return {
    id: d.id, formulationId:d.formulation_id, structuredProduct:Boolean((d.product_snapshot as {product_spec?:{version?:number}}|null)?.product_spec?.version), demo: d.demo, substanceId: d.substance_id, sessionId: d.session_id ?? undefined, substanceName: d.substance_name,
    ...(Object.keys(recordedProduct).length ? { recordedProduct } : {}),
    amount: d.amount, unit: d.unit, formulation: d.formulation, route: d.route, at: d.at, context: d.context, notes: d.notes,
    // Only the legacy adapter combines calculated and observed metadata for inherited readers.
    effects: d.effects, effectiveDose: {...obj<Record<string,unknown>>(d.effective_dose,{}),...exposureMetadata(d.effective_dose,d.meal_context)}, toleranceContext: d.tolerance_context, sourceLabel: d.source_label, externalSourceId: d.external_source_id ?? undefined,
    isDoseEstimate: d.is_dose_estimate, isUnknownDose: d.is_unknown_dose, hiddenInTimeline: d.hidden_in_timeline,
    isBackgroundMed: d.is_background_med, tags: d.tags, volumeML: n(d.volume_ml), timeZone: d.timezone,
    alcoholBeverageName: d.alcohol_beverage_name, alcoholEthanolGrams: n(d.alcohol_ethanol_grams),
  };
}

export function vitalRowToVital(v: VitalRow): Vital {
  return { id: v.id, demo: v.demo, sys: v.sys ?? 0, dia: v.dia ?? 0, hr: v.hr, at: v.at, position: v.position, notes: v.notes };
}

/** Regras com 2+ participantes viram regras estruturadas; as demais ficam na ficha de origem (correspondência por rótulo). */
export function toAppData(ws: Workspace): AppData {
  const structured: KnowledgeRule[] = [];
  const byOwner = new Map<string, Interaction[]>();
  for (const rule of ws.rules.filter((r) => !r.archived && !(r.source_system === "norte_ai" && r.review_status !== "revisado"))) {
    const parts = ws.participants.filter((p) => p.rule_id === rule.id).sort((a, b) => a.position - b.position);
    if (parts.length >= 2) {
      structured.push({
        ...ruleRowToInteraction(rule),
        participants: parts.map((p) => ({ kind: p.kind as "substance" | "class", value: p.substance_id ?? p.value })),
      });
    } else if (rule.owner_substance_id) {
      const list = byOwner.get(rule.owner_substance_id) ?? [];
      list.push(ruleRowToInteraction(rule));
      byOwner.set(rule.owner_substance_id, list);
    }
  }
  const p = ws.profile;
  const tolerances: ToleranceRecord[] = ws.tolerance.map((t) => ({
    id: t.id, participant: { kind: t.participant_kind as "substance" | "class", value: t.substance_id ?? t.participant_value },
    status: t.status as ToleranceRecord["status"], recordedAt: t.recorded_at, exposureDuration: t.exposure_duration,
    type: t.type as ToleranceRecord["type"], effect: t.effect, notes: t.notes,
  }));
  const clinicalContext: ClinicalContext = {
    age: p?.age?.toString() ?? "", weightKg: p?.weight_kg?.toString() ?? "", renal: p?.renal, hepatic: p?.hepatic,
    cardiovascular: p?.cardiovascular, respiratory: p?.respiratory, seizures: p?.seizures, qt: p?.qt,
    pregnancyLactation: p?.pregnancy_lactation, metabolic: p?.metabolic, genotype: p?.genotype, allergies: p?.allergies,
    notes: p?.notes, tolerances,
  };
  const sessions: JournalSession[] = ws.journal.map((j) => ({
    id: j.id, title: j.title, at: j.at, location: j.location, text: j.body, isFavorite: j.is_favorite,
    timedNotes: arr(j.timed_notes), ratings: arr(j.ratings), sourceLabel: j.source_label, externalSourceId: j.external_source_id ?? undefined,
  }));
  return {
    version: 1,
    sessions,
    substances: ws.substances.map((s) => withCocaineReference(substanceRowToLegacy(s, ws, byOwner.get(s.id) ?? []))),
    logs: ws.doses.filter((d) => !d.archived).map(doseRowToLog),
    vitals: ws.vitals.filter((v) => v.sys !== null && v.dia !== null).map(vitalRowToVital),
    settings: { displayName: p?.display_name ?? "", units: [], effectCategories: [], tags: [], releaseTypes: [] },
    interactionReviews: [],
    clinicalContext,
    interactionRules: structured,
    knowledgeTerms: [],
  };
}
