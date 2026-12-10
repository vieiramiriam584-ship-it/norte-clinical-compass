import type { Insert, ParticipantRow, RuleRow, SubstanceRow, Update, Workspace } from "@/lib/db/workspace";
import type { Json } from "@/integrations/supabase/types";
import { aliasResolver, canonicalKey, ruleCanonicalKey } from "@/lib/engine/canonical";
import {
  CLINICAL_KNOWLEDGE_REVIEWED_AT, CLINICAL_KNOWLEDGE_SOURCE, CLINICAL_KNOWLEDGE_VERSION,
  CURATED_INTERACTIONS, CURATED_MONOGRAPHS, curatedMonographFor, knowledgeSources, knowledgeSourceText,
  type CuratedInteraction, type CuratedMonograph,
} from "./curated-pharmacology";
import { hasQualitativeEffects, objectValue, readQualitativeEffects } from "./qualitative-effects";

export type KnowledgeWorkspace = Pick<Workspace, "substances" | "aliases" | "rules" | "participants">;
export interface SubstanceKnowledgePreview {
  monograph: CuratedMonograph; rows: SubstanceRow[];
  status: "pending" | "installed" | "preserved" | "missing" | "ambiguous";
}
export interface RuleKnowledgePreview {
  definition: CuratedInteraction; substanceIds: string[]; existing: RuleRow[]; legacyId: string;
  status: "pending" | "supplement" | "installed" | "preserved" | "incomplete" | "missing";
  supplement?: { row: RuleRow; fields: string[]; preservedFields: string[]; patch: Update<"interaction_rules"> };
}
export interface ClinicalKnowledgePlan {
  version: string; substances: SubstanceKnowledgePreview[]; rules: RuleKnowledgePreview[];
}

const SUPPLEMENT_FIELDS = ["mechanism", "dose_relation", "time_relation", "route_formulation_relation", "possible_benefits", "possible_harms",
  "cardiovascular_effects", "respiratory_effects", "neurological_effects", "clinical_relevance", "modifying_factors", "assessment_conduct",
  "non_neutralization_note", "caution", "limitations", "evidence_summary", "source"] as const;
const packageAnnotation = (row: RuleRow, id: string) => (Array.isArray(row.references) ? row.references : [row.references])
  .some(ref => objectValue(objectValue(ref).curatedKnowledge).catalogId === id);

function ruleSupplement(item: RuleKnowledgePreview): RuleKnowledgePreview["supplement"] {
  if (item.existing.length !== 1) return undefined;
  const row = item.existing[0]!;
  if (row.archived || row.merged_into_id || packageAnnotation(row, item.definition.id)) return undefined;
  const reference = curatedRuleInsert(item, row.user_id, "");
  const fields = SUPPLEMENT_FIELDS.filter(key => !row[key]?.trim() && Boolean(String(reference[key] ?? "").trim()));
  if (!fields.length) return undefined;
  const patch = Object.fromEntries(fields.map(key => [key, reference[key]])) as Update<"interaction_rules">;
  return { row, fields, patch, preservedFields: SUPPLEMENT_FIELDS.filter(key => !fields.includes(key)) };
}

function existingKey(rule: RuleRow, ws: KnowledgeWorkspace, resolveAlias: (name: string) => string | null): string | null {
  const structured = ruleCanonicalKey(rule, ws.participants);
  if (structured) return structured;
  if (rule.canonical_key) return rule.canonical_key;
  if (!rule.owner_substance_id || !rule.with_label) return null;
  const other = resolveAlias(rule.with_label);
  return other ? canonicalKey([`s:${rule.owner_substance_id}`, `s:${other}`]) : null;
}

