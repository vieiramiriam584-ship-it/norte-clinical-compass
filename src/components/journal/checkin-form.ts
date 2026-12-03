import type { CheckinFrame, Question } from "@/lib/engine/treatment-checkin";
import { object, readFrame } from "@/lib/engine/treatment-checkin";
import type { CheckinRow } from "@/lib/db/workspace";

export type CheckinMode = "basal" | "livre";

export const FREE_CHECKIN_PURPOSES = [
  { value: "Rápido", label: "Como estou agora", key: "estado_atual" },
  { value: "Mudança percebida", label: "Algo mudou", key: "mudanca" },
  { value: "Efeito ou incômodo", label: "Um efeito ou incômodo", key: "efeito" },
  { value: "Acontecimento", label: "Um acontecimento do dia", key: "evento" },
  { value: "Pós-dose", label: "Acompanhar uma dose registrada", key: "pos_dose" },
  { value: "Após ajuste", label: "Após ajuste do tratamento", key: "apos_ajuste" },
  { value: "Diário", label: "Relato livre", key: "diario" },
  { value: "Avaliação periódica", label: "Revisar sintomas e efeitos", key: "periodica" },
] as const;

export interface CheckinDraft {
  purpose: string;
  overall: string;
  notes: string;
  scores: Record<string, string>;
  unrated: Record<string, string>;
  hours: string;
  latency: string;
  wakeUps: string;
  bedtime: string;
  waking: string;
  sleepStatus: string;
  restorative: string;
  sleepContext: string;
  confounders: string;
  clinicalNote: string;
  effectSummary: string;
  morningDose: string;
  perceived: Record<string, string>;
  readings: CheckinFrame["readings"];
  activity: string;
  change: string;
  doseRef: string;
  additional: boolean;
}

export function emptyCheckinDraft(): CheckinDraft {
  return {
    purpose: "Rápido", overall: "", notes: "", scores: {}, unrated: {},
    hours: "", latency: "", wakeUps: "", bedtime: "", waking: "",
    sleepStatus: "nao_informado", restorative: "nao_avaliado", sleepContext: "",
    confounders: "", clinicalNote: "", effectSummary: "", morningDose: "", perceived: {}, readings: [],
    activity: "", change: "", doseRef: "", additional: false,
  };
}

/** Preserve actual observations when reopening; missing values remain unanswered. */
export function draftFromCheckin(row: CheckinRow): CheckinDraft {
  const sleep = object(row.sleep), clinical = object(sleep.clinical), frame = readFrame(row.sleep);
  const string = (value: unknown) => typeof value === "string" ? value : "";
  const numeric = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? String(value) : "";
  // An explicit null is a cleared reference; do not resurrect the legacy column.
  const reference = Object.hasOwn(clinical, "reference_dose_id")
    ? string(clinical.reference_dose_id) : row.dose_entry_id ?? "";
  return { ...emptyCheckinDraft(),
    purpose: string(clinical.purpose) && clinical.purpose !== "Basal" ? String(clinical.purpose) : reference ? "Pós-dose" : "Rápido",
    overall: row.overall === "nao_avaliado" ? "" : row.overall, notes: row.notes,
    scores: Object.fromEntries(Object.entries(object(row.scores)).filter(([, v]) => typeof v === "number").map(([k, v]) => [k, numeric(v)])),
    unrated: Object.fromEntries(Object.entries(object(clinical.unrated)).filter((entry): entry is [string, string] => typeof entry[1] === "string")),
    hours: numeric(sleep.hours), latency: numeric(sleep.latencyMinutes), wakeUps: numeric(sleep.awakenings),
    bedtime: string(sleep.bedtime), waking: string(sleep.waking), sleepStatus: string(sleep.status) || "nao_informado",
    restorative: string(sleep.restorative) || "nao_avaliado", sleepContext: string(sleep.context), confounders: string(sleep.confounders),
    clinicalNote: string(clinical.note), effectSummary: string(clinical.effect_summary), morningDose: string(clinical.morning_dose_context),
    perceived: { ...frame?.attributions }, readings: frame?.readings.map(item => ({ ...item })) ?? [],
    activity: string(clinical.activity), change: string(clinical.change), doseRef: reference,
  };
}

