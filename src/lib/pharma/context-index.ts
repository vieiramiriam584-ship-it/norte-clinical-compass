import type { AppData, Substance } from "./types";
import { normalizeIdentity, substanceAliases } from "./substance-identity";

export type NarrativeSourceKind = "sessão" | "nota temporizada" | "exposição" | "sinal vital";

export type NarrativeAssertion = "relatado" | "negado" | "incerto";

export interface NarrativeTopicFinding {
  topic: string;
  assertion: NarrativeAssertion;
}

export interface NarrativeContextEntry {
  id: string;
  sourceKind: NarrativeSourceKind;
  sourceId: string;
  at: string;
  text: string;
  mentionedSubstances: string[];
  reportedTopics: string[];
  topicFindings: NarrativeTopicFinding[];
  timeReferences: string[];
  hasUnresolvedMention: boolean;
}

const TOPICS: Array<[string, RegExp]> = [
  ["sonolência", /\b(sonolencia|sono|sedacao|sedado|sonolento)\b/i],
  ["tontura", /\b(tontura|vertigem|instabilidade)\b/i],
  ["palpitações", /\b(palpitacao|palpitacoes|taquicardia|coracao acelerado)\b/i],
  ["dor torácica", /\b(dor no peito|dor toracica|aperto no peito)\b/i],
  ["falta de ar", /\b(falta de ar|dispneia|dificuldade para respirar)\b/i],
  ["náusea/vômito", /\b(nausea|enjoo|vomito|vomitos)\b/i],
  ["ansiedade/agitação", /\b(ansiedade|ansioso|agitacao|inquietacao|panico)\b/i],
  ["confusão", /\b(confusao|desorientacao|memoria falha)\b/i],
  ["tremor", /\b(tremor|tremores)\b/i],
  ["cefaleia", /\b(cefaleia|dor de cabeca|enxaqueca)\b/i],
  ["alteração do sono", /\b(ins[oô]nia|insonia|dificuldade para dormir|pesadelo)\b/i],
  ["alteração do humor", /\b(tristeza|euforia|irritabilidade|humor deprimido|anedonia)\b/i],
  ["alteração cognitiva", /\b(memoria|concentracao|lentidao cognitiva|dificuldade de raciocinio)\b/i],
];

function normalizedText(value: string): string {
  return normalizeIdentity(value).replace(/[^a-z0-9]+/g, " ").trim();
}

function findMentions(text: string, substances: Substance[]): string[] {
  const normalized = " " + normalizedText(text) + " ";
  const found = new Set<string>();
  for (const substance of substances.filter((item) => !item.archived && !item.demo)) {
    const matches = substanceAliases(substance)
      .map(normalizedText)
      .filter((alias) => alias.length >= 3 && normalized.includes(" " + alias + " "));
    if (matches.length) found.add(substance.name);
  }
  return [...found];
}

function interpretTopicAssertions(text: string): NarrativeTopicFinding[] {
  const normalized = normalizeIdentity(text);
  return TOPICS.flatMap(([label, pattern]) => {
    const match = pattern.exec(normalized);
    if (!match || match.index === undefined) return [];
    const before = normalized.slice(Math.max(0, match.index - 55), match.index);
    const clauseBefore = before.split(/[,.;:!?]|\bmas\b|\bporem\b|\bcontudo\b/).at(-1) ?? before;
    const uncertain = /\b(talvez|possivelmente|possivel|pode ser|acho que|nao sei|incerto|duvida)\b/.test(clauseBefore);
    const negated = /\b(nao|nunca|sem|nega|negou|ausencia de)\b/.test(clauseBefore);
    return [{ topic: label, assertion: uncertain ? "incerto" as const : negated ? "negado" as const : "relatado" as const }];
  });
}

