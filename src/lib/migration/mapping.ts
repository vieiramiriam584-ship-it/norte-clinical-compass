// Conversão pura do pacote canônico para linhas do banco (sem I/O; testável).
import type { Substance } from "@/lib/pharma/types";
import { normalize, severityFromLegacy } from "@/lib/domain";
import type { Insert } from "@/lib/db/workspace";
import type { CanonDose, CanonMeta, CanonProfile, CanonRule, CanonSource, CanonVital } from "./parse";
import type { JournalSession, ToleranceRecord } from "@/lib/pharma/types";

const numOrNull = (v: unknown) => {
  if (v === undefined || v === null || v === "") return null;
  const x = Number(String(v).replace(",", "."));
  return Number.isFinite(x) ? x : null;
};
const dateOrNull = (v: string | undefined) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : null;
};

export interface Common { source_system: string; import_batch_id: string; legacy_id: string; legacy_owner_id: string | null; legacy_updated_at: string | null }
export const common = (m: CanonMeta, sourceSystem: string, batchId: string): Common => ({
  source_system: sourceSystem, import_batch_id: batchId, legacy_id: m.legacyId,
  legacy_owner_id: m.ownerId ?? m.ownerEmail ?? null, legacy_updated_at: m.updatedAt ?? null,
});

export function mapPosition(p: string): string {
  const v = normalize(p);
  if (!v) return "nao_informado";
  if (/deitad|supin|decubit/.test(v)) return "deitado";
  if (/sentad/.test(v)) return "sentado";
  if (/em pe|de pe|ortost|standing|em_pe/.test(v)) return "em_pe";
  return "nao_informado";
}

export function substanceInsert(s: Substance, c: Common, raw: Record<string, unknown>): Insert<"substances"> {
  return {
    ...c, name: s.name, generic: s.generic, synonyms: s.synonyms, brands: s.brands, drug_class: s.drugClass,
    subclasses: s.subclasses, mechanism: s.mechanism, targets: s.targets, indications: s.indications, forms: s.forms,
    routes: s.routes, presentation: s.presentation, release: s.release, profile_notes: s.profileNotes, source_links: s.sourceLinks,
    source_status: s.sourceStatus, tags: s.tags, notes: s.notes, contraindications: s.contraindications, warnings: s.warnings,
    emergency_signs: s.emergencySigns, allergies: s.allergies ?? "", archived: s.archived, demo: s.demo,
    pk_events: s.pk as never, safety: s.safety as never, custom: (s.custom ?? []) as never,
    ...(s.qualitativeEffects === undefined ? {} : { pd_profile: { qualitative_effects: s.qualitativeEffects } as never }),
    quality_status: s.sourceStatus === "verificado" ? "parcial" : "nao_verificada",
    advanced: {
      metabolicFactors: s.metabolicFactors ?? [], metabolites: s.metabolites ?? [], pharmacogenomics: s.pharmacogenomics ?? [],
      neuropsychopharm: s.neuropsychopharm ?? [], clinicalUses: s.clinicalUses ?? [], monitoring: s.monitoring ?? [],
      exposureResponse: s.exposureResponse ?? [], populationNotes: s.populationNotes ?? [], scientificParameters: s.scientificParameters ?? [],
    } as never,
    legacy_payload: { ...raw, _imported_at: new Date().toISOString() } as never,
  };
}

