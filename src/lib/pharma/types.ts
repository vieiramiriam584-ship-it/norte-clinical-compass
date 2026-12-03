export type SourceStatus = "verificado" | "parcial" | "nao_verificado";
export type RiskLevel = "desconhecido" | "baixo" | "moderado" | "alto" | "nao_aplicavel";
export type TimeUnit = "minutos" | "horas" | "dias" | "semanas";

export interface PKEvent {
  id: string;
  label: string;
  min: number | null;
  max: number | null;
  unit: TimeUnit;
  notes: string;
  ref: string;
  optional: boolean;
}

export interface Effect {
  id: string;
  name: string;
  category: string;
  score: number;
  context: string;
  onset: string;
  duration: string;
  confidence: "desconhecida" | "baixa" | "moderada" | "alta";
  source: string;
}

export interface Interaction {
  id: string;
  with: string;
  type: string;
  mechanism: string;
  severity: "desconhecida" | "leve" | "moderada" | "grave" | "contraindicada";
  evidence: SourceStatus;
  caution: string;
  source: string;
  reviewedAt: string;
  possibleBenefits?: string;
  possibleHarms?: string;
  cardiovascularEffects?: string;
  otherEffects?: string;
  evidenceSummary?: string;
  limitations?: string;
  domain?: "PK" | "PD" | "misto" | "não classificado";
  evidenceQuality?: EvidenceQuality;
  doseRelation?: string;
  timeRelation?: string;
  routeFormulationRelation?: string;
  references?: Evidence[];
}

export interface Evidence {
  id: string;
  url: string;
  title: string;
  author: string;
  accessedAt: string;
  type: string;
  strength: "desconhecida" | "baixa" | "moderada" | "alta";
  notes: string;
  status: SourceStatus;
  publishedAt?: string;
  journal?: string;
  pmid?: string;
  doi?: string;
  design?: string;
  population?: string;
  sampleSize?: string;
  limitations?: string;
  conflictOfInterest?: string;
}

export interface SafetyItem {
  level: RiskLevel;
  note: string;
  source: string;
}

export interface HistoryEntry {
  at: string;
  summary: string;
  snapshot: string; // JSON da versão anterior
}


export interface TargetAction {
  id: string;
  target: string;
  system: string;
  action: string;
  affinityValue: string;
  affinityMetric: string;
  potencyValue: string;
  efficacy: string;
  selectivity: string;
  functionalNotes: string;
  experimentalContext: string;
  evidence: string;
  source: string;
}

export interface MetabolicFactor {
  id: string;
  kind: "enzyme" | "transporter";
  name: string;
  role: string;
  effect: string;
  contribution: string;
  clinicalRelevance: string;
  source: string;
}

export interface MetaboliteProfile {
  id: string;
  name: string;
  active: boolean;
  formationPathway: string;
  pharmacologicalActivity: string;
  elimination: string;
  relevance: string;
  source: string;
  halfLifeMin?: number | null;
  halfLifeMax?: number | null;
  formationHalfLifeMin?: number | null;
  formationLagMin?: number | null;
  modelProfileId?: string;
  modelEnabled?: boolean;
}

export interface PharmacogenomicNote {
  id: string;
  gene: string;
  variant: string;
  phenotype: string;
  functionalEffect: string;
  evidence: string;
  clinicalContext: string;
  source: string;
}

export interface NeuropsychopharmNote {
  id: string;
  system: string;
  targetOrCircuit: string;
  acuteEffects: string;
  chronicAdaptation: string;
  discontinuation: string;
  clinicalTranslation: string;
  limitations: string;
  source: string;
}

export interface FormulationDetail {
  id: string;
  /** Via explícita para evitar que formas intranasais/IV caiam no default oral do banco. */
  route?: string;
  presentation: string;
  releaseMechanism: string;
  absorptionNotes: string;
  foodEffect: string;
  manipulationCautions: string;
  source: string;
}

export interface ClinicalUse {
  id: string;
  indication: string;
  regulatoryStatus: string;
  population: string;
  evidenceLevel: string;
  responseLatency: string;
  outcomeMeasures: string;
  limitations: string;
  source: string;
}

export interface MonitoringItem {
  id: string;
  parameter: string;
  rationale: string;
  baseline: string;
  followup: string;
  frequency: string;
  referenceContext: string;
  interpretationLimits: string;
  source: string;
}

export interface PopulationConsideration {
  id: string;
  population: string;
  pharmacokinetics: string;
  pharmacodynamics: string;
  risks: string;
  evidenceLimitations: string;
  source: string;
}