function findTimeReferences(text: string): string[] {
  const patterns = [
    /\b(?:ha|faz)\s+\d+\s*(?:minutos?|horas?|dias?|semanas?)\b/gi,
    /\b(?:ontem|hoje|anteontem|amanha|de madrugada|pela manha|a tarde|a noite)\b/gi,
    /\b(?:antes|depois|durante|desde|apos|previamente)\b/gi,
  ];
  const found = new Set<string>();
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) found.add(match[0]);
  }
  return [...found];
}

function topicsIn(text: string): string[] {
  const normalized = normalizeIdentity(text);
  return TOPICS.filter(([, pattern]) => pattern.test(normalized)).map(([label]) => label);
}

function addEntry(
  entries: NarrativeContextEntry[],
  id: string,
  sourceKind: NarrativeSourceKind,
  sourceId: string,
  at: string,
  text: string,
  substances: Substance[],
) {
  const clean = text.trim();
  if (!clean) return;
  const mentionedSubstances = findMentions(clean, substances);
  const reportedTopics = topicsIn(clean);
  entries.push({
    id,
    sourceKind,
    sourceId,
    at,
    text: clean,
    mentionedSubstances,
    reportedTopics,
    topicFindings: interpretTopicAssertions(clean),
    timeReferences: findTimeReferences(clean),
    hasUnresolvedMention: false,
  });
}

/**
 * Indexa texto que o usuário já escreveu em qualquer parte do diário.
 * É uma camada derivada para pesquisa/contexto: não cria doses, diagnósticos,
 * causas ou interações a partir de menções narrativas.
 */
export function indexNarrativeContext(data: AppData, days = 90, nowMs = Date.now()): NarrativeContextEntry[] {
  const cutoff = nowMs - days * 86_400_000;
  const entries: NarrativeContextEntry[] = [];
  const valid = (at: string) => {
    const parsed = Date.parse(at);
    return Number.isFinite(parsed) && parsed >= cutoff && parsed <= nowMs;
  };

  for (const session of data.sessions ?? []) {
    if (valid(session.at)) addEntry(entries, "session:" + session.id, "sessão", session.id, session.at, session.text, data.substances);
    for (let i = 0; i < (session.timedNotes ?? []).length; i += 1) {
      const note = session.timedNotes[i]!;
      const at = note.at || session.at;
      if (valid(at)) addEntry(entries, "timed:" + session.id + ":" + i, "nota temporizada", session.id, at, note.text, data.substances);
    }
    for (let i = 0; i < (session.ratings ?? []).length; i += 1) {
      const rating = session.ratings[i]!;
      const text = rating.label + ": " + rating.value;
      if (valid(session.at)) addEntry(entries, "rating:" + session.id + ":" + i, "nota temporizada", session.id, session.at, text, data.substances);
    }
  }

  for (const log of data.logs) {
    if (!valid(log.at)) continue;
    addEntry(entries, "log-notes:" + log.id, "exposição", log.id, log.at, [log.context, log.notes, log.effects, log.toleranceContext].filter(Boolean).join("\n"), data.substances);
  }

  for (const vital of data.vitals) {
    if (!valid(vital.at)) continue;
    addEntry(entries, "vital-notes:" + vital.id, "sinal vital", vital.id, vital.at, [vital.position, vital.notes].filter(Boolean).join("\n"), data.substances);
  }

  const unique = new Map<string, NarrativeContextEntry>();
  for (const entry of entries) {
    if (entry.text.trim()) unique.set(entry.id, entry);
  }
  return [...unique.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export function summarizeNarrativeContext(entries: NarrativeContextEntry[]) {
  const topics = new Map<string, number>();
  const mentions = new Map<string, number>();
  for (const entry of entries) {
    for (const topic of entry.reportedTopics) topics.set(topic, (topics.get(topic) ?? 0) + 1);
    for (const substance of entry.mentionedSubstances) mentions.set(substance, (mentions.get(substance) ?? 0) + 1);
  }
  return {
    entryCount: entries.length,
    topicCounts: [...topics.entries()].sort((a, b) => b[1] - a[1]),
    substanceMentions: [...mentions.entries()].sort((a, b) => b[1] - a[1]),
  };
}
