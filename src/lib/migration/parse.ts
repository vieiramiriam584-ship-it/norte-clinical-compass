// Leitura de exportações (Base44 CSV/JSON, espaço de trabalho Norte v1, Piru, backup Norte v2)
// para um pacote canônico. Não inventa valores: campos ausentes permanecem vazios.
import type {
  ClinicalContext, CurveProfile, DoseLog, Effect, Evidence, JournalSession, KnowledgeRule, Interaction,
  PKEvent, RuleParticipant, SafetyItem, Substance, ToleranceRecord,
} from "@/lib/pharma/types";
import { parsePiruBackup } from "@/lib/pharma/piru-import";
import { bundleFromFracton, isFractonBackup } from "./fracton";

export const ENTITIES = [
  "Substance", "DoseEntry", "VitalSign", "InteractionRule", "ClinicalProfile", "ToleranceRecord", "JournalEntry", "EvidenceSource",
] as const;
export type EntityName = (typeof ENTITIES)[number];

export interface CanonMeta {
  legacyId: string;
  ownerId?: string;
  ownerEmail?: string;
  updatedAt?: string;
  raw: Record<string, unknown>;
}
export interface CanonItem<T> { meta: CanonMeta; value: T }

export interface CanonVital {
  sys: number | null; dia: number | null; hr: number | null; rr?: number | null; spo2?: number | null;
  temperature?: number | null; glucose?: number | null; at: string; position: string; notes: string; symptoms?: string[];
}
export interface CanonRule extends Interaction {
  participants: Array<RuleParticipant & { legacySubstanceId?: string }>;
  ownerSubstanceLegacyId?: string;
}
export interface CanonProfile extends ClinicalContext { displayName?: string; raw?: Record<string, unknown> }
export interface CanonSource extends Evidence { substanceLegacyId?: string }
export interface CanonDose extends DoseLog { substanceLegacyId?: string; sessionLegacyId?: string; alcoholAbv?: number | null; alcoholConsumedMl?: number | null }

export interface CanonBundle {
  sourceSystem: string;
  fileNames: string[];
  substances: CanonItem<Substance>[];
  doses: CanonItem<CanonDose>[];
  vitals: CanonItem<CanonVital>[];
  rules: CanonItem<CanonRule>[];
  profiles: CanonItem<CanonProfile>[];
  tolerance: CanonItem<ToleranceRecord>[];
  journal: CanonItem<JournalSession>[];
  sources: CanonItem<CanonSource>[];
  /** Backup Norte v2: linhas completas por tabela. */
  backupTables?: Record<string, Record<string, unknown>[]>;
  warnings: string[];
  /** Erros de validação que impedem a confirmação (ex.: versão de formato não suportada). */
  errors?: string[];
}

export const emptyBundle = (sourceSystem: string, fileNames: string[] = []): CanonBundle => ({
  sourceSystem, fileNames, substances: [], doses: [], vitals: [], rules: [], profiles: [], tolerance: [], journal: [], sources: [], warnings: [],
});

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

/** Busca um campo tolerando snake_case/camelCase. */
function pick(o: Rec, ...keys: string[]): unknown {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null && o[k] !== "") return o[k];
  return undefined;
}
const str = (v: unknown) => (v === undefined || v === null ? "" : typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : JSON.stringify(v));
const num = (v: unknown): number | null => {
  if (v === undefined || v === null || v === "") return null;
  const x = typeof v === "number" ? v : Number(String(v).trim().replace(",", "."));
  return Number.isFinite(x) ? x : null;
};
const bool = (v: unknown) => v === true || v === "true" || v === "TRUE" || v === 1 || v === "1";
function list(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(str).filter(Boolean);
  if (typeof v === "string" && v.trim()) {
    const t = v.trim();
    if (t.startsWith("[")) { try { return list(JSON.parse(t)); } catch { /* continua */ } }
    return t.split(/[;\n|]/).map((x) => x.trim()).filter(Boolean);
  }
  return [];
}
function json<T>(v: unknown, fallback: T): T {
  if (typeof v === "string") { try { return JSON.parse(v) as T; } catch { return fallback; } }
  return (v as T) ?? fallback;
}
function iso(v: unknown): string {
  if (v === undefined || v === null || v === "") return "";
  const d = typeof v === "number" ? new Date(v) : new Date(String(v));
  return Number.isFinite(d.getTime()) ? d.toISOString() : "";
}