/** Filhos da substância (efeitos, curvas, alvos, formulações, fontes, parâmetros PK). */
export function substanceChildren(s: Substance, substanceId: string, sourceSystem: string, batchId: string) {
  const base = { substance_id: substanceId, source_system: sourceSystem, import_batch_id: batchId };
  const effects: Insert<"substance_effects">[] = [
    ...s.benefits.map((e) => ({ e, panel: "terapeutico" })),
    ...s.adverse.map((e) => ({ e, panel: "adverso" })),
  ].filter(({ e }) => e.name.trim()).map(({ e, panel }) => ({
    ...base, legacy_id: `${s.id}:${e.id}`, effect_name: e.name, category: e.category, intensity: Math.round(Math.max(0, Math.min(100, e.score || 0))),
    panel, information_type: "referencia", context: e.context, onset: e.onset, duration: e.duration, confidence: e.confidence,
    source_text: e.source, notes: e.score ? "" : "Intensidade não quantificada na origem (0 = não documentado).",
  }));
  const curves: Insert<"pk_curve_profiles">[] = (s.curveProfiles ?? []).map((p) => ({
    ...base, legacy_id: `${s.id}:${p.id}`, label: p.label, route: p.route, formulation: p.formulation, release: p.release,
    model: p.model ?? "temporal_proxy", absorption_lag_min: p.absorptionLagMin, absorption_lag_max: p.absorptionLagMax,
    effect_onset_min: p.effectOnsetMin, effect_onset_max: p.effectOnsetMax, tmax_min: p.tmaxMin, tmax_max: p.tmaxMax,
    half_life_min: p.halfLifeMin, half_life_max: p.halfLifeMax, effect_duration_min: p.effectDurationMin, effect_duration_max: p.effectDurationMax,
    subjective_total_min: p.subjectiveTotalMin ?? null, subjective_total_max: p.subjectiveTotalMax ?? null,
    come_up_min: p.comeUpDurationMin ?? null, come_up_max: p.comeUpDurationMax ?? null,
    peak_duration_min: p.peakDurationMin ?? null, peak_duration_max: p.peakDurationMax ?? null,
    plateau_min: p.plateauDurationMin ?? null, plateau_max: p.plateauDurationMax ?? null,
    steady_state_min: p.steadyStateMin ?? null, steady_state_max: p.steadyStateMax ?? null, steady_state_source: p.steadyStateSource ?? "",
    offset_duration_min: p.offsetDurationMin ?? null, offset_duration_max: p.offsetDurationMax ?? null,
    after_effects_min: p.afterEffectsMin ?? null, after_effects_max: p.afterEffectsMax ?? null,
    ka_per_min: p.absorptionRatePerMinute ?? null, dose_scaling: p.doseScaling, dose_range_min: p.doseRangeMin, dose_range_max: p.doseRangeMax,
    dose_range_unit: p.doseRangeUnit, reference_dose: p.referenceDose, superposition_validated: Boolean(p.superpositionValidated),
    confidence: p.confidence, population: p.population, source: p.source, model_source: p.modelSource ?? "", limitations: p.limitations,
    notes: p.notes, effect_timeline_source: p.effectTimelineSource ?? "", effect_timeline_confidence: p.effectTimelineConfidence ?? "nao_verificado",
    effect_timeline_limitations: p.effectTimelineLimitations ?? "",
  }));
  const targets: Insert<"pharmacodynamic_targets">[] = (s.targetActions ?? []).filter((t) => t.target?.trim()).map((t) => {
    const affinity = numOrNull(t.affinityValue);
    return {
      ...base, legacy_id: `${s.id}:${t.id}`, target: t.target, system: t.system ?? "", action: t.action ?? "",
      affinity_metric: t.affinityMetric ?? "", affinity_value: affinity, potency_text: t.potencyValue ?? "", efficacy_text: t.efficacy ?? "",
      selectivity: t.selectivity ?? "", experimental_context: t.experimentalContext ?? "", confidence: t.evidence || "desconhecida",
      source_text: t.source ?? "",
      functional_notes: [t.functionalNotes, affinity === null && t.affinityValue ? `Afinidade (texto original): ${t.affinityValue}` : ""].filter(Boolean).join(" "),
      target_type: /transport|SERT|NET|DAT/i.test(t.target) ? "transportador" : /CYP|MAO|COMT|enzim/i.test(t.target) ? "enzima" : "receptor",
    };
  });
  const formulations: Insert<"substance_formulations">[] = (s.formulations ?? []).map((f) => ({
    ...base, legacy_id: `${s.id}:${f.id}`, label: f.presentation, presentation: f.presentation, ...(f.route ? { route:f.route } : {}), release_mechanism: f.releaseMechanism,
    absorption_notes: f.absorptionNotes, food_effect: f.foodEffect, manipulation_cautions: f.manipulationCautions, source_text: f.source,
  }));
  const sources: Insert<"evidence_sources">[] = (s.evidence ?? []).map((e) => ({
    ...base, legacy_id: `${s.id}:${e.id}`, title: e.title || e.url, authors: e.author, url: e.url, doi: e.doi ?? "", pmid: e.pmid ?? "",
    journal: e.journal ?? "", study_type: e.type, population: e.population ?? "", sample_size: e.sampleSize ?? "",
    evidence_level: e.strength, status: e.status, limitations: e.limitations ?? "", notes: e.notes,
    accessed_at: dateOrNull(e.accessedAt), year: numOrNull((e.publishedAt ?? "").slice(0, 4)),
    data_nature: /bula|label|prescribing/i.test(`${e.type} ${e.title}`) ? "bula" : /diretriz|guideline|guia/i.test(e.type) ? "diretriz" : /revis/i.test(e.type) ? "revisao_narrativa" : "nao_classificado",
  }));
  const params: Insert<"pharmacokinetic_parameters">[] = [
    ...Object.entries(s.pkProps ?? {}).filter(([, v]) => v?.text?.trim()).map(([k, v]) => ({
      ...base, legacy_id: `${s.id}:pkprop:${k}`, parameter: k, category: "texto descritivo", value_text: v.text, source_text: v.ref ?? "",
      data_nature: "nao_classificado",
    })),
    ...(s.scientificParameters ?? []).map((p) => ({
      ...base, legacy_id: `${s.id}:${p.id}`, parameter: p.name, category: p.group, unit: p.unit, route: p.route, formulation_label: p.formulation,
      notes: p.notes, value_numeric: p.numeric ? numOrNull(p.value) : null, value_text: p.numeric ? "" : p.value,
      source_text: p.reference?.url ?? p.reference?.title ?? "",
    })),
  ];
  const aliases: Insert<"substance_aliases">[] = [...new Map(
    s.brands.filter(Boolean).map((b) => [normalize(b), { substance_id: substanceId, alias: b, normalized: normalize(b), kind: "comercial" }]),
  ).values()];
  return { effects, curves, targets, formulations, sources, params, aliases };
}

