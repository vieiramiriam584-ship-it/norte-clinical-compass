// Backup privado do diário Fracton ("fracton-journal-backup", versão 1).
// O arquivo é lido apenas no navegador; nada é enviado a terceiros nem ao repositório.
// Mapeia sessões → diário, eventos → exposições, notas/check-ins → notas temporizadas
// e incertezas → marcações explícitas nas exposições/sessões. Nunca inventa valores.
import type { CanonBundle, CanonDose, CanonItem, CanonMeta, CanonSource } from "./parse";
import type { JournalSession } from "@/lib/pharma/types";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isRec) : []);
function pick(o: Rec, ...keys: string[]): unknown {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null && o[k] !== "") return o[k];
  return undefined;
}
const str = (v: unknown) => (v === undefined || v === null ? "" : typeof v === "string" ? v.trim() : typeof v === "number" || typeof v === "boolean" ? String(v) : "");
const num = (v: unknown): number | null => {
  if (v === undefined || v === null || v === "") return null;
  const x = typeof v === "number" ? v : Number(String(v).trim().replace(",", "."));
  return Number.isFinite(x) ? x : null;
};
const bool = (v: unknown) => v === true || v === "true" || v === 1 || v === "1";
export function toIso(v: unknown, naiveOffset = "-03:00"): string {
  if (v === undefined || v === null || v === "") return "";
  let d: Date;
  if (typeof v === "number") d = new Date(v < 1e11 ? v * 1000 : v); // segundos ou milissegundos
  else {
    const text = String(v).trim();
    const hasTZ = /(?:Z|[+-]\\d{2}:\\d{2})$/i.test(text);
    const localDate = /^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d(?::\\d\\d(?:\\.\\d+)?)?$/.test(text);
    if (!hasTZ && !localDate) return "";
    if (!/^[+-](?:0\\d|1[0-4]):[0-5]\\d$/.test(naiveOffset)) return "";
    d = new Date(hasTZ ? text : text + naiveOffset);
  }
  return Number.isFinite(d.getTime()) ? d.toISOString() : "";
}
/** Hash determinístico curto para IDs de fallback (mesmo arquivo → mesmo ID → reimportação idempotente). */
function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

export const FRACTON_FORMAT = "fracton-journal-backup";
export const FRACTON_SOURCE_SYSTEM = "fracton";

export function isFractonBackup(data: unknown): data is Rec {
  if (!isRec(data)) return false;
  const f = str(pick(data, "format", "type", "kind", "schema")).toLowerCase();
  return f === FRACTON_FORMAT;
}

export interface FractonValidation { ok: boolean; version: string; errors: string[]; warnings: string[] }

export function validateFracton(data: Rec): FractonValidation {
  const errors: string[] = []; const warnings: string[] = [];
  const version = str(pick(data, "version", "formatVersion", "schemaVersion"));
  if (!version) errors.push("O arquivo não informa a versão do formato.");
  else if (version !== "1") errors.push(`Versão ${version} do formato Fracton não é suportada (apenas versão 1).`);
  if (isRec(data.vault) || pick(data, "encrypted", "ciphertext") !== undefined) {
    if (bool(data.encrypted) || typeof data.ciphertext === "string" || isRec(data.vault)) errors.push("O backup está criptografado. Exporte-o do Fracton sem criptografia para importar.");
  }
  const sessions = sessionList(data);
  const looseEvents = arr(pick(data, "events", "ingestions", "doses"));
  if (!sessions.length && !looseEvents.length) errors.push("Nenhuma sessão ou evento encontrado no arquivo.");
  return { ok: errors.length === 0, version, errors, warnings };
}

function sessionList(data: Rec): Rec[] {
  const journal = isRec(data.journal) ? data.journal : isRec(data.data) ? data.data : data;
  return arr(pick(journal, "sessions", "experiences", "entries"));
}

const SELF = /^(eu|me|myself|self|voc[eê]|you|)$/i;

function ownerOf(o: Rec): Pick<CanonMeta, "ownerId"> {
  const c = str(pick(o, "consumerName", "consumer", "person", "ownerName"));
  return SELF.test(c) ? {} : { ownerId: `pessoa:${c}` };
}

interface Uncertainty { targetId: string; field: string; text: string }

function uncertaintyText(u: Rec): string {
  const field = str(pick(u, "field", "about", "kind", "type"));
  const level = str(pick(u, "level", "confidence", "certainty"));
  const t = str(pick(u, "note", "notes", "description", "reason", "text"));
  return [field && `campo: ${field}`, level && `nível: ${level}`, t].filter(Boolean).join(" · ") || "incerteza registrada sem descrição";
}