/** The original wording and scale remain authoritative while correcting the same kind. */
export function checkinQuestionsForEdit(current: Question[], row: CheckinRow | null, mode: CheckinMode) {
  if (!row || (row.kind === "basal" ? "basal" : "livre") !== mode) {
    return { questions: current, legacyQuestionKeys: new Set<string>() };
  }
  const historical = readFrame(row.sleep)?.questions ?? [];
  const questions = [...historical, ...current.filter(q => !historical.some(old => old.key === q.key))];
  const responses = Object.entries(object(row.scores)).filter(([, value]) => value === null || typeof value === "number").map(([key]) => key);
  const unrated = Object.entries(object(object(object(row.sleep).clinical).unrated))
    .filter(([, value]) => typeof value === "string").map(([key]) => key);
  const legacyQuestionKeys = new Set([...responses, ...unrated].filter(key => !questions.some(q => q.key === key)));
  for (const key of legacyQuestionKeys) questions.push({ key, label: key.replace(/_/g, " "),
    question: "Pontuação registrada anteriormente (0–100); consulte o significado da escala original.",
    direction: "down", targets: [], monitor: [], adverse: [] });
  return { questions, legacyQuestionKeys };
}

/** Call only with the patient-scoped workspace. Future/archived doses cannot be references. */
export function eligibleCheckinDoses<T extends { id: string; at: string; demo: boolean; archived: boolean }>(
  doses: T[], at: string, now = Date.now(),
): T[] {
  const until = Math.min(Date.parse(at), now);
  return doses.filter(d => !d.demo && !d.archived && Date.parse(d.at) <= until)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Hidden sleep fields and unchanged legacy values survive a correction intact. */
export function checkinSleepChanges(draft: CheckinDraft, includeSleep: boolean, original: CheckinRow | null, mode: CheckinMode) {
  const previous = original && (original.kind === "basal" ? "basal" : "livre") === mode ? draftFromCheckin(original) : null;
  const changes: Record<string, unknown> = {};
  const set = (field: keyof CheckinDraft, key: string, value: unknown) => {
    if (!previous || draft[field] !== previous[field]) changes[key] = value;
  };
  if (includeSleep) {
    set("hours", "hours", checkinNumber(draft.hours));
    set("latency", "latencyMinutes", checkinNumber(draft.latency));
    set("wakeUps", "awakenings", checkinNumber(draft.wakeUps));
    set("bedtime", "bedtime", draft.bedtime || null);
    set("waking", "waking", draft.waking || null);
    set("sleepStatus", "status", draft.sleepStatus);
    set("restorative", "restorative", draft.restorative);
    set("sleepContext", "context", draft.sleepContext.trim());
  }
  set("confounders", "confounders", draft.confounders.trim());
  return changes;
}

export function checkinNumber(value: string): number | null {
  return value.trim() ? Number(value.replace(",", ".")) : null;
}

/** Keep the brief form small; a deliberate answer stays visible after collapsing. */
export function visibleCheckinQuestions(
  questions: Question[], mode: CheckinMode, draft: CheckinDraft, personalKeys: Set<string>,
): Question[] {
  if (draft.additional || (mode === "livre" && draft.purpose === "Avaliação periódica")) return questions;
  const briefKeys = new Set(draft.purpose === "Após ajuste" ? ["funcionamento", "humor", "sonolencia"] : draft.purpose === "Efeito ou incômodo" || draft.purpose === "Pós-dose"
    ? ["funcionamento", "ansiedade", "sonolencia"]
    : ["humor", "energia", "funcionamento"]);
  return questions.filter(q => draft.scores[q.key]?.trim() || draft.unrated[q.key]
    || (mode === "livre" ? briefKeys.has(q.key)
      : personalKeys.has(q.key) || q.targets.length > 0
        || ["humor", "ansiedade", "funcionamento", "energia", "sonolencia"].includes(q.key)));
}

export function hasCheckinResponse(draft: CheckinDraft, questions: Question[], mode: CheckinMode, includeSleep: boolean): boolean {
  const answeredQuestion = questions.some(q => draft.scores[q.key]?.trim() || draft.unrated[q.key]);
  const general = [draft.overall, draft.notes, draft.confounders, draft.clinicalNote, draft.effectSummary, ...Object.values(draft.perceived)].some(v => v.trim());
  const moment = mode === "livre" && [draft.activity, draft.change].some(v => v.trim());
  const sleep = includeSleep && ([draft.hours, draft.latency, draft.wakeUps, draft.bedtime, draft.waking, draft.sleepContext].some(v => v.trim())
    || draft.sleepStatus !== "nao_informado" || draft.restorative !== "nao_avaliado");
  return Boolean(answeredQuestion || general || moment || sleep || (mode === "basal" && draft.morningDose));
}

const overallLabels: Record<string, string> = { bem: "bem", regular: "regular", mal: "mal", muito_mal: "muito mal" };
const sleepLabels: Record<string, string> = { regular: "habitual", parcial: "privação parcial", total: "privação total", fragmentado: "fragmentado", invertido: "ciclo invertido" };
const restorativeLabels: Record<string, string> = { sim: "reparador", parcial: "parcialmente reparador", nao: "não reparador" };

/** Only restates supplied answers. It never infers an effect, dose or causal link. */
export function summarizeCheckinForm(
  draft: CheckinDraft, questions: Question[], mode: CheckinMode, includeSleep: boolean,
  medications: { id: string; medication_name: string }[],
): string {
  const parts: string[] = [];
  if (draft.overall) parts.push(`${mode === "basal" ? "Ao acordar" : "Estado atual"}: ${overallLabels[draft.overall] ?? draft.overall}.`);
  if (mode === "basal" && draft.morningDose) parts.push(`Contexto das medicações ao acordar: ${draft.morningDose}.`);
  if (mode === "livre") {
    if (draft.activity.trim()) parts.push(`Atividade e impacto: ${draft.activity.trim()}`);
    if (draft.change.trim()) parts.push(`Mudança relatada: ${draft.change.trim()}`);
  }
  const scores = questions.flatMap(q => {
    const value = checkinNumber(draft.scores[q.key] ?? "");
    if (value !== null && Number.isFinite(value) && value >= 0 && value <= 100) return [`${q.label}: ${value}/100`];
    return draft.unrated[q.key] ? [`${q.label}: ${draft.unrated[q.key].toLowerCase()}`] : [];
  });
  if (scores.length) parts.push(scores.join("; ") + ".");
  if (includeSleep) {
    const sleep = [
      draft.hours.trim() ? `${draft.hours} h dormidas` : "",
      draft.bedtime ? `deitou-se às ${draft.bedtime}` : "",
      draft.waking ? `acordou às ${draft.waking}` : "",
      draft.latency.trim() ? `latência de ${draft.latency} min` : "",
      draft.wakeUps.trim() ? `${draft.wakeUps} despertar(es)` : "",
      sleepLabels[draft.sleepStatus], restorativeLabels[draft.restorative], draft.sleepContext.trim(),
    ].filter(Boolean);
    if (sleep.length) parts.push(`Sono: ${sleep.join("; ")}.`);
  }
  if (draft.notes.trim()) parts.push(`Relato: ${draft.notes.trim()}`);
  if (draft.effectSummary.trim()) parts.push(`Efeitos percebidos: ${draft.effectSummary.trim()}`);
  if (draft.confounders.trim()) parts.push(`Contexto: ${draft.confounders.trim()}`);
  for (const med of medications) {
    if (draft.perceived[med.id]?.trim()) parts.push(`Percepção sobre ${med.medication_name}: ${draft.perceived[med.id].trim()}`);
  }
  if (draft.clinicalNote.trim()) parts.push(`Observação: ${draft.clinicalNote.trim()}`);
  return parts.join("\n");
}
