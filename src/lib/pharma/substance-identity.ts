import type { DoseLog, KnowledgeTerm, RuleParticipant, Substance } from "./types";

export const normalizeIdentity = (value: string | null | undefined) => (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR").replace(/\s+/g, " ");
export const substanceAliases = (s: Substance) => {
  const values = [s.name, s.generic, ...s.synonyms, ...s.brands];
  const expanded = values.flatMap((value) => {
    const text = String(value ?? "");
    const withoutParenthetical = text.replace(/\\s*\\([^)]*\\)/g, "").trim();
    const parenthetical = [...text.matchAll(/\\(([^)]*)\\)/g)].map((match) => match[1] ?? "");
    return [text, withoutParenthetical, ...parenthetical];
  });
  return [...new Set(expanded.map(normalizeIdentity).filter(Boolean))];
};

export function identifyExposure(log: DoseLog, substances: Substance[]): { substance?: Substance; candidates: Substance[]; status: "recognized" | "ambiguous" | "unknown" } {
  const byId = substances.find((s) => s.id === log.substanceId);
  if (byId) return { substance: byId, candidates: [byId], status: "recognized" };
  const name = normalizeIdentity(log.substanceName);
  const exact = name ? substances.filter((s) => substanceAliases(s).includes(name)) : [];
  if (exact.length === 1) return { substance: exact[0], candidates: exact, status: "recognized" };
  if (exact.length > 1) return { candidates: exact, status: "ambiguous" };
  // Approximate matches are suggestions only, never automatic links.
  const candidates = name.length >= 4 ? substances.filter((s) => substanceAliases(s).some((alias) => alias.length >= 4 && (alias.includes(name) || name.includes(alias)))) : [];
  return { candidates, status: candidates.length ? "ambiguous" : "unknown" };
}

export function participantMatches(p: RuleParticipant, s: Substance, terms: KnowledgeTerm[] = []): boolean {
  if (p.kind === "substance") return p.value === s.id || substanceAliases(s).includes(normalizeIdentity(p.value));
  const name = normalizeIdentity(p.value);
  const aliases = new Set([name]);
  for (const term of terms.filter((t) => t.kind === "classe")) {
    const labels = [term.name, ...term.aliases].map(normalizeIdentity);
    if (labels.includes(name)) labels.forEach((label) => aliases.add(label));
  }
  return [s.drugClass, ...s.subclasses].some((label) => aliases.has(normalizeIdentity(label)));
}