export function ruleInsert(r: CanonRule, c: Common, raw: Record<string, unknown>, ownerSubstanceId: string | null): Insert<"interaction_rules"> {
  return {
    ...c, owner_substance_id: ownerSubstanceId, with_label: r.with, type: r.type, title: r.with,
    domain: r.domain ?? "não classificado", mechanism: r.mechanism, severity: severityFromLegacy(r.severity),
    evidence: r.evidence, evidence_quality: r.evidenceQuality ?? "não identificada", dose_relation: r.doseRelation ?? "",
    time_relation: r.timeRelation ?? "", route_formulation_relation: r.routeFormulationRelation ?? "",
    possible_benefits: r.possibleBenefits ?? "", possible_harms: r.possibleHarms ?? "", cardiovascular_effects: r.cardiovascularEffects ?? "",
    other_effects: r.otherEffects ?? "", evidence_summary: r.evidenceSummary ?? "", limitations: r.limitations ?? "",
    caution: r.caution, source: r.source, references: (r.references ?? []) as never, reviewed_at: dateOrNull(r.reviewedAt),
    review_status: r.reviewedAt ? "revisado" : "em_revisao",
    legacy_payload: { ...raw, _imported_at: new Date().toISOString(), _legacy_severity: r.severity } as never,
  };
}

export function doseInsert(d: CanonDose, c: Common, raw: Record<string, unknown>, substanceId: string | null, sessionId: string | null): Insert<"dose_entries"> {
  return {
    ...c, substance_id: substanceId, session_id: sessionId, substance_name: d.substanceName || "(sem nome)", amount: d.amount ?? "",
    unit: d.unit ?? "", formulation: d.formulation ?? "", route: d.route ?? "", at: d.at, timezone: d.timeZone ?? "",
    context: d.context ?? "", notes: d.notes ?? "", effects: d.effects ?? "", tolerance_context: d.toleranceContext ?? "",
    information_origin: "importado", is_dose_estimate: Boolean(d.isDoseEstimate), is_unknown_dose: Boolean(d.isUnknownDose),
    hidden_in_timeline: Boolean(d.hiddenInTimeline), is_background_med: Boolean(d.isBackgroundMed),
    estimated_dose_sd: d.estimatedDoseStandardDeviation ?? null, stomach_fullness: d.stomachFullness ?? null,
    source_label: d.sourceLabel ?? "", external_source_id: d.externalSourceId ?? null, tags: d.tags ?? [], volume_ml: d.volumeML ?? null,
    alcohol_beverage_type: d.alcoholBeverageType ?? "", alcohol_beverage_name: d.alcoholBeverageName ?? "",
    alcohol_container_volume_ml: numOrNull(d.alcoholContainerVolumeMl), alcohol_abv_percent: numOrNull(d.alcoholAbvPercent),
    alcohol_consumed_volume_ml: numOrNull(d.alcoholConsumedVolumeMl), alcohol_pure_ethanol_ml: d.alcoholPureEthanolMl ?? null,
    alcohol_ethanol_grams: d.alcoholEthanolGrams ?? null, demo: d.demo,
    legacy_payload: { ...raw, _imported_at: new Date().toISOString() } as never,
  };
}

