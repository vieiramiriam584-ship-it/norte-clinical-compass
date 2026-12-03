// Interpretação de texto livre em itens estruturados para revisão antes de salvar.
// Nunca inventa quantidades, horários ou sintomas: só extrai o que está escrito e marca a natureza
// de cada dado (relatado, medido, calculado, inferido, não confirmado).
import type { DataNature } from "@/lib/domain";
import { SYMPTOM_LEXICON, normalize } from "@/lib/domain";
import type { SubstanceRow, AliasRow } from "@/lib/db/workspace";
import { clinicalEventIntent, documentEventIntent, INTENT_EXPLANATIONS, type ClinicalEventIntent } from "./clinical-event-intent";

export type ItemKind = "dose" | "vital" | "symptom" | "note";
export interface ExtractedItem {
  eventIntent?: ClinicalEventIntent;
  id: string; kind: ItemKind; include: boolean;
  at: string | null; timeText: string; timeNature: DataNature; dateNature: DataNature;
  nature: DataNature; certainty: "confirmado" | "incerto"; negated: boolean;
  substanceId: string | null; substanceName: string; amount: string; unit: string; route: string; formulation: string; isEstimate: boolean;
  sys: number | null; dia: number | null; hr: number | null; rr: number | null; spo2: number | null; temperature: number | null; glucose: number | null;
  position: string; symptom: string; qualifier: string;
  span: string; issues: string[];
}
export interface ExtractionResult { originalText: string; items: ExtractedItem[]; issues: string[] }