/** Pure review plan. It neither creates clinical rules nor changes any personal profile. */
export function buildClinicalKnowledgePlan(ws: KnowledgeWorkspace): ClinicalKnowledgePlan {
  const resolveAlias = aliasResolver(ws.substances, ws.aliases);
  const storedKeys = new Map(ws.rules.map(rule => [rule.id, existingKey(rule, ws, resolveAlias)]));
  const substances: SubstanceKnowledgePreview[] = CURATED_MONOGRAPHS.map(monograph => {
    const rows = ws.substances.filter(s => !s.archived && !s.demo && curatedMonographFor(s)?.id === monograph.id);
    const effects = rows.length === 1 ? readQualitativeEffects(rows[0]!.pd_profile) : undefined;
    const status = !rows.length ? "missing" : rows.length > 1 ? "ambiguous" : effects === undefined ? "pending"
      : effects.some(e => e.provenance?.catalogId === monograph.id) ? "installed" : "preserved";
    return { monograph, rows, status };
  });
  const rules: RuleKnowledgePreview[] = CURATED_INTERACTIONS.map(definition => {
    const matches = definition.participants.map(id => substances.find(s => s.monograph.id === id)!);
    const substanceIds = matches.every(s => s.rows.length === 1) ? matches.map(s => s.rows[0]!.id) : [];
    // A formulation-specific personal duplicate must be resolved explicitly, not picked by order.
    const key = canonicalKey(substanceIds.map(id => `s:${id}`));
    const legacyId = `clinical-knowledge:${definition.id}:${[...substanceIds].sort().join("+")}`;
    const own = ws.rules.filter(r => r.source_system === CLINICAL_KNOWLEDGE_SOURCE && r.legacy_id === legacyId);
    const existing = own.length ? own : key ? ws.rules.filter(r => storedKeys.get(r.id) === key) : [];
    const incomplete = own.some(r => objectValue(r.legacy_payload).package_state === "staging");
    const status = !key ? "missing" : incomplete ? "incomplete" : own.length ? "installed" : existing.length ? "preserved" : "pending";
    const item: RuleKnowledgePreview = { definition, substanceIds, existing, legacyId, status };
    const supplement = status === "preserved" ? ruleSupplement(item) : undefined;
    return supplement ? { ...item, status: "supplement", supplement } : item;
  });
  return { version: CLINICAL_KNOWLEDGE_VERSION, substances, rules };
}

const asJson = (value: object): NonNullable<Json> => value as NonNullable<Json>;
export function qualitativeProfilePatch(row: SubstanceRow, monograph: CuratedMonograph, appliedAt: string): Update<"substances"> {
  if (hasQualitativeEffects(row.pd_profile)) return {};
  return {
    pd_profile: asJson({ ...objectValue(row.pd_profile), qualitative_effects: structuredClone(monograph.effects),
      knowledge_package: { id: monograph.id, version: CLINICAL_KNOWLEDGE_VERSION, reviewedAt: CLINICAL_KNOWLEDGE_REVIEWED_AT, appliedAt } }),
    change_reason: `Aplicação explícita de referências PD qualitativas ${CLINICAL_KNOWLEDGE_VERSION}`,
  };
}

function rulePayload(item: RuleKnowledgePreview, state: "staging" | "complete", appliedAt: string): Json {
  return asJson({ catalog_id: item.definition.id, catalog_version: CLINICAL_KNOWLEDGE_VERSION,
    source_reviewed_at: CLINICAL_KNOWLEDGE_REVIEWED_AT, package_state: state, applied_at: appliedAt });
}
export function curatedRuleInsert(item: RuleKnowledgePreview, userId: string, appliedAt: string): Insert<"interaction_rules"> {
  const r = item.definition;
  return {
    user_id: userId, source_system: CLINICAL_KNOWLEDGE_SOURCE, legacy_id: item.legacyId,
    canonical_key: canonicalKey(item.substanceIds.map(id => `s:${id}`)), title: r.title, with_label: r.title,
    type: "Farmacodinâmica", interaction_types: ["Farmacodinâmica"], domain: "PD", severity: r.severity,
    evidence: r.evidenceQuality === "alta" ? "verificado" : "parcial", evidence_quality: r.evidenceQuality,
    evidence_summary: r.evidenceSummary, mechanism: r.mechanism, dose_relation: r.doseRelation, time_relation: r.timeRelation,
    route_formulation_relation: r.routeFormulationRelation, possible_benefits: r.benefits, possible_harms: r.harms,
    cardiovascular_effects: r.cardiovascular, respiratory_effects: r.respiratory, neurological_effects: r.neurological,
    clinical_relevance: "Referência contextual do conjunto de substâncias; não determina a probabilidade ou a resposta individual.",
    modifying_factors: "Via, apresentação, doses e horários reais, função orgânica, comorbidades, outras exposições e resposta observada.",
    assessment_conduct: "Relacionar evidência e aplicabilidade ao caso; confrontar curvas válidas com relatos e medidas, sem atribuir causalidade automaticamente.",
    non_neutralization_note: "Efeitos opostos podem coexistir. Menor percepção de um efeito não comprova neutralização dos demais riscos.",
    caution: "Sem limiar de dose segura ou intervalo de redosagem derivado deste registro.",
    limitations: r.limitations, source: knowledgeSourceText(r.sourceIds), references: asJson(knowledgeSources(r.sourceIds)),
    // Incomplete rules cannot influence an assessment while their participants are being written.
    archived: true, review_status: "rascunho", reviewed_at: null,
    legacy_payload: rulePayload(item, "staging", appliedAt), change_reason: `Preparação do pacote ${CLINICAL_KNOWLEDGE_VERSION}`,
  };
}

