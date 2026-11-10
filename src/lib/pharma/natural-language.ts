import type { AppData, Substance } from "./types";
import { normalizeIdentity, substanceAliases } from "./substance-identity";

export type SmartDraft =
  | {
      kind: "dose";
      title: string;
      originalText: string;
      confidence: "alta" | "moderada" | "baixa";
      substanceId: string;
      substanceName: string;
      amount: string;
      unit: string;
      route: string;
      formulation: string;
      at: string;
      effects: string;
      context: string;
      vitals?: { sys: number; dia: number; hr: number | null };
      issues: string[];
    }
  | {
      kind: "vital";
      title: string;
      originalText: string;
      confidence: "alta" | "moderada";
      sys: number;
      dia: number;
      hr: number | null;
      at: string;
      context: string;
      issues: string[];
    }
  | {
      kind: "journal";
      title: string;
      originalText: string;
      confidence: "baixa";
      mentions: string[];
      issues: string[];
    };

const normalize = normalizeIdentity;
const numberText = (value: string) => Number(value.replace(",", "."));

function findMentionedSubstances(text: string, substances: Substance[]): Array<{ substance: Substance; alias: string }> {
  const normalized = normalize(text).replace(/[^a-z0-9]+/g, " ").trim();
  const found: Array<{ substance: Substance; alias: string }> = [];
  for (const substance of substances.filter((item) => !item.archived && !item.demo)) {
    const aliases = substanceAliases(substance).sort((a, b) => b.length - a.length);
    const alias = aliases.find((candidate) => candidate.length >= 3 && (" " + normalized + " ").includes(" " + candidate.replace(/[^a-z0-9]+/g, " ").trim() + " "));
    if (alias) found.push({ substance, alias });
  }
  return found.sort((a, b) => b.alias.length - a.alias.length);
}

function parseDateTime(text: string, now: Date): { at: string; issues: string[] } {
  const issues: string[] = [];
  const dateMatch = text.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/);
  const timeMatch = text.match(/\b(?:as?|às?)\s*(\d{1,2})(?::|h)(\d{2})?\b/i)
    ?? text.match(/\b(\d{1,2}):(\d{2})\b/);
  const year = dateMatch ? Number(dateMatch[3]) : now.getFullYear();
  const month = dateMatch ? Number(dateMatch[2]) - 1 : now.getMonth();
  const day = dateMatch ? Number(dateMatch[1]) : now.getDate();
  const hour = timeMatch ? Number(timeMatch[1]) : now.getHours();
  const minute = timeMatch ? Number(timeMatch[2] ?? 0) : now.getMinutes();
  const candidate = new Date(year, month, day, hour, minute, 0, 0);
  if (candidate.getFullYear() !== year || candidate.getMonth() !== month || candidate.getDate() !== day || hour > 23 || minute > 59) {
    issues.push("Data ou horário não reconhecido; confira antes de salvar.");
    return { at: now.toISOString(), issues };
  }
  if (!dateMatch && !timeMatch) issues.push("Data e horário não informados: foi usado o momento da captura como rascunho. Ajuste antes de salvar.");
  else if (!dateMatch) issues.push("A data não foi informada; foi usada a data de hoje.");
  else if (!timeMatch) issues.push("O horário não foi informado; foi usado o horário da captura. Ajuste antes de salvar.");
  return { at: candidate.toISOString(), issues };
}

function canonicalRoute(text: string, substance: Substance): string {
  const normalized = normalize(text);
  const routes = [...(substance.routes ?? [])].sort((a, b) => b.length - a.length);
  const exact = routes.find((route) => {
    const candidate = normalize(route);
    return candidate && (" " + normalized + " ").includes(" " + candidate + " ");
  });
  if (exact) return exact;
  if (/\b(intranasal|nasal)\b/.test(normalized)) return routes.find((route) => /nasal/i.test(route)) ?? "Intranasal";
  if (/\b(transdermico|transdermica|adesivo)\b/.test(normalized)) return routes.find((route) => /transderm/i.test(route)) ?? "Transdérmica";
  if (/\b(oral|via oral|vo)\b/.test(normalized)) return routes.find((route) => /oral/i.test(route)) ?? "Oral";
  return routes.length === 1 ? routes[0]! : "";
}

function canonicalFormulation(text: string, substance: Substance): string {
  const normalized = normalize(text);
  const options = [
    ...(substance.forms ?? []),
    ...(substance.formulations ?? []).map((item) => item.presentation),
    ...(substance.curveProfiles ?? []).map((item) => item.formulation),
  ].filter(Boolean).sort((a, b) => b.length - a.length);
  return options.find((option) => {
    const candidate = normalize(option);
    return candidate.length >= 3 && (" " + normalized + " ").includes(" " + candidate + " ");
  }) ?? "";
}

