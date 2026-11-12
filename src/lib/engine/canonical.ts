// Identidade canônica das interações: a combinação é definida pelos ingredientes ativos
// (IDs de substância ou classes normalizadas), independentemente da ordem, de sinônimos,
// nomes comerciais, via ou formulação. Uma substância nunca "interage consigo mesma".
import { normalize, severityRank } from "@/lib/domain";
import type { ParticipantRow, RuleRow, SubstanceRow, AliasRow } from "@/lib/db/workspace";

export type ParticipantToken = string; // "s:<uuid>" | "c:<classe normalizada>" | "n:<nome não vinculado>"

export function participantToken(p: { kind: string; substance_id?: string | null; value?: string | null }): ParticipantToken | null {
  if (p.substance_id) return `s:${p.substance_id}`;
  const v = normalize(p.value ?? "");
  if (!v) return null;
  return p.kind === "class" ? `c:${v}` : `n:${v}`;
}

/** Chave ordenada; null quando há menos de 2 participantes distintos (ex.: cocaína + cocaína). */
export function canonicalKey(tokens: Array<ParticipantToken | null | undefined>): string | null {
  const distinct = [...new Set(tokens.filter((t): t is string => Boolean(t)))].sort();
  return distinct.length >= 2 ? distinct.join("+") : null;
}

export function pairKey(a: string, b: string): string | null {
  return canonicalKey([`s:${a}`, `s:${b}`]);
}

export function ruleCanonicalKey(rule: Pick<RuleRow, "id">, participants: ParticipantRow[]): string | null {
  return canonicalKey(participants.filter((p) => p.rule_id === rule.id).map(participantToken));
}

/** Índice de sinônimos/nomes comerciais → id único de substância (ambíguos não resolvem). */
export function aliasResolver(subs: Pick<SubstanceRow, "id" | "name" | "generic" | "synonyms" | "brands">[], aliases: Pick<AliasRow, "substance_id" | "normalized">[] = []) {
  const idx = new Map<string, Set<string>>();
  const add = (k: string, id: string) => { if (!k) return; const s = idx.get(k) ?? new Set<string>(); s.add(id); idx.set(k, s); };
  for (const s of subs) for (const v of [s.name, s.generic, ...(s.synonyms ?? []), ...(s.brands ?? [])]) {
    if (!v) continue;
    add(normalize(v), s.id);
    add(normalize(v.replace(/\s*\([^)]*\)/g, "")), s.id);
  }
  for (const a of aliases) add(a.normalized, a.substance_id);
  return (label: string): string | null => {
    const hit = idx.get(normalize(label)) ?? idx.get(normalize(label.replace(/\s*\([^)]*\)/g, "")));
    return hit && hit.size === 1 ? [...hit][0]! : null;
  };
}

export interface UnifyUpdate {
  ruleId: string;
  patch: Partial<Pick<RuleRow, "canonical_key" | "archived" | "merged_into_id" | "change_reason" | "review_status" | "references" | "limitations">>;
  addParticipant?: { substance_id: string; value: string; position: number };
  reason: "chave" | "duplicata" | "autointeracao" | "consolidacao";
}
export interface UnifyPlan {
  updates: UnifyUpdate[];
  groups: Array<{ key: string; keepId: string; mergedIds: string[]; conflict: boolean }>;
  selfRules: string[];
}

type Ref = { url?: string; title?: string; [k: string]: unknown };
const refKey = (r: Ref) => normalize(String(r.url || r.title || JSON.stringify(r)));

/** Consolida referências repetidas (mesma URL/título). */
export function mergeReferences(...lists: unknown[]): Ref[] {
  const out = new Map<string, Ref>();
  for (const list of lists) for (const r of Array.isArray(list) ? (list as Ref[]) : []) {
    if (!r || typeof r !== "object") continue;
    const k = refKey(r);
    if (!out.has(k)) out.set(k, r);
  }
  return [...out.values()];
}

/**
 * Plano de unificação (puro): calcula a chave canônica de cada regra ativa, vincula regras antigas
 * baseadas em rótulo ao ID da outra substância quando o rótulo é inequívoco, arquiva (sem apagar)
 * autointerações e duplicatas, e consolida referências na regra mantida. Conflitos de gravidade
 * vão para revisão — a gravidade nunca é escolhida automaticamente.
 */