/** Converte um backup Fracton v1 validado no pacote canônico do importador. */
export function bundleFromFracton(data: Rec, fileName: string, naiveOffset = "-03:00"): CanonBundle {
  const b: CanonBundle = {
    sourceSystem: FRACTON_SOURCE_SYSTEM, fileNames: [fileName], substances: [], doses: [], vitals: [], rules: [], profiles: [],
    tolerance: [], journal: [], sources: [], warnings: [], errors: [],
  };
  const v = validateFracton(data);
  if (!/^[+-](?:0\\d|1[0-4]):[0-5]\\d$/.test(naiveOffset)) v.errors.push("Offset para horários locais inválido; exemplo: -03:00.");
  const localTimes = { count: 0 };
  const convert = (v: unknown) => {
    if (typeof v === "string" && /^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d(?::\\d\\d(?:\\.\\d+)?)?$/.test(v.trim())) localTimes.count++;
    return toIso(v, naiveOffset);
  };
  b.errors!.push(...v.errors); b.warnings.push(...v.warnings);
  if (!v.ok) return b;

  // Incertezas: de nível superior (com alvo) ou embutidas em sessões/eventos.
  const unc: Uncertainty[] = arr(pick(data, "uncertainties", "uncertainty")).map((u) => ({
    targetId: str(pick(u, "eventId", "event_id", "ingestionId", "sessionId", "session_id", "targetId", "target_id")),
    field: str(pick(u, "field", "about", "kind", "type")).toLowerCase(), text: uncertaintyText(u),
  }));
  const uncFor = (id: string, own: unknown): Uncertainty[] => [
    ...unc.filter((u) => u.targetId && u.targetId === id),
    ...arr(own).map((u) => ({ targetId: id, field: str(pick(u, "field", "about", "kind", "type")).toLowerCase(), text: uncertaintyText(u) })),
  ];
  const looseNotes = arr(pick(data, "notes", "timedNotes"));
  const looseCheckins = arr(pick(data, "checkins", "checkIns", "check_ins"));
  const looseEvents = arr(pick(data, "events", "ingestions", "doses"));
  const usedEvents = new Set<Rec>();
  let unlinkedUnc = unc.length;

  const pushDose = (e: Rec, i: number, sessionLegacyId: string | undefined, sessionAt: string) => {
    const rawId = str(pick(e, "id", "uuid", "eventId"));
    const legacyId = rawId || `${sessionLegacyId ?? "avulso"}:e${i}:${hash(JSON.stringify(e))}`;
    const us = uncFor(rawId || legacyId, pick(e, "uncertainties", "uncertainty"));
    unlinkedUnc -= unc.filter((u) => u.targetId && u.targetId === rawId).length;
    let at = convert(pick(e, "time", "timestamp", "at", "date", "takenAt", "startedAt", "startTime"));
    const notes: string[] = [];
    const n = str(pick(e, "notes", "note", "comment"));
    if (n) notes.push(n);
    if (isRec(e.timing)) notes.push("[Cronologia da origem não verificada] timingSource="+str(e.timingSource || "não informado")+"; detalhes preservados no metadado privado. Não utilizar como parâmetro PK/PD.");
    if (!at && sessionAt) { at = sessionAt; notes.push("[Incerteza] Horário não registrado no evento; usado o início da sessão."); }
    const amount = str(pick(e, "dose", "amount", "doseAmount", "quantity"));
    const doseUnknown = bool(pick(e, "doseUnknown", "unknownDose", "isUnknownDose")) || !amount;
    const isEstimate = bool(pick(e, "isEstimate", "isDoseAnEstimate", "estimated", "doseEstimated")) || us.some((u) => /dose|amount|quant/.test(u.field));
    for (const u of us) notes.push(`[Incerteza] ${u.text}`);
    const cost = str(pick(e, "cost", "price"));
    if (cost) notes.push(`Custo registrado: ${cost}${str(pick(e, "currency")) ? " " + str(e.currency) : ""}`);
    const dose: CanonDose = {
      id: legacyId, demo: false, substanceId: null, sessionLegacyId,
      substanceName: ({ cocaine:"Cocaína",methadone:"Metadona",clonidine:"Clonidina",alcohol:"Álcool",ethanol:"Álcool" } as Record<string,string>)[str(pick(e,"substanceName","substance","name","drug","drugName")).toLowerCase()] || str(pick(e, "substanceName", "substance", "name", "drug", "drugName")) || "Não informado",
      amount: doseUnknown ? "" : amount, unit: /^(µg|μg|ug)$/i.test(str(pick(e,"unit","units","doseUnit"))) ? "mcg" : str(pick(e, "unit", "units", "doseUnit")),
      formulation: str(pick(e, "formulation", "form")), route: ({insufflated:"Intranasal",oral:"Oral",intravenous:"Intravenosa",inhaled:"Inalatória",smoked:"Inalatória",sublingual:"Sublingual"} as Record<string,string>)[str(pick(e,"route","administrationRoute","roa")).toLowerCase()] || str(pick(e, "route", "administrationRoute", "roa")),
      at, context: str(pick(e, "context", "setting")), notes: notes.join("\n"), effects: str(pick(e, "effects")),
      isDoseEstimate: isEstimate, isUnknownDose: doseUnknown,
      estimatedDoseStandardDeviation: num(pick(e, "estimatedDoseStandardDeviation", "standardDeviation", "doseSd")),
      stomachFullness: str(pick(e, "stomachFullness")) || null, sourceLabel: "Fracton (backup privado)", externalSourceId: rawId || undefined,
      tags: Array.isArray(e.tags) ? e.tags.map(str).filter(Boolean) : [], timeZone: str(pick(e, "timeZone", "timezone")) || (/Z$|[+-]\\d{2}:\\d{2}$/i.test(str(e.time)) ? "Offset explícito" : naiveOffset),
      hiddenInTimeline: bool(pick(e, "isHiddenInTimeline", "hiddenInTimeline")),
    };
    b.doses.push({ meta: { legacyId, raw: e, updatedAt: toIso(pick(e, "updatedAt", "modifiedAt")) || undefined, ...ownerOf(e) }, value: dose });
  };

  const noteText = (o: Rec) => str(pick(o, "text", "note", "notes", "content", "body"));
  const checkinText = (c: Rec) => {
    const parts: string[] = [];
    const overall = str(pick(c, "overall", "mood", "feeling", "rating"));
    if (overall) parts.push(`geral: ${overall}`);
    const scores = pick(c, "scores", "ratings", "values");
    if (isRec(scores)) for (const [k, val] of Object.entries(scores)) if (str(val)) parts.push(`${k}: ${str(val)}`);
    for (const s of arr(scores)) { const l = str(pick(s, "label", "name", "option", "key")); const val = str(pick(s, "value", "score")); if (l && val) parts.push(`${l}: ${val}`); }
    const n = str(pick(c,"notesMarkdown","notes","note","text","body")); if (n) parts.push(n);
    if (pick(c,"intensity") != null) parts.push("intensidade relatada: "+str(c.intensity));
    if (pick(c,"enjoyment") != null) parts.push("satisfação relatada: "+str(c.enjoyment));
    if (Array.isArray(c.effects)) parts.push("efeitos relatados: "+c.effects.map(str).join(", "));
    return `Check-in${parts.length ? " — " + parts.join("; ") : ""}`;
  };

  sessionList(data).forEach((s, si) => {
    const rawId = str(pick(s, "id", "uuid", "sessionId"));
    const events = arr(pick(s, "entries", "events", "ingestions", "doses"));
    const firstEventAt = events.map((e) => toIso(pick(e, "time", "timestamp", "at", "date", "takenAt", "startedAt"), naiveOffset)).filter(Boolean).sort()[0] ?? "";
    const at = toIso(pick(s, "startedAt", "start", "time", "date", "at", "sortDate", "creationDate", "createdAt"), naiveOffset) || firstEventAt;
    const title = str(pick(s, "title", "name")) || "Sessão Fracton";
    const legacyId = rawId || `s${si}:${hash(title + at)}`;
    const notes = [...arr(pick(s, "notes", "timedNotes")), ...looseNotes.filter((n) => str(pick(n, "sessionId", "session_id")) === rawId && rawId)];
    const checks = [...arr(pick(s, "checkins", "checkIns", "check_ins")), ...looseCheckins.filter((c) => str(pick(c, "sessionId", "session_id")) === rawId && rawId)];
    const sUnc = uncFor(legacyId, pick(s, "uncertainties", "uncertainty"));
    unlinkedUnc -= unc.filter((u) => u.targetId && u.targetId === rawId).length;
    const timedNotes: JournalSession["timedNotes"] = [
      ...notes.map((n) => ({ at: toIso(pick(n, "time", "at", "timestamp", "creationDate"), naiveOffset) || null, text: noteText(n) })).filter((n) => n.text),
      ...checks.map((c) => ({ at: toIso(pick(c, "time", "at", "timestamp", "date"), naiveOffset) || null, text: checkinText(c) })),
      ...sUnc.map((u) => ({ at: null, text: `[Incerteza] ${u.text}` })),
    ];
    const bodyText = typeof s.notes === "string" ? s.notes : str(pick(s, "text", "body", "description"));
    const session: JournalSession = {
      id: legacyId, title, at, location: str(pick(s, "location", "place")), text: bodyText,
      isFavorite: bool(pick(s, "isFavorite", "favorite")), timedNotes,
      ratings: arr(pick(s, "ratings")).map((r) => ({ label: str(pick(r, "label", "option", "name")) || "avaliação", value: str(pick(r, "value", "score", "option")) })),
      sourceLabel: "Fracton (backup privado)", externalSourceId: rawId || undefined,
    };
    b.journal.push({ meta: { legacyId, raw: s, updatedAt: toIso(pick(s, "updatedAt", "modifiedAt")) || undefined, ...ownerOf(s) }, value: session });
    events.forEach((e, i) => pushDose(e, i, legacyId, at));
    looseEvents.filter((e) => rawId && str(pick(e, "sessionId", "session_id", "experienceId")) === rawId).forEach((e, i) => { usedEvents.add(e); pushDose(e, events.length + i, legacyId, at); });
  });
  looseEvents.filter((e) => !usedEvents.has(e)).forEach((e, i) => pushDose(e, i, undefined, ""));

  // Bibliografia da fonte (referências citadas no backup), mantida separada da bibliografia curada.
  arr(pick(data, "sources", "references", "bibliography")).forEach((r, i) => {
    const title = str(pick(r, "title", "name", "label"));
    const url = str(pick(r, "url", "link", "href"));
    if (!title && !url) return;
    const legacyId = str(pick(r, "id")) || `ref:${hash(title + url)}`;
    const src: CanonSource = {
      id: legacyId, url, title: title || url, author: str(pick(r, "author", "authors", "publisher", "organization")),
      accessedAt: str(pick(r, "accessedAt", "retrievedAt")), type: str(pick(r, "type")) || "fonte citada no backup Fracton",
      strength: "desconhecida", notes: "Bibliografia da fonte (Fracton). Não verificada pelo Norte.", status: "nao_verificado",
      publishedAt: str(pick(r, "year", "publishedAt")), journal: str(pick(r, "journal")), pmid: str(pick(r, "pmid")), doi: str(pick(r, "doi")),
      design: "", population: "", sampleSize: "", limitations: "",
    } as CanonSource;
    b.sources.push({ meta: { legacyId, raw: r }, value: src } as CanonItem<CanonSource>);
    void i;
  });

  if (localTimes.count) b.warnings.push(localTimes.count+" registros de administração possuíam horário sem timezone explícito. Interpretados como "+naiveOffset+"; confira a origem antes de confirmar importação.");
  if (unlinkedUnc > 0) b.warnings.push(`${unlinkedUnc} incerteza(s) do arquivo não apontam para sessão ou evento existente; não serão importadas.`);
  const noTime = b.doses.filter((d) => !d.value.at).length;
  if (noTime) b.warnings.push(`${noTime} evento(s) sem data/hora válida serão recusados na importação.`);
  const unknown = b.doses.filter((d) => d.value.isUnknownDose).length;
  if (unknown) b.warnings.push(`${unknown} evento(s) sem dose registrada: importados como "dose desconhecida", sem valor sugerido.`);
  return b;
}

/** Contagens para a prévia antes da confirmação. */
export function fractonSummary(b: CanonBundle) {
  const notes = b.journal.reduce((n, j) => n + j.value.timedNotes.filter((t) => !t.text.startsWith("Check-in") && !t.text.startsWith("[Incerteza]")).length, 0);
  const checkins = b.journal.reduce((n, j) => n + j.value.timedNotes.filter((t) => t.text.startsWith("Check-in")).length, 0);
  const uncertainties = b.journal.reduce((n, j) => n + j.value.timedNotes.filter((t) => t.text.startsWith("[Incerteza]")).length, 0)
    + b.doses.reduce((n, d) => n + (d.value.notes.match(/\[Incerteza\]/g)?.length ?? 0), 0);
  return { sessions: b.journal.length, events: b.doses.length, notes, checkins, uncertainties, sources: b.sources.length };
}
