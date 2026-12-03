import {buildReferenceSubstances} from "./catalog-seeds";
import type { AppData, Interaction, KnowledgeRule, Substance } from "./types";
import { normalizeIdentity, participantMatches, substanceAliases } from "./substance-identity";

function legacyMatch(rule: Interaction, target: Substance): boolean {
  const label = normalizeIdentity(rule.with);
  if (!label) return false;
  // Match full aliases even when followed by punctuation in a compound label.
  const normalizedLabel = label.replace(/[^a-z0-9]+/g, " ").trim();
  if (substanceAliases(target).some((alias) => {
    const normalizedAlias = alias.replace(/[^a-z0-9]+/g, " ").trim();
    return normalizedAlias.length >= 3 && (" " + normalizedLabel + " ").includes(" " + normalizedAlias + " ");
  })) return true;
  return [target.drugClass, ...target.subclasses].map(normalizeIdentity).filter((x) => x.length >= 5).some((item) => label === item || (` ${label} `).includes(` ${item} `));
}

let catalog: Substance[] | undefined;
function catalogMatch(substance: Substance) {
  catalog ??= buildReferenceSubstances();
  const exact = catalog.find(s=>s.id===substance.id);
  if (exact) return exact;
  const identity = [substance.generic,substance.name].map(normalizeIdentity).filter(Boolean);
  const candidates = catalog.filter(s=>substanceAliases(s).some(alias=>identity.includes(alias)));
  return candidates.length===1 ? candidates[0] : undefined;
}

export function findPairRules(a: Substance, b: Substance, data: AppData): Interaction[] {
  const structured = (data.interactionRules ?? []).filter((r) => r.participants.length === 2 && (
    (r.participants[0] && r.participants[1] && participantMatches(r.participants[0], a, data.knowledgeTerms) && participantMatches(r.participants[1], b, data.knowledgeTerms)) ||
    (r.participants[0] && r.participants[1] && participantMatches(r.participants[0], b, data.knowledgeTerms) && participantMatches(r.participants[1], a, data.knowledgeTerms))
  ));
  const all = [...structured, ...a.interactions.filter((r) => legacyMatch(r, b)), ...b.interactions.filter((r) => legacyMatch(r, a))];
  // Use documented pair rules even when a personal card has no local interaction entries.
  const refA=catalogMatch(a), refB=catalogMatch(b);
  if(refA && refB && refA.id!==refB.id) {
    all.push(...refA.interactions.filter(r=>r.source?.trim() && legacyMatch(r,refB)),
      ...refB.interactions.filter(r=>r.source?.trim() && legacyMatch(r,refA)));
  }
  return all.filter((r, i) => all.findIndex((other) => other.id === r.id) === i);
}

export function ruleDomain(rule: Interaction): NonNullable<Interaction["domain"]> {
  if (rule.domain) return rule.domain;
  const type = normalizeIdentity(rule.type);
  if (/misto|pk.*pd|pd.*pk/.test(type)) return "misto";
  if (/\bpk\b|farmacocinetic/.test(type)) return "PK";
  if (/\bpd\b|farmacodinamic/.test(type)) return "PD";
  return "não classificado";
}

export function mechanismContext(a: Substance, b: Substance): string[] {
  const result: string[] = [];
  for (const fa of a.metabolicFactors ?? []) for (const fb of b.metabolicFactors ?? []) {
    if (normalizeIdentity(fa.name) && normalizeIdentity(fa.name) === normalizeIdentity(fb.name)) result.push(`${fa.name}: ${a.name} (${fa.role || "papel desconhecido"}); ${b.name} (${fb.role || "papel desconhecido"}). Compartilhar enzima/transportador não demonstra interação clínica.`);
  }
  for (const ta of a.targetActions ?? []) for (const tb of b.targetActions ?? []) {
    if (normalizeIdentity(ta.target) && normalizeIdentity(ta.target) === normalizeIdentity(tb.target)) result.push(`${ta.target}: ${ta.action || "ação desconhecida"} × ${tb.action || "ação desconhecida"}. Convergência/antagonismo molecular não quantifica efeito clínico ou sinergia.`);
  }
  return [...new Set(result)];
}

/** Matches distinct substances to explicit participants; never creates inferred triple rules. */
export function matchMultipleRule(rule: KnowledgeRule, substances: Substance[], data: AppData): Substance[] | null {
  if (rule.participants.length < 3) return null;
  const search = (index: number, chosen: Substance[]): Substance[] | null => {
    if (index === rule.participants.length) return chosen;
    const participant = rule.participants[index];
    if (!participant) return null;
    for (const s of substances) {
      if (chosen.some((c) => c.id === s.id) || !participantMatches(participant, s, data.knowledgeTerms)) continue;
      const found = search(index + 1, [...chosen, s]);
      if (found) return found;
    }
    return null;
  };
  return search(0, []);
}