const UNIT_RE = "(mg|mcg|µg|μg|ug|g|ml|gotas?|comprimidos?|cps?|c[aá]psulas?|UI|unidades?|doses?)";
const AMOUNT_RE = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${UNIT_RE}(?![a-z])`, "gi");
const UNCERTAIN_RE = /\b(talvez|acho|achei|parece|possivel|possivelmente|provavelmente|nao sei|nao lembro|cerca de|aproximadamente|aprox|uns|umas|mais ou menos|nao tenho certeza)\b/;
const ESTIMATE_RE = /\b(cerca de|aproximadamente|aprox|uns|umas|mais ou menos|estimad)/;
const NEGATION_RE = /\b(sem|nao|nega|negou|nenhum|nenhuma|ausencia de)\b/;

let seq = 0;
const nid = () => `nlp-${Date.now().toString(36)}-${seq++}`;

function blank(kind: ItemKind, span: string): ExtractedItem {
  return {
    id: nid(), kind, include: true, at: null, timeText: "", timeNature: "nao_confirmado", dateNature: "nao_confirmado",
    nature: "relatado", certainty: "confirmado", negated: false, substanceId: null, substanceName: "", amount: "", unit: "",
    route: "", formulation: "", isEstimate: false, sys: null, dia: null, hr: null, rr: null, spo2: null, temperature: null,
    glucose: null, position: "nao_informado", symptom: "", qualifier: "", span, issues: [],
  };
}

function baseDate(text: string, now: Date): { date: Date; nature: DataNature; issue?: string } {
  const n = normalize(text);
  const dm = text.match(/\b(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?\b/);
  if (dm) {
    const y = dm[3] ? (dm[3].length === 2 ? 2000 + Number(dm[3]) : Number(dm[3])) : now.getFullYear();
    const d = new Date(y, Number(dm[2]) - 1, Number(dm[1]));
    if (Number.isFinite(d.getTime()) && d.getDate() === Number(dm[1])) return { date: d, nature: "relatado" };
  }
  if (/\banteontem\b/.test(n)) return { date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2), nature: "calculado" };
  if (/\bontem\b/.test(n)) return { date: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1), nature: "calculado" };
  if (/\bhoje\b/.test(n)) return { date: new Date(now.getFullYear(), now.getMonth(), now.getDate()), nature: "calculado" };
  return { date: new Date(now.getFullYear(), now.getMonth(), now.getDate()), nature: "inferido", issue: "Data não informada: foi assumido o dia de hoje. Confirme antes de salvar." };
}

function findTime(seg: string): { h: number; m: number; text: string } | null {
  const re = /(?:\b(?:as|às|a)\s+)?\b([01]?\d|2[0-3])(?::|h)([0-5]\d)?\b(?:\s*h(?:oras?)?)?/i;
  const m = seg.match(re);
  if (!m) return null;
  // Evita confundir "100/65" ou quantidades com horários: exige ":" ou "h".
  if (!/[:h]/i.test(m[0])) return null;
  return { h: Number(m[1]), m: Number(m[2] ?? 0), text: m[0].trim() };
}

function splitSegments(text: string): string[] {
  return text
    .split(/(?<=[.;!?\n])\s+|\n+/)
    .flatMap((s) => s.split(/,\s*(?=(?:e\s+)?(?:as|às)\s+\d)/i))
    .map((s) => s.trim())
    .filter(Boolean);
}

function substanceMatcher(subs: SubstanceRow[], aliases: AliasRow[]) {
  const entries: Array<{ id: string; name: string; alias: string }> = [];
  for (const s of subs.filter((x) => !x.archived)) {
    for (const v of [s.name, s.generic, ...s.synonyms, ...s.brands, s.name.replace(/\s*\([^)]*\)/g, "")]) {
      const a = normalize(v).replace(/[^a-z0-9]+/g, " ").trim();
      if (a.length >= 3) entries.push({ id: s.id, name: s.name, alias: a });
    }
  }
  for (const a of aliases) {
    const s = subs.find((x) => x.id === a.substance_id);
    if (s) entries.push({ id: s.id, name: s.name, alias: a.normalized });
  }
  entries.sort((a, b) => b.alias.length - a.alias.length);
  return (seg: string) => {
    let hay = " " + normalize(seg).replace(/[^a-z0-9]+/g, " ") + " ";
    const found: Array<{ id: string; name: string; index: number; text: string }> = [];
    for (const e of entries) {
      const idx = hay.indexOf(" " + e.alias + " ");
      if (idx >= 0 && !found.some((f) => f.id === e.id)) {
        found.push({ id: e.id, name: e.name, index: idx, text: e.alias });
        hay = hay.slice(0, idx + 1) + " ".repeat(e.alias.length) + hay.slice(idx + 1 + e.alias.length);
      }
    }
    return found.sort((a, b) => a.index - b.index);
  };
}

function routeOf(seg: string): string {
  const n = normalize(seg);
  if (/\b(intranasal|nasal|aspirad|cheirad)/.test(n)) return "Intranasal";
  if (/\bsublingual\b/.test(n)) return "Sublingual";
  if (/\b(intravenos|endovenos|\biv\b)/.test(n)) return "Intravenosa";
  if (/\bintramuscular|\bim\b/.test(n)) return "Intramuscular";
  if (/\b(transderm|adesivo)/.test(n)) return "Transdérmica";
  if (/\b(inalad|fumad|vaporizad)/.test(n)) return "Inalatória";
  if (/\b(via oral|oral|\bvo\b|engoli|ingeri|comprimido|capsula|gotas)/.test(n)) return "Oral";
  return "";
}
function formulationOf(seg: string): string {
  const n = normalize(seg);
  const rel = n.match(/\b(ir|xr|er|sr|cr|dr|oros|xl)\b/);
  const form = n.match(/\b(comprimido|capsula|gotas|solucao|po|adesivo|xarope|ampola)\b/);
  return [form?.[1], rel?.[1]?.toUpperCase()].filter(Boolean).join(" ");
}
function positionOf(seg: string): string {
  const n = normalize(seg);
  if (/\bdeitad/.test(n)) return "deitado";
  if (/\bsentad/.test(n)) return "sentado";
  if (/\b(em pe|de pe)\b/.test(n)) return "em_pe";
  return "nao_informado";
}

export function extractStructured(text: string, subs: SubstanceRow[], aliases: AliasRow[], now = new Date()): ExtractionResult {
  const originalText = text.trim();
  const issues: string[] = [];
  if (!originalText) return { originalText, items: [], issues: ["Digite um texto para interpretar."] };
  const base = baseDate(originalText, now);
  if (base.issue) issues.push(base.issue);
  const match = substanceMatcher(subs, aliases);
  const items: ExtractedItem[] = [];
  const documentIntent = documentEventIntent(originalText);
  let lastTime: { h: number; m: number; text: string } | null = null;

  for (const seg of splitSegments(originalText)) {
    const n = normalize(seg);
    const intent = documentIntent === "simulation" ? documentIntent : clinicalEventIntent(seg);
    const t = findTime(seg);
    const current = !t && /\bagora\b/.test(n) && !/\b(ontem|anteontem|amanha)\b/.test(n);
    const timeNature: DataNature = t || current ? "relatado" : lastTime ? "inferido" : "nao_confirmado";
    const tt = t ?? lastTime;
    if (t) lastTime = t;
    const at = current ? now.toISOString() : tt ? new Date(base.date.getFullYear(), base.date.getMonth(), base.date.getDate(), tt.h, tt.m).toISOString() : null;
    const uncertain = UNCERTAIN_RE.test(n);
    const stamp = (it: ExtractedItem) => {
      it.at = at; it.timeText = current ? "agora" : tt?.text ?? ""; it.timeNature = timeNature; it.dateNature = current ? "calculado" : base.nature;
      it.eventIntent = intent;
      if (intent !== "administration") { it.include = false; it.issues.push(INTENT_EXPLANATIONS[intent]); }
      if (uncertain) { it.certainty = "incerto"; it.nature = "nao_confirmado"; }
      if (!tt && !current) it.issues.push("Horário não informado; preencha antes de salvar.");
      else if (!t && !current && tt) it.issues.push(`Horário herdado da frase anterior (${tt.text}); confirme.`);
      return it;
    };

    // Sinais vitais
    const pa = seg.match(/\b(?:pa|press[aã]o(?:\s+arterial)?)\s*[:=]?\s*(?:de\s+)?(\d{2,3})\s*(?:\/|x|por)\s*(\d{2,3})\b/i);
    const fc = seg.match(/\b(?:fc|frequ[eê]ncia\s+card[ií]aca|pulso)\s*[:=]?\s*(?:de\s+)?(\d{2,3})\b/i);
    const fr = seg.match(/\b(?:fr|frequ[eê]ncia\s+respirat[oó]ria)\s*[:=]?\s*(?:de\s+)?(\d{1,2})\b/i);
    const sat = seg.match(/\b(?:spo2|sat(?:ura[cç][aã]o)?|o2)\s*[:=]?\s*(?:de\s+)?(\d{2,3})\s*%?/i);
    const temp = seg.match(/\b(?:temp(?:eratura)?|t)\s*[:=]?\s*(?:de\s+)?(\d{2}(?:[.,]\d)?)\s*(?:°|º|graus)?\s*c?\b/i);
    const gli = seg.match(/\b(?:glicemia|glicose|hgt|dextro)\s*[:=]?\s*(?:de\s+)?(\d{2,3})\b/i);
    if (pa || fc || fr || sat || gli || (temp && /temp|°|graus/i.test(seg))) {
      const it = stamp(blank("vital", seg));
      it.nature = uncertain ? "nao_confirmado" : "medido";
      it.sys = pa ? Number(pa[1]) : null; it.dia = pa ? Number(pa[2]) : null; it.hr = fc ? Number(fc[1]) : null;
      it.rr = fr ? Number(fr[1]) : null; it.spo2 = sat ? Number(sat[1]) : null;
      it.temperature = temp && /temp|°|graus/i.test(seg) ? Number(temp[1]!.replace(",", ".")) : null;
      it.glucose = gli ? Number(gli[1]) : null; it.position = positionOf(seg);
      if (it.sys !== null && it.dia !== null && it.dia >= it.sys) it.issues.push("Diastólica maior ou igual à sistólica; confira.");
      items.push(it);
    }

    // Substâncias / exposições
    const mentions = match(seg);
    const amounts = [...seg.matchAll(AMOUNT_RE)].filter((a) => !(pa && pa[0].includes(a[0])));
    const assigned = new Set<number>();
    mentions.forEach((m) => {
      const it = stamp(blank("dose", seg));
      it.substanceId = m.id; it.substanceName = m.name;
      // quantidade mais próxima depois da menção; se houver mais menções que quantidades, não atribui por adivinhação
      const after = amounts.map((a, i) => ({ a, i })).filter(({ i }) => !assigned.has(i));
      if (amounts.length && (mentions.length === 1 || amounts.length === mentions.length)) {
        const pick = mentions.length === 1 ? after[0] : after.find(({ i }) => i === mentions.indexOf(m));
        if (pick) { assigned.add(pick.i); it.amount = pick.a[1]!.replace(",", "."); it.unit = pick.a[2]!; }
      } else if (amounts.length) {
        it.issues.push("Mais de uma substância e quantidades no mesmo trecho: quantidade não atribuída automaticamente.");
      }
      if (!it.amount) it.issues.push("Quantidade não mencionada (fica em branco, sem sugestão).");
      if (ESTIMATE_RE.test(n) && it.amount) it.isEstimate = true;
      it.route = routeOf(seg); it.formulation = formulationOf(seg);
      if (NEGATION_RE.test(n) && /\b(nao (tomei|usei)|sem (tomar|usar))\b/.test(n)) { it.negated = true; it.include = false; it.issues.push("Trecho indica que a exposição NÃO ocorreu; desmarcado."); }
      items.push(it);
    });
    if (!mentions.length) {
      const unknown = seg.match(/\b(?:tomei|usei|ingeri|administrei|consumi|registrad[oa]|exposi[cç][aã]o\s+a|recebi)\s+(?:o|a|um|uma)?\s*([A-Za-zÀ-ÿ][\wÀ-ÿ-]*(?:\s+[A-Z0-9][\wÀ-ÿ-]*)?)/);
      if (unknown && !/^(o|a|de|que)$/i.test(unknown[1]!)) {
        const it = stamp(blank("dose", seg));
        it.substanceName = unknown[1]!.trim();
        it.issues.push("Substância não encontrada no cadastro: vincule a uma ficha ou crie uma nova.");
        const a = amounts[0];
        if (a && amounts.length === 1) { it.amount = a[1]!.replace(",", "."); it.unit = a[2]!; }
        else it.issues.push("Quantidade não mencionada (fica em branco, sem sugestão).");
        it.route = routeOf(seg); it.formulation = formulationOf(seg);
        items.push(it);
      }
    }

    // Sintomas (com negativas preservadas)
    const seen = new Set<string>();
    for (const sym of SYMPTOM_LEXICON) {
      const ns = normalize(sym);
      const idx = (" " + n + " ").indexOf(" " + ns);
      if (idx < 0 || seen.has(ns)) continue;
      seen.add(ns);
      const before = n.slice(Math.max(0, idx - 30), idx);
      const it = stamp(blank("symptom", seg));
      it.symptom = sym;
      it.negated = NEGATION_RE.test(before.split(/\b(e|mas|porem|,)\b/).pop() ?? before);
      const q = n.slice(idx, idx + ns.length + 20).match(/\b(leve|moderad[ao]|fort[e]|intens[ao]|grave|discret[ao])\b/);
      if (q) it.qualifier = q[1]!;
      items.push(it);
    }
  }

  if (!items.length) issues.push("Nenhum dado estruturado identificado; o texto pode ser salvo como nota do diário.");
  const note = blank("note", originalText);
  note.eventIntent = documentIntent;
  note.include = items.length === 0 && documentIntent === "administration"; note.nature = "relatado"; note.at = now.toISOString(); note.timeNature = "inferido";
  items.push(note);
  return { originalText, items, issues };
}

/** Verifica se os valores extraídos (por IA ou regras) aparecem de fato no texto. */
export function groundingIssues(text: string, it: ExtractedItem): string[] {
  const n = normalize(text);
  const has = (v: number | string | null) => v === null || v === "" || n.includes(String(v).replace(".", ",")) || n.includes(String(v));
  const out: string[] = [];
  if (it.amount && !has(it.amount)) out.push(`Quantidade ${it.amount} não aparece no texto.`);
  for (const [k, v] of [["PA sistólica", it.sys], ["PA diastólica", it.dia], ["FC", it.hr], ["FR", it.rr], ["SpO₂", it.spo2], ["Glicemia", it.glucose]] as const) {
    if (v !== null && !has(v)) out.push(`${k} ${v} não aparece no texto.`);
  }
  if (it.timeText) {
    const digits = it.timeText.match(/\d+/g) ?? [];
    if (!digits.every((d) => n.includes(d))) out.push(`Horário "${it.timeText}" não aparece no texto.`);
  }
  if (it.kind === "symptom" && it.symptom && !n.includes(normalize(it.symptom).slice(0, 5))) out.push(`Sintoma "${it.symptom}" não aparece no texto.`);
  return out;
}