function meta(o: Rec, fallbackId: string): CanonMeta {
  return {
    legacyId: str(pick(o, "id", "_id", "legacy_id") ?? fallbackId),
    ownerId: str(pick(o, "created_by_id", "owner_id", "user_id")) || undefined,
    ownerEmail: str(pick(o, "created_by", "owner_email", "created_by_email")).toLowerCase() || undefined,
    updatedAt: iso(pick(o, "updated_date", "updated_at", "updatedAt")) || undefined,
    raw: o,
  };
}

// ---------- CSV ----------
export function parseCSV(text: string): Rec[] {
  const clean = text.replace(/^\uFEFF/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const delim = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = []; let cell = ""; let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]!;
    if (quoted) {
      if (c === '"') { if (clean[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell); cell = ""; if (row.some((x) => x !== "")) rows.push(row); row = [];
    } else cell += c;
  }
  row.push(cell); if (row.some((x) => x !== "")) rows.push(row);
  const [header, ...body] = rows;
  if (!header) return [];
  return body.map((r) => {
    const o: Rec = {};
    header.forEach((h, i) => {
      const raw = r[i] ?? "";
      const t = raw.trim();
      o[h.trim()] = (t.startsWith("[") || t.startsWith("{")) ? json(t, raw) : raw;
    });
    return o;
  });
}

export function detectEntity(fileName: string, sample?: Rec): EntityName | null {
  const f = fileName.toLowerCase().replace(/[^a-z]/g, "");
  const map: Array<[EntityName, RegExp]> = [
    ["DoseEntry", /doseentr|dose/], ["VitalSign", /vitalsign|vital|sinais/], ["InteractionRule", /interactionrule|interac/],
    ["ClinicalProfile", /clinicalprofile|perfil/], ["ToleranceRecord", /tolerance|toleranc/], ["JournalEntry", /journal|diario/],
    ["EvidenceSource", /evidence|fonte|source/], ["Substance", /substance|substanc/],
  ];
  for (const [e, re] of map) if (re.test(f)) return e;
  if (sample) {
    if ("substance_name" in sample || "amount" in sample) return "DoseEntry";
    if ("sys" in sample && "dia" in sample) return "VitalSign";
    if ("participants" in sample || "with_label" in sample) return "InteractionRule";
    if ("drug_class" in sample || "generic" in sample) return "Substance";
  }
  return null;
}

// ---------- Conversores por entidade ----------
function toCurve(c: Rec, i: number): CurveProfile {
  const g = (...k: string[]) => num(pick(c, ...k));
  return {
    id: str(pick(c, "id") ?? `curve-${i}`), label: str(pick(c, "label")), route: str(pick(c, "route")),
    formulation: str(pick(c, "formulation")), release: str(pick(c, "release")),
    absorptionLagMin: g("absorptionLagMin", "absorption_lag_min"), absorptionLagMax: g("absorptionLagMax", "absorption_lag_max"),
    effectOnsetMin: g("effectOnsetMin", "effect_onset_min"), effectOnsetMax: g("effectOnsetMax", "effect_onset_max"),
    tmaxMin: g("tmaxMin", "tmax_min"), tmaxMax: g("tmaxMax", "tmax_max"),
    halfLifeMin: g("halfLifeMin", "half_life_min"), halfLifeMax: g("halfLifeMax", "half_life_max"),
    effectDurationMin: g("effectDurationMin", "effect_duration_min"), effectDurationMax: g("effectDurationMax", "effect_duration_max"),
    subjectiveTotalMin: g("subjectiveTotalMin"), subjectiveTotalMax: g("subjectiveTotalMax"),
    comeUpDurationMin: g("comeUpDurationMin"), comeUpDurationMax: g("comeUpDurationMax"),
    peakDurationMin: g("peakDurationMin"), peakDurationMax: g("peakDurationMax"),
    offsetDurationMin: g("offsetDurationMin"), offsetDurationMax: g("offsetDurationMax"),
    afterEffectsMin: g("afterEffectsMin"), afterEffectsMax: g("afterEffectsMax"),
    effectTimelineSource: str(pick(c, "effectTimelineSource")), effectTimelineConfidence: (str(pick(c, "effectTimelineConfidence")) || "nao_verificado") as CurveProfile["confidence"],
    effectTimelineLimitations: str(pick(c, "effectTimelineLimitations")),
    doseScaling: (str(pick(c, "doseScaling", "dose_scaling")) || "shape_only") as CurveProfile["doseScaling"],
    doseRangeMin: g("doseRangeMin", "dose_range_min"), doseRangeMax: g("doseRangeMax", "dose_range_max"),
    doseRangeUnit: str(pick(c, "doseRangeUnit", "dose_range_unit")), referenceDose: g("referenceDose", "reference_dose"),
    confidence: (str(pick(c, "confidence")) || "nao_verificado") as CurveProfile["confidence"],
    population: str(pick(c, "population")), source: str(pick(c, "source")), limitations: str(pick(c, "limitations")),
    notes: str(pick(c, "notes")), model: (str(pick(c, "model")) || "temporal_proxy") as CurveProfile["model"],
    absorptionRatePerMinute: g("absorptionRatePerMinute", "ka_per_min"), superpositionValidated: bool(pick(c, "superpositionValidated")),
    modelSource: str(pick(c, "modelSource", "model_source")),
  };
}
function toEffect(e: Rec, i: number): Effect {
  return {
    id: str(pick(e, "id") ?? `eff-${i}`), name: str(pick(e, "name", "effect_name")), category: str(pick(e, "category")),
    score: Math.max(0, Math.min(100, num(pick(e, "score", "intensity")) ?? 0)), context: str(pick(e, "context")),
    onset: str(pick(e, "onset")), duration: str(pick(e, "duration")),
    confidence: (str(pick(e, "confidence")) || "desconhecida") as Effect["confidence"], source: str(pick(e, "source")),
  };
}
function toEvidence(e: Rec, i: number): Evidence {
  return {
    id: str(pick(e, "id") ?? `ev-${i}`), url: str(pick(e, "url")), title: str(pick(e, "title")), author: str(pick(e, "author", "authors")),
    accessedAt: str(pick(e, "accessedAt", "accessed_at")), type: str(pick(e, "type", "study_type")),
    strength: (str(pick(e, "strength", "evidence_level")) || "desconhecida") as Evidence["strength"], notes: str(pick(e, "notes")),
    status: (str(pick(e, "status")) || "nao_verificado") as Evidence["status"], publishedAt: str(pick(e, "publishedAt", "year")),
    journal: str(pick(e, "journal")), pmid: str(pick(e, "pmid")), doi: str(pick(e, "doi")), design: str(pick(e, "design")),
    population: str(pick(e, "population")), sampleSize: str(pick(e, "sampleSize", "sample_size")), limitations: str(pick(e, "limitations")),
  };
}
function toInteraction(r: Rec, i: number): Interaction {
  return {
    id: str(pick(r, "id") ?? `int-${i}`), with: str(pick(r, "with", "with_label")), type: str(pick(r, "type")),
    mechanism: str(pick(r, "mechanism")), severity: (str(pick(r, "severity")) || "desconhecida") as Interaction["severity"],
    evidence: (str(pick(r, "evidence")) || "nao_verificado") as Interaction["evidence"], caution: str(pick(r, "caution")),
    source: str(pick(r, "source")), reviewedAt: str(pick(r, "reviewedAt", "reviewed_at")),
    possibleBenefits: str(pick(r, "possibleBenefits", "possible_benefits")), possibleHarms: str(pick(r, "possibleHarms", "possible_harms")),
    cardiovascularEffects: str(pick(r, "cardiovascularEffects", "cardiovascular_effects")), otherEffects: str(pick(r, "otherEffects", "other_effects")),
    evidenceSummary: str(pick(r, "evidenceSummary", "evidence_summary")), limitations: str(pick(r, "limitations")),
    domain: (str(pick(r, "domain")) || undefined) as Interaction["domain"], evidenceQuality: (str(pick(r, "evidenceQuality", "evidence_quality")) || undefined) as Interaction["evidenceQuality"],
    doseRelation: str(pick(r, "doseRelation", "dose_relation")), timeRelation: str(pick(r, "timeRelation", "time_relation")),
    routeFormulationRelation: str(pick(r, "routeFormulationRelation", "route_formulation_relation")),
    references: json<Rec[]>(pick(r, "references"), []).filter(isRec).map(toEvidence),
  };
}

export function substanceFromRecord(o: Rec): Substance {
  const adv = json<Rec>(pick(o, "advanced"), {});
  const a = (k: string) => (Array.isArray(adv[k]) ? adv[k] : Array.isArray(o[k]) ? o[k] : []) as never[];
  return {
    id: str(pick(o, "id")), demo: bool(o.demo), archived: bool(o.archived),
    sourceStatus: (str(pick(o, "source_status", "sourceStatus")) || "nao_verificado") as Substance["sourceStatus"],
    name: str(pick(o, "name")) || "(sem nome)", generic: str(pick(o, "generic")), synonyms: list(o.synonyms), brands: list(o.brands),
    drugClass: str(pick(o, "drug_class", "drugClass")), subclasses: list(o.subclasses), mechanism: str(o.mechanism),
    targets: list(o.targets), indications: str(o.indications), forms: list(o.forms), routes: list(o.routes),
    presentation: str(o.presentation), release: list(o.release), profileNotes: str(pick(o, "profile_notes", "profileNotes")),
    sourceLinks: list(pick(o, "source_links", "sourceLinks")),
    targetActions: a("targetActions"), metabolicFactors: a("metabolicFactors"), metabolites: a("metabolites"),
    pharmacogenomics: a("pharmacogenomics"), neuropsychopharm: a("neuropsychopharm"), formulations: a("formulations"),
    clinicalUses: a("clinicalUses"), monitoring: a("monitoring"), exposureResponse: a("exposureResponse"),
    populationNotes: a("populationNotes"), scientificParameters: a("scientificParameters"),
    curveProfiles: json<Rec[]>(pick(o, "curve_profiles", "curveProfiles"), []).filter(isRec).map(toCurve),
    pk: json<PKEvent[]>(pick(o, "pk_events", "pk"), []),
    pkProps: json<Record<string, { text: string; ref: string }>>(pick(o, "pk_props", "pkProps") ?? adv.pkProps, {}),
    benefits: json<Rec[]>(o.benefits, []).filter(isRec).map(toEffect),
    adverse: json<Rec[]>(o.adverse, []).filter(isRec).map(toEffect),
    safety: json<Record<string, SafetyItem>>(o.safety, {}),
    contraindications: str(o.contraindications), warnings: str(o.warnings), emergencySigns: str(pick(o, "emergency_signs", "emergencySigns")),
    allergies: str(o.allergies), interactions: json<Rec[]>(o.interactions, []).filter(isRec).map(toInteraction),
    evidence: json<Rec[]>(o.evidence, []).filter(isRec).map(toEvidence), tags: list(o.tags), notes: str(o.notes),
    custom: json(o.custom, []), history: [], createdAt: iso(pick(o, "created_date", "createdAt")), updatedAt: iso(pick(o, "updated_date", "updatedAt")),
  };
}

export function doseFromRecord(o: Rec): CanonDose {
  return {
    id: str(pick(o, "id")), demo: bool(o.demo), substanceId: null, substanceLegacyId: str(pick(o, "substance_id", "substanceId")) || undefined,
    sessionLegacyId: str(pick(o, "session_id", "sessionId")) || undefined,
    substanceName: str(pick(o, "substance_name", "substanceName")), amount: str(o.amount), unit: str(o.unit),
    formulation: str(o.formulation), route: str(o.route), at: iso(pick(o, "at", "date")), context: str(o.context), notes: str(o.notes),
    effects: str(o.effects), toleranceContext: str(pick(o, "tolerance_context", "toleranceContext")),
    isDoseEstimate: bool(pick(o, "is_dose_estimate", "isDoseEstimate")), isUnknownDose: bool(pick(o, "is_unknown_dose", "isUnknownDose")),
    hiddenInTimeline: bool(pick(o, "hidden_in_timeline", "hiddenInTimeline")), isBackgroundMed: bool(pick(o, "is_background_med", "isBackgroundMed")),
    sourceLabel: str(pick(o, "source_label", "sourceLabel")), externalSourceId: str(pick(o, "external_source_id", "externalSourceId")) || undefined,
    tags: list(o.tags), volumeML: num(pick(o, "volume_ml", "volumeML")),
    estimatedDoseStandardDeviation: num(pick(o, "estimated_dose_sd", "estimatedDoseStandardDeviation")),
    stomachFullness: str(pick(o, "stomach_fullness", "stomachFullness")) || null, timeZone: str(pick(o, "timezone", "timeZone")),
    alcoholBeverageType: str(pick(o, "alcohol_beverage_type", "alcoholBeverageType")),
    alcoholBeverageName: str(pick(o, "alcohol_beverage_name", "alcoholBeverageName")),
    alcoholContainerVolumeMl: str(pick(o, "alcohol_container_volume_ml", "alcoholContainerVolumeMl")),
    alcoholAbvPercent: str(pick(o, "alcohol_abv_percent", "alcoholAbvPercent")),
    alcoholConsumedVolumeMl: str(pick(o, "alcohol_consumed_volume_ml", "alcoholConsumedVolumeMl")),
    alcoholPureEthanolMl: num(pick(o, "alcohol_pure_ethanol_ml", "alcoholPureEthanolMl")),
    alcoholEthanolGrams: num(pick(o, "alcohol_ethanol_grams", "alcoholEthanolGrams")),
  };
}

export function vitalFromRecord(o: Rec): CanonVital {
  return {
    sys: num(o.sys), dia: num(o.dia), hr: num(o.hr), rr: num(pick(o, "rr")), spo2: num(pick(o, "spo2")),
    temperature: num(pick(o, "temperature", "temp")), glucose: num(pick(o, "glucose")),
    at: iso(pick(o, "at", "date")), position: str(o.position), notes: str(o.notes), symptoms: list(o.symptoms),
  };
}

export function ruleFromRecord(o: Rec, i = 0): CanonRule {
  const parts = json<unknown[]>(o.participants, []).map((p): CanonRule["participants"][number] | null => {
    if (typeof p === "string") return { kind: "substance", value: p, legacySubstanceId: p };
    if (!isRec(p)) return null;
    const kind = str(p.kind) === "class" ? "class" : "substance";
    const value = str(pick(p, "value", "name", "substance_id", "id"));
    return { kind, value, legacySubstanceId: kind === "substance" ? value : undefined };
  }).filter((p): p is NonNullable<typeof p> => Boolean(p && p.value));
  return { ...toInteraction(o, i), participants: parts };
}

export function profileFromRecord(o: Rec): CanonProfile {
  const s = (...k: string[]) => str(pick(o, ...k));
  return {
    displayName: s("display_name", "displayName", "name"), age: s("age"), weightKg: s("weight_kg", "weightKg", "weight"),
    renal: s("renal", "renal_function"), hepatic: s("hepatic", "hepatic_function"), cardiovascular: s("cardiovascular"),
    respiratory: s("respiratory"), seizures: s("seizures"), qt: s("qt"), pregnancyLactation: s("pregnancy_lactation", "pregnancyLactation"),
    metabolic: s("metabolic"), genotype: s("genotype"), allergies: s("allergies"), notes: s("notes"),
    tolerances: json<ToleranceRecord[]>(pick(o, "tolerances"), []), raw: o,
  };
}

export function toleranceFromRecord(o: Rec): ToleranceRecord {
  const p = json<Rec>(pick(o, "participant"), {});
  return {
    id: str(o.id), participant: { kind: str(p.kind) === "class" ? "class" : "substance", value: str(pick(p, "value") ?? pick(o, "substance_id", "substance_name")) },
    status: (str(o.status) || "desconhecida") as ToleranceRecord["status"], recordedAt: iso(pick(o, "recorded_at", "recordedAt")),
    exposureDuration: str(pick(o, "exposure_duration", "exposureDuration")), type: (str(o.type) || "não determinada") as ToleranceRecord["type"],
    effect: str(o.effect), notes: str(o.notes),
  };
}

export function journalFromRecord(o: Rec): JournalSession {
  return {
    id: str(o.id), title: str(o.title), at: iso(pick(o, "at", "date", "created_date")), location: str(o.location),
    text: str(pick(o, "text", "body", "content")), isFavorite: bool(pick(o, "is_favorite", "isFavorite")),
    timedNotes: json(pick(o, "timed_notes", "timedNotes"), []), ratings: json(o.ratings, []),
    sourceLabel: str(pick(o, "source_label", "sourceLabel")), externalSourceId: str(pick(o, "external_source_id", "externalSourceId")) || undefined,
  };
}

export function sourceFromRecord(o: Rec, i = 0): CanonSource {
  return { ...toEvidence(o, i), substanceLegacyId: str(pick(o, "substance_id", "substanceId")) || undefined };
}

export function addEntityRecords(bundle: CanonBundle, entity: EntityName, records: Rec[]) {
  records.forEach((o, i) => {
    const m = meta(o, `${entity}-${i}`);
    switch (entity) {
      case "Substance": bundle.substances.push({ meta: m, value: substanceFromRecord(o) }); break;
      case "DoseEntry": bundle.doses.push({ meta: m, value: doseFromRecord(o) }); break;
      case "VitalSign": bundle.vitals.push({ meta: m, value: vitalFromRecord(o) }); break;
      case "InteractionRule": bundle.rules.push({ meta: m, value: ruleFromRecord(o, i) }); break;
      case "ClinicalProfile": bundle.profiles.push({ meta: m, value: profileFromRecord(o) }); break;
      case "ToleranceRecord": bundle.tolerance.push({ meta: m, value: toleranceFromRecord(o) }); break;
      case "JournalEntry": bundle.journal.push({ meta: m, value: journalFromRecord(o) }); break;
      case "EvidenceSource": bundle.sources.push({ meta: m, value: sourceFromRecord(o, i) }); break;
    }
  });
}

/** Espaço de trabalho Norte v1 (exportação JSON do app anterior). */
export function bundleFromWorkspaceV1(data: Rec, fileName: string): CanonBundle {
  const b = emptyBundle("norte_workspace_v1", [fileName]);
  const m = (o: Rec, i: number, kind: string): CanonMeta => ({ legacyId: str(o.id ?? `${kind}-${i}`), raw: o, updatedAt: iso(o.updatedAt) || undefined });
  json<Rec[]>(data.substances, []).forEach((o, i) => b.substances.push({ meta: m(o, i, "s"), value: substanceFromRecord(o) }));
  json<Rec[]>(data.logs, []).forEach((o, i) => b.doses.push({ meta: m(o, i, "d"), value: doseFromRecord(o) }));
  json<Rec[]>(data.vitals, []).forEach((o, i) => b.vitals.push({ meta: m(o, i, "v"), value: vitalFromRecord(o) }));
  json<Rec[]>(data.sessions, []).forEach((o, i) => b.journal.push({ meta: m(o, i, "j"), value: journalFromRecord(o) }));
  json<Rec[]>(data.interactionRules, []).forEach((o, i) => b.rules.push({ meta: m(o, i, "r"), value: ruleFromRecord(o, i) }));
  if (isRec(data.clinicalContext)) {
    const ctx = data.clinicalContext as Rec;
    b.profiles.push({ meta: { legacyId: "clinical-context", raw: ctx }, value: { ...profileFromRecord(ctx), displayName: str(isRec(data.settings) ? (data.settings as Rec).displayName : "") } });
    json<Rec[]>(ctx.tolerances, []).forEach((o, i) => b.tolerance.push({ meta: m(o, i, "t"), value: toleranceFromRecord(o) }));
  }
  const demoCount = b.substances.filter((s) => s.value.demo).length + b.doses.filter((d) => d.value.demo).length;
  if (demoCount) b.warnings.push(`${demoCount} registro(s) marcados como demonstração no arquivo; serão ignorados.`);
  return b;
}

export interface ParsedFile { name: string; entity: EntityName | null; records: Rec[]; kind: "csv" | "json" }

/** Lê arquivos enviados e monta o pacote canônico com o formato detectado. */
export function buildBundle(files: Array<{ name: string; text: string; entityOverride?: EntityName | null }>, options: {fractonOffset?:string} = {}): { bundle: CanonBundle; parsed: ParsedFile[] } {
  const parsed: ParsedFile[] = [];
  let bundle: CanonBundle | null = null;
  const warnings: string[] = [];
  for (const f of files) {
    const lower = f.name.toLowerCase();
    if (lower.endsWith(".csv")) {
      const records = parseCSV(f.text);
      const entity = f.entityOverride ?? detectEntity(f.name, records[0]);
      parsed.push({ name: f.name, entity, records, kind: "csv" });
      continue;
    }
    let data: unknown;
    try { data = JSON.parse(f.text); } catch { warnings.push(`${f.name}: JSON inválido.`); continue; }
    if (isRec(data) && data.format === "norte_backup_v2" && isRec(data.tables)) {
      bundle = emptyBundle("norte_backup", [f.name]);
      bundle.backupTables = data.tables as Record<string, Rec[]>;
      continue;
    }
    if (isFractonBackup(data)) { bundle = bundleFromFracton(data, f.name, options.fractonOffset ?? "-03:00"); continue; }
    if (isRec(data) && Array.isArray(data.substances) && Array.isArray(data.logs)) { bundle = bundleFromWorkspaceV1(data, f.name); continue; }
    if (isRec(data) && (Array.isArray(data.experiences) || (Array.isArray(data.sessions) && (data.piruExportVersion === 2 || typeof data.appVersion === "string")))) {
      const preview = parsePiruBackup(data);
      bundle = emptyBundle("piru", [f.name]);
      preview.sessions.forEach((s) => bundle!.journal.push({ meta: { legacyId: s.id, raw: s as unknown as Rec }, value: s }));
      preview.logs.forEach((l) => bundle!.doses.push({ meta: { legacyId: l.id, raw: l as unknown as Rec }, value: { ...l, substanceId: null, sessionLegacyId: l.sessionId } }));
      if (preview.skipped) bundle.warnings.push(`${preview.skipped} item(ns) do diário foram ignorados por estarem incompletos.`);
      continue;
    }
    if (isRec(data) && ENTITIES.some((e) => Array.isArray(data[e]))) {
      for (const e of ENTITIES) if (Array.isArray(data[e])) parsed.push({ name: `${f.name} › ${e}`, entity: e, records: (data[e] as unknown[]).filter(isRec), kind: "json" });
      continue;
    }
    if (Array.isArray(data)) {
      const records = data.filter(isRec);
      parsed.push({ name: f.name, entity: f.entityOverride ?? detectEntity(f.name, records[0]), records, kind: "json" });
      continue;
    }
    warnings.push(`${f.name}: formato não reconhecido.`);
  }
  if (!bundle) {
    bundle = emptyBundle("base44", files.map((f) => f.name));
    for (const p of parsed) if (p.entity) addEntityRecords(bundle, p.entity, p.records);
    for (const p of parsed) if (!p.entity) warnings.push(`${p.name}: entidade não identificada; escolha a entidade para incluir.`);
  }
  bundle.warnings.push(...warnings);
  return { bundle, parsed };
}

export interface OwnerGroup { key: string; email?: string; ownerId?: string; counts: Record<string, number> }

export function ownerGroups(bundle: CanonBundle): OwnerGroup[] {
  const groups = new Map<string, OwnerGroup>();
  const lists: Array<[string, CanonItem<unknown>[]]> = [
    ["Substance", bundle.substances], ["DoseEntry", bundle.doses], ["VitalSign", bundle.vitals], ["InteractionRule", bundle.rules],
    ["ClinicalProfile", bundle.profiles], ["ToleranceRecord", bundle.tolerance], ["JournalEntry", bundle.journal], ["EvidenceSource", bundle.sources],
  ];
  for (const [entity, items] of lists) for (const item of items) {
    const key = ownerKey(item.meta);
    const g = groups.get(key) ?? { key, email: item.meta.ownerEmail, ownerId: item.meta.ownerId, counts: {} };
    g.counts[entity] = (g.counts[entity] ?? 0) + 1;
    groups.set(key, g);
  }
  return [...groups.values()];
}
export const ownerKey = (m: CanonMeta) => m.ownerEmail || m.ownerId || "sem_proprietario";