export interface ExposureResponseProfile {
  id: string;
  exposureMetric: string;
  concentrationWindow: string;
  responseMeasure: string;
  relationship: string;
  timeCourse: string;
  population: string;
  confounders: string;
  limitations: string;
  source: string;
}

/** Parâmetros de curva publicados para uma via/formulação específica. Todos os tempos são minutos. */
export interface CurveProfile {
  formulationId?: string | null;
  id: string;
  label: string;
  route: string;
  formulation: string;
  release: string;
  absorptionLagMin: number | null;
  absorptionLagMax: number | null;
  effectOnsetMin: number | null;
  effectOnsetMax: number | null;
  tmaxMin: number | null;
  tmaxMax: number | null;
  halfLifeMin: number | null;
  halfLifeMax: number | null;
  effectDurationMin: number | null;
  effectDurationMax: number | null;
  /** Subjective effect stages (minutes, after administration); distinct from PK Tmax/half-life. */
  subjectiveTotalMin?: number | null;
  subjectiveTotalMax?: number | null;
  comeUpDurationMin?: number | null;
  comeUpDurationMax?: number | null;
  peakDurationMin?: number | null;
  peakDurationMax?: number | null;
  /** Optional subjective plateau IN ADDITION to peak, not a Cmax plateau. */
  plateauDurationMin?: number | null;
  plateauDurationMax?: number | null;
  /** Chronic repeated-dose state; never used in an individual single-dose curve. */
  steadyStateMin?: number | null;
  steadyStateMax?: number | null;
  steadyStateSource?: string;
  offsetDurationMin?: number | null;
  offsetDurationMax?: number | null;
  afterEffectsMin?: number | null;
  afterEffectsMax?: number | null;
  effectTimelineSource?: string;
  effectTimelineConfidence?: SourceStatus;
  effectTimelineLimitations?: string;
  doseScaling: "shape_only" | "proportional_in_range" | "not_estimable";
  doseRangeMin: number | null;
  doseRangeMax: number | null;
  doseRangeUnit: string;
  referenceDose: number | null;
  confidence: SourceStatus;
  population: string;
  source: string;
  limitations: string;
  notes: string;
  model?: "temporal_proxy" | "first_order";
  absorptionRatePerMinute?: number | null;
  superpositionValidated?: boolean;
  modelSource?: string;
}

export type EvidenceQuality = "alta" | "moderada" | "baixa" | "muito limitada" | "teórica ou mecanística" | "não identificada";
export type AnalysisConfidence = "alta" | "moderada" | "baixa" | "inconclusiva";
export interface RuleParticipant { kind: "substance" | "class"; value: string }
/** Explicit multi-participant rules are never inferred by chaining binary rules. */
export interface KnowledgeRule extends Interaction {
  participants: RuleParticipant[];
}
export interface ScientificParameter {
  id: string;
  group: "absorção" | "distribuição" | "metabolismo" | "eliminação" | "acumulação" | "PD" | "identificação";
  name: string;
  value: string;
  unit: string;
  numeric?: boolean;
  route: string;
  formulation: string;
  notes: string;
  reference?: Evidence;
}
export interface ToleranceRecord {
  id: string;
  participant: RuleParticipant;
  status: "presente" | "ausente" | "desconhecida";
  recordedAt: string;
  exposureDuration: string;
  type: "farmacodinâmica" | "farmacocinética" | "cruzada" | "não determinada";
  effect: string;
  notes: string;
}
export interface ClinicalContext {
  age?: string;
  weightKg?: string;
  renal?: string;
  hepatic?: string;
  cardiovascular?: string;
  respiratory?: string;
  seizures?: string;
  qt?: string;
  pregnancyLactation?: string;
  metabolic?: string;
  genotype?: string;
  allergies?: string;
  notes?: string;
  tolerances?: ToleranceRecord[];
}
export interface KnowledgeTerm {
  id: string;
  kind: "classe" | "mecanismo PK" | "mecanismo PD" | "receptor" | "enzima" | "transportador";
  name: string;
  aliases: string[];
  notes: string;
  source: string;
}

/** Revisão humana de um par de exposições históricas; não é recomendação de conduta. */
export interface InteractionReview {
  id: string;
  key: string;
  logAId: string;
  logBId: string;
  status: "pendente" | "revisado" | "inconclusivo";
  note: string;
  reviewedAt: string;
  snapshot: string;
}