export function vitalInsert(v: CanonVital, c: Common, raw: Record<string, unknown>): Insert<"vital_signs"> {
  return {
    ...c, at: v.at, sys: v.sys, dia: v.dia, hr: v.hr, rr: v.rr ?? null, spo2: v.spo2 ?? null, temperature: v.temperature ?? null,
    glucose: v.glucose ?? null, position: mapPosition(v.position), notes: [v.notes, v.position && mapPosition(v.position) === "nao_informado" ? `Posição original: ${v.position}` : ""].filter(Boolean).join(" · "),
    symptoms: v.symptoms ?? [], data_nature: "medido",
    legacy_payload: { ...raw, _imported_at: new Date().toISOString() } as never,
  };
}

export function journalInsert(j: JournalSession, c: Common, raw: Record<string, unknown>): Insert<"journal_entries"> {
  return {
    ...c, title: j.title, at: j.at || new Date().toISOString(), location: j.location, body: j.text, is_favorite: j.isFavorite,
    timed_notes: j.timedNotes as never, ratings: j.ratings as never, source_label: j.sourceLabel ?? "", external_source_id: j.externalSourceId ?? null,
    legacy_payload: { ...raw, _imported_at: new Date().toISOString() } as never,
  };
}

export function toleranceInsert(t: ToleranceRecord, c: Common, raw: Record<string, unknown>, substanceId: string | null): Insert<"tolerance_records"> {
  return {
    ...c, substance_id: substanceId, participant_kind: t.participant.kind, participant_value: t.participant.value, status: t.status,
    type: t.type, effect: t.effect, exposure_duration: t.exposureDuration, recorded_at: t.recordedAt || new Date().toISOString(), notes: t.notes,
    legacy_payload: raw as never,
  };
}

export function profilePatch(p: CanonProfile): Partial<Insert<"clinical_profiles">> {
  const age = numOrNull(p.age); const weight = numOrNull(p.weightKg);
  return {
    display_name: p.displayName ?? "", age: age === null ? null : Math.round(age), weight_kg: weight, renal: p.renal ?? "",
    hepatic: p.hepatic ?? "", cardiovascular: p.cardiovascular ?? "", respiratory: p.respiratory ?? "", seizures: p.seizures ?? "",
    qt: p.qt ?? "", pregnancy_lactation: p.pregnancyLactation ?? "", metabolic: p.metabolic ?? "", genotype: p.genotype ?? "",
    allergies: p.allergies ?? "", notes: p.notes ?? "",
  };
}

export function sourceInsert(s: CanonSource, c: Common, substanceId: string | null): Insert<"evidence_sources"> {
  return {
    ...c, substance_id: substanceId, title: s.title || s.url || "(sem título)", authors: s.author, url: s.url, doi: s.doi ?? "", pmid: s.pmid ?? "",
    journal: s.journal ?? "", study_type: s.type, population: s.population ?? "", evidence_level: s.strength, status: s.status,
    limitations: s.limitations ?? "", notes: s.notes, accessed_at: dateOrNull(s.accessedAt), year: numOrNull((s.publishedAt ?? "").slice(0, 4)),
  };
}

/** Só preenche campos vazios: nunca sobrescreve dados já presentes no perfil. */
export function mergeProfileFillEmpty(existing: Record<string, unknown> | null, patch: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === "" || v === undefined) continue;
    const cur = existing?.[k];
    if (cur === null || cur === undefined || cur === "") out[k] = v;
  }
  return out;
}