/** Dependency boundary: the app binds these to its authenticated, RLS-protected workspace helpers. */
export interface KnowledgePackageStore {
  userId: string;
  reload: () => Promise<KnowledgeWorkspace>;
  updateSubstance: (id: string, patch: Update<"substances">, revision: string) => Promise<SubstanceRow>;
  insertRule: (row: Insert<"interaction_rules">) => Promise<RuleRow>;
  insertParticipants: (rows: Insert<"interaction_participants">[]) => Promise<ParticipantRow[]>;
  updateRule: (id: string, patch: Update<"interaction_rules">, revision: string) => Promise<RuleRow>;
  /** Delete only the just-created revision; a concurrent edit must fail closed. */
  deleteCreatedRule: (id: string, revision: string) => Promise<void>;
}
export interface KnowledgeApplyReport {
  profilesApplied: number; rulesApplied: number; rulesSupplemented: number; preserved: number;
  errors: Array<{ item: string; message: string; rollbackFailed?: boolean }>;
}

/** Called only by an explicit user action. Retrying never refreshes or overwrites an installed copy. */
export async function applyClinicalKnowledgePlan(plan: ClinicalKnowledgePlan, store: KnowledgePackageStore, appliedAt = new Date().toISOString()): Promise<KnowledgeApplyReport> {
  if (plan.version !== CLINICAL_KNOWLEDGE_VERSION) throw new Error("A versão do pacote mudou. Reabra a prévia antes de aplicar.");
  let latest = await store.reload();
  const report: KnowledgeApplyReport = { profilesApplied: 0, rulesApplied: 0, rulesSupplemented: 0, preserved: 0, errors: [] };
  const ids = new Set(plan.substances.flatMap(s => s.rows.map(r => r.id)));
  if (!store.userId || latest.substances.some(s => ids.has(s.id) && s.user_id !== store.userId)
    || plan.substances.some(s => s.rows.some(r => r.user_id !== store.userId))) {
    throw new Error("A prévia não pertence à sessão autenticada atual. Recarregue o workspace.");
  }
  for (const preview of plan.substances) {
    if (preview.status !== "pending") { if (preview.rows.length === 1) report.preserved++; continue; }
    const original = preview.rows[0]!;
    const current = latest.substances.find(s => s.id === original.id && !s.archived && !s.demo);
    if (!current || curatedMonographFor(current)?.id !== preview.monograph.id) {
      report.errors.push({ item: preview.monograph.name, message: "Vínculo da substância mudou; nenhuma edição aplicada." }); continue;
    }
    if (hasQualitativeEffects(current.pd_profile)) { report.preserved++; continue; }
    if (!original.updated_at || current.updated_at !== original.updated_at) {
      report.errors.push({ item: current.name, message: "A ficha mudou após a prévia. Recarregue e revise; nenhum campo foi sobrescrito." }); continue;
    }
    try {
      const saved = await store.updateSubstance(current.id, qualitativeProfilePatch(current, preview.monograph, appliedAt), original.updated_at);
      latest = { ...latest, substances: latest.substances.map(s => s.id === saved.id ? saved : s) };
      report.profilesApplied++;
    } catch (e) { report.errors.push({ item: current.name, message: (e as Error).message }); }
  }
  for (const preview of plan.rules) {
    if (preview.status === "supplement" && preview.supplement) {
      const before = preview.supplement.row;
      const current = latest.rules.find(r => r.id === before.id);
      if (current && packageAnnotation(current, preview.definition.id)) { report.preserved++; continue; }
      if (!current || current.archived || current.user_id !== store.userId || current.updated_at !== before.updated_at || !before.updated_at) {
        report.errors.push({ item: preview.definition.title, message: "A regra mudou depois da prévia; o complemento não foi aplicado." }); continue;
      }
      try {
        const priorReferences = Array.isArray(current.references) ? current.references : current.references == null ? [] : [current.references];
        const additions = knowledgeSources(preview.definition.sourceIds).map((source, index) => ({ ...source,
          ...(index === 0 ? { curatedKnowledge: { catalogId: preview.definition.id, version: CLINICAL_KNOWLEDGE_VERSION,
            fields: preview.supplement!.fields, appliedAt, sourceReviewedAt: CLINICAL_KNOWLEDGE_REVIEWED_AT } } : {}),
        }));
        const saved = await store.updateRule(before.id, { ...preview.supplement.patch,
          references: asJson([...priorReferences, ...additions]), change_reason: `Complemento curado apenas dos campos vazios: ${preview.supplement.fields.join(", ")}`,
        }, before.updated_at);
        latest = { ...latest, rules: latest.rules.map(r => r.id === saved.id ? saved : r) };
        report.rulesSupplemented++;
      } catch (e) { report.errors.push({ item: preview.definition.title, message: (e as Error).message }); }
      continue;
    }
    if (preview.status !== "pending") { if (preview.existing.length) report.preserved++; continue; }
    const current = buildClinicalKnowledgePlan(latest).rules.find(r => r.definition.id === preview.definition.id)!;
    if (current.status === "installed" || current.status === "preserved" || current.status === "supplement") { report.preserved++; continue; }
    if (current.status !== "pending" || current.legacyId !== preview.legacyId) {
      report.errors.push({ item: preview.definition.title, message: "Participantes ou estado da regra mudaram. Reabra a prévia." }); continue;
    }
    let created: RuleRow | undefined;
    try {
      created = await store.insertRule(curatedRuleInsert(preview, store.userId, appliedAt));
      const participants = await store.insertParticipants(preview.substanceIds.map((id, position) => ({
        rule_id: created!.id, user_id: store.userId, kind: "substance", substance_id: id, position,
        value: latest.substances.find(s => s.id === id)!.name,
      })));
      if (participants.length !== preview.substanceIds.length) throw new Error("Nem todos os participantes foram persistidos.");
      const saved = await store.updateRule(created.id, { archived: false, review_status: "revisado", reviewed_at: appliedAt.slice(0, 10),
        legacy_payload: rulePayload(preview, "complete", appliedAt), change_reason: `Pacote ${CLINICAL_KNOWLEDGE_VERSION} aplicado pelo usuário após prévia` }, created.updated_at);
      latest = { ...latest, rules: [...latest.rules, saved], participants: [...latest.participants, ...participants] };
      report.rulesApplied++;
    } catch (e) {
      let rollbackFailed = false;
      let message = (e as Error).message;
      if (created) {
        try { await store.deleteCreatedRule(created.id, created.updated_at); }
        catch (rollback) { rollbackFailed = true; message += ` A remoção da regra incompleta também falhou: ${(rollback as Error).message}. Revise o registro antes de tentar novamente.`; }
      }
      report.errors.push({ item: preview.definition.title, message, ...(rollbackFailed ? { rollbackFailed } : {}) });
    }
  }
  return report;
}