export function interpretNaturalEntry(input: string, data: AppData, now = new Date()): SmartDraft {
  const originalText = input.trim();
  if (!originalText) {
    return { kind: "journal", title: "Registro inteligente", originalText: "", confidence: "baixa", mentions: [], issues: ["Digite um texto para interpretar."] };
  }

  const mentioned = findMentionedSubstances(originalText, data.substances);
  const normalized = normalize(originalText);
  const amountMatch = originalText.match(/\b(\d+(?:[.,]\d+)?)\s*(mg|mcg|ug|µg|μg|g|ml|mL|l|UI|unidades?)\b/i);
  const action = /\b(tomei|usei|ingeri|administrei|consumi|registrei|recebi|apliquei|exposto|exposição)\b/i.test(originalText);
  const dateTime = parseDateTime(originalText, now);
  const vitalMatch = originalText.match(/\b(?:pa|press[aã]o(?:\s+arterial)?)\s*[:=]?\s*(\d{2,3})\s*(?:\/|x|por)\s*(\d{2,3})\b/i);
  const hrMatch = originalText.match(/\b(?:fc|frequ[eê]ncia\s+card[ií]aca)\s*[:=]?\s*(\d{2,3})\s*(?:bpm)?\b/i);
  const parsedVitals = vitalMatch ? {
    sys: numberText(vitalMatch[1]!),
    dia: numberText(vitalMatch[2]!),
    hr: hrMatch ? numberText(hrMatch[1]!) : null,
  } : undefined;

  if (mentioned.length === 1 && amountMatch && action) {
    const substance = mentioned[0]!.substance;
    const effectsMatch = originalText.match(/\b(?:senti|efeitos?|sintomas?)\b\s*[:,-]?\s*(.+)$/i);
    const route = canonicalRoute(originalText, substance);
    const formulation = canonicalFormulation(originalText, substance);
    const issues = [...dateTime.issues];
    if (!route) issues.push("Via não identificada; selecione na revisão.");
    if (!formulation) issues.push("Formulação não identificada; selecione na revisão.");
    if (!/\b(tomei|usei|ingeri|administrei|consumi|recebi|apliquei)\b/i.test(originalText)) {
      issues.push("Confirme que o texto descreve uma exposição já ocorrida.");
    }
    return {
      kind: "dose",
      title: "Exposição identificada: " + substance.name,
      originalText,
      confidence: route && formulation && dateTime.issues.length === 0 ? "alta" : "moderada",
      substanceId: substance.id,
      substanceName: substance.name,
      amount: amountMatch[1]!.replace(",", "."),
      unit: amountMatch[2]!,
      route,
      formulation,
      at: dateTime.at,
      effects: effectsMatch?.[1]?.trim() ?? "",
      context: "",
      ...(parsedVitals ? { vitals: parsedVitals } : {}),
      issues,
    };
  }

  if (vitalMatch && mentioned.length === 0) {
    const sys = parsedVitals!.sys;
    const dia = parsedVitals!.dia;
    const hr = parsedVitals!.hr;
    const issues = [...dateTime.issues];
    if (dia >= sys) issues.push("A pressão diastólica precisa ser menor que a sistólica; confira os números.");
    if (sys < 50 || sys > 300 || dia < 20 || dia > 200) issues.push("Os valores de pressão estão fora da faixa de validação do formulário; confira.");
    if (hr !== null && (hr < 20 || hr > 250)) issues.push("A frequência cardíaca está fora da faixa de validação; confira.");
    return {
      kind: "vital",
      title: "Sinais vitais identificados",
      originalText,
      confidence: "alta",
      sys, dia, hr, at: dateTime.at,
      context: originalText.replace(vitalMatch[0], "").replace(hrMatch?.[0] ?? "", "").trim(),
      issues,
    };
  }

  const mentions = mentioned.map((item) => item.substance.name);
  const issues: string[] = [];
  if (mentioned.length > 1) issues.push("Mais de uma substância foi mencionada. Para evitar atribuir quantidade ou horário à ficha errada, o texto foi mantido como nota para revisão.");
  else if (mentioned.length === 1) issues.push("Substância reconhecida, mas não há quantidade e ação explícita suficientes para criar um registro de exposição.");
  if (amountMatch && !action) issues.push("Há uma quantidade no texto, mas não foi identificado que ela descreve uma exposição já ocorrida.");
  if (!mentions.length && !vitalMatch) issues.push("Não foi identificado automaticamente um registro estruturado; o texto original será preservado no Diário.");
  return {
    kind: "journal",
    title: mentions.length ? "Nota vinculada a menção de substância" : "Nota do Diário",
    originalText,
    confidence: "baixa",
    mentions,
    issues,
  };
}