export interface Substance {
  id: string;
  demo: boolean;
  archived: boolean;
  sourceStatus: SourceStatus;
  name: string;
  generic: string;
  synonyms: string[];
  brands: string[];
  drugClass: string;
  subclasses: string[];
  mechanism: string;
  targets: string[];
  indications: string;
  forms: string[];
  routes: string[];
  presentation: string;
  release: string[];
  profileNotes: string;
  sourceLinks: string[];
  targetActions?: TargetAction[];
  metabolicFactors?: MetabolicFactor[];
  metabolites?: MetaboliteProfile[];
  pharmacogenomics?: PharmacogenomicNote[];
  neuropsychopharm?: NeuropsychopharmNote[];
  formulations?: FormulationDetail[];
  clinicalUses?: ClinicalUse[];
  monitoring?: MonitoringItem[];
  exposureResponse?: ExposureResponseProfile[];
  curveProfiles?: CurveProfile[];
  populationNotes?: PopulationConsideration[];
  /** Qualitative reference knowledge; null intensity is never converted to a measured zero. */
  qualitativeEffects?: import("./qualitative-effects").QualitativeEffect[];
  qualitativeEffectOrigin?: "referencia_embutida" | "ficha_pessoal";
  pk: PKEvent[];
  pkProps: Record<string, { text: string; ref: string }>;
  benefits: Effect[];
  adverse: Effect[];
  safety: Record<string, SafetyItem>;
  contraindications: string;
  warnings: string;
  emergencySigns: string;
  allergies: string;
  interactions: Interaction[];
  evidence: Evidence[];
  tags: string[];
  notes: string;
  custom: { key: string; value: string }[];
  history: HistoryEntry[];
  createdAt: string;
  updatedAt: string;
  scientificParameters?: ScientificParameter[];
}

/** Identity frozen when the exposure was registered; never read from today's product card. */
export interface RecordedProductIdentity {
  id?: string;
  versionAt?: string;
  label?: string;
  presentation?: string;
  route?: string;
  release?: string;
  technology?: string;
}

export interface DoseLog {
  formulationId?: string | null;
  structuredProduct?: boolean;
  recordedProduct?: RecordedProductIdentity;
  id: string;
  demo: boolean;
  substanceId: string | null;
  sessionId?: string;
  substanceName: string;
  amount: string;
  unit: string;
  formulation: string;
  route: string;
  at: string;
  context: string;
  notes: string;
  effects: string;
  /** Massa declarada, pureza e intensidade percebida; não representa Cmax nem dose segura. */
  effectiveDose?: unknown;
  /** Contexto de tolerância informado; não reduz automaticamente a gravidade do risco. */
  toleranceContext?: string;
  /** Metadados de importação externa; não representam orientação clínica. */
  sourceLabel?: string;
  externalSourceId?: string;
  isDoseEstimate?: boolean;
  estimatedDoseStandardDeviation?: number | null;
  stomachFullness?: string | null;
  hiddenInTimeline?: boolean;
  isUnknownDose?: boolean;
  isBackgroundMed?: boolean;
  tags?: string[];
  volumeML?: number | null;
  timeZone?: string;
  /** Original user-entered fields for an alcoholic beverage exposure. */
  alcoholBeverageType?: string;
  alcoholBeverageName?: string;
  alcoholContainerVolumeMl?: string;
  alcoholAbvPercent?: string;
  alcoholConsumedVolumeMl?: string;
  /** Derived ethanol amount; recalculated from the original fields on edit. */
  alcoholPureEthanolMl?: number | null;
  alcoholEthanolGrams?: number | null;
}

export interface Vital {
  id: string;
  demo: boolean;
  sys: number;
  dia: number;
  hr: number | null;
  at: string;
  position: string;
  notes: string;
}

export interface Settings {
  displayName: string;
  units: string[];
  effectCategories: string[];
  tags: string[];
  releaseTypes: string[];
}

export interface JournalSession {
  id: string;
  title: string;
  at: string;
  location: string;
  text: string;
  isFavorite: boolean;
  timedNotes: Array<{ at: string | null; text: string }>;
  ratings: Array<{ label: string; value: string }>;
  sourceLabel?: string;
  externalSourceId?: string;
}

export interface AppData {
  version: 1;
  sessions?: JournalSession[];
  substances: Substance[];
  logs: DoseLog[];
  vitals: Vital[];
  settings: Settings;
  interactionReviews?: InteractionReview[];
  clinicalContext?: ClinicalContext;
  interactionRules?: KnowledgeRule[];
  knowledgeTerms?: KnowledgeTerm[];
}