export function planUnification(rules: RuleRow[], participants: ParticipantRow[], subs: SubstanceRow[], aliases: AliasRow[] = []): UnifyPlan {
  const resolve = aliasResolver(subs, aliases);
  const updates: UnifyUpdate[] = [];
  const selfRules: string[] = [];
  const keyed = new Map<string, RuleRow[]>();
  for (const r of rules.filter((x) => !x.archived)) {
    const parts = participants.filter((p) => p.rule_id === r.id);
    const tokens = parts.map(participantToken);
    let added: UnifyUpdate["addParticipant"];
    if (parts.length < 2 && r.owner_substance_id && r.with_label) {
      const other = resolve(r.with_label);
      if (other && other === r.owner_substance_id) {
        selfRules.push(r.id);
        updates.push({ ruleId: r.id, reason: "autointeracao", patch: { archived: true, change_reason: "Autointeração arquivada: uma substância não forma regra A+B consigo mesma (exposições repetidas são analisadas como série)." } });
        continue;
      }
      if (other) {
        if (!tokens.includes(`s:${r.owner_substance_id}`)) tokens.push(`s:${r.owner_substance_id}`);
        tokens.push(`s:${other}`);
        added = { substance_id: other, value: r.with_label, position: parts.length };
      }
    }
    const distinctSubs = new Set(tokens.filter((t) => t?.startsWith("s:")));
    if (parts.length >= 2 && distinctSubs.size === 1 && tokens.every((t) => t?.startsWith("s:"))) {
      selfRules.push(r.id);
      updates.push({ ruleId: r.id, reason: "autointeracao", patch: { archived: true, change_reason: "Autointeração arquivada: participantes resolvem para a mesma substância." } });
      continue;
    }
    const key = canonicalKey(tokens);
    if (!key) continue;
    if (r.canonical_key !== key || added) updates.push({ ruleId: r.id, reason: "chave", patch: { canonical_key: key }, addParticipant: added });
    const g = keyed.get(key) ?? [];
    g.push(r);
    keyed.set(key, g);
  }
  const groups: UnifyPlan["groups"] = [];
  for (const [key, list] of keyed) {
    if (list.length < 2) continue;
    // Mantém a regra mais completa (mais campos preenchidos); empate → a mais antiga.
    const filled = (r: RuleRow) => [r.mechanism, r.possible_harms, r.caution, r.evidence_summary, r.limitations, r.source, r.cardiovascular_effects].filter((v) => v?.trim()).length;
    const sorted = [...list].sort((a, b) => filled(b) - filled(a) || Date.parse(a.created_at) - Date.parse(b.created_at));
    const keep = sorted[0]!;
    const merged = sorted.slice(1);
    const severities = new Set(list.map((r) => r.severity));
    const conflict = severities.size > 1;
    const refs = mergeReferences(keep.references, ...merged.map((m) => m.references), ...merged.map((m) => (m.source ? [{ title: m.source, url: m.source.startsWith("http") ? m.source : "" }] : [])));
    const keepPatch: UnifyUpdate["patch"] = { references: refs as never, canonical_key: key };
    if (conflict) {
      keepPatch.review_status = "em_revisao";
      const ranks = list.map((r) => `${r.severity} (rank ${severityRank(r.severity)})`).join(", ");
      keepPatch.limitations = [keep.limitations, `Conflito na unificação: regras de origem com gravidades diferentes (${ranks}); revisar antes de considerar a gravidade final.`].filter(Boolean).join(" ");
    }
    const existing = updates.find((u) => u.ruleId === keep.id);
    if (existing) existing.patch = { ...existing.patch, ...keepPatch };
    else updates.push({ ruleId: keep.id, reason: "consolidacao", patch: keepPatch });
    for (const m of merged) {
      const u = updates.find((x) => x.ruleId === m.id);
      const patch = { canonical_key: key, archived: true, merged_into_id: keep.id, change_reason: "Unificada: mesma combinação canônica (dados preservados nesta regra arquivada)." };
      if (u) { u.patch = { ...u.patch, ...patch }; u.reason = "duplicata"; }
      else updates.push({ ruleId: m.id, reason: "duplicata", patch });
    }
    groups.push({ key, keepId: keep.id, mergedIds: merged.map((m) => m.id), conflict });
  }
  return { updates, groups, selfRules };
}
