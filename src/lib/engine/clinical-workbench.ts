import type { CheckinRow, JournalRow, Workspace } from "@/lib/db/workspace";
import type { PatientMedication } from "@/lib/db/medication-inventory";
import { observedCheckinText } from "./checkin-narrative";
import { CLINICAL_SCORE_FIELDS } from "./longitudinal-checkins";
import { catalogue, object, readFrame } from "./treatment-checkin";

export const CLINICAL_ZONE = "America/Sao_Paulo";
export const WORKBENCH_VERSION = "norte-acompanhamento-1";
export type WorkbenchKind = "hypothesis" | "decision" | "adherence";
export type SourceKind = "checkin" | "dose" | "vital" | "chart";
export interface ClinicalSource { key: string; id: string; kind: SourceKind; at: string; revision: string; label: string; text: string }
export interface WorkbenchDraft {
  kind: WorkbenchKind; title: string; status: string; at: string; reviewDate: string;
  medicationId: string; target: string; origin: string; fields: Record<string, string>;
  barriers: string[]; sources: ClinicalSource[];
}
export interface WorkbenchItem extends WorkbenchDraft { row: JournalRow }
export const WORKBENCH_KINDS = {
  hypothesis: { label: "Hipótese clínica", plural: "Hipóteses", statuses: { open: "Em investigação", supported: "Apoiada pelos dados", weakened: "Enfraquecida", indeterminate: "Indeterminada", completed: "Revisão concluída" } },
  decision: { label: "Decisão em discussão", plural: "Decisões", statuses: { proposed: "Proposta", agreed: "Acordada, implementação a conferir", discarded: "Descartada", completed: "Discussão concluída" } },
  adherence: { label: "Apoio à adesão", plural: "Adesão", statuses: { open: "A esclarecer", in_progress: "Ação combinada", reviewed: "Reavaliada", completed: "Acompanhamento concluído" } },
} as const;
export const WORKBENCH_FIELDS: Record<WorkbenchKind, { key: string; label: string; hint?: string }[]> = {
  hypothesis: [
    { key: "observation", label: "O que precisa ser explicado?", hint: "Descreva o achado e o período, sem presumir a causa." },
    { key: "support", label: "Observações favoráveis" }, { key: "against", label: "Observações contrárias" },
    { key: "alternatives", label: "Explicações concorrentes" }, { key: "prediction", label: "O que esperaríamos observar?" },
    { key: "nextData", label: "Próxima informação útil" }, { key: "conclusion", label: "Interpretação da revisão" },
  ],
  decision: [
    { key: "objective", label: "Problema e objetivo funcional" },
    { key: "option", label: "Estratégia em discussão", hint: "Manter, redistribuir, titular, reduzir, substituir, retirar ou acompanhar sem mudança." },
    { key: "rationale", label: "Racional e dados que sustentam a proposta" }, { key: "alternatives", label: "Alternativas disponíveis" },
    { key: "expected", label: "Benefício esperado e prazo de avaliação" }, { key: "monitoring", label: "O que acompanhar e em que contexto" },
    { key: "favorable", label: "Critérios de resposta favorável" }, { key: "unfavorable", label: "Critérios de resposta insuficiente ou prejudicial" },
    { key: "missing", label: "Dado que falta para decidir" }, { key: "conclusion", label: "Decisão profissional e pendências" },
  ],
  adherence: [
    { key: "period", label: "Período conversado" }, { key: "account", label: "Como o tratamento foi usado?", hint: "Relato explícito: tomadas, mudanças orientadas, dificuldades ou informação ainda incompleta." },
    { key: "preference", label: "O que ajudaria, segundo o paciente?" }, { key: "action", label: "Ação combinada" },
    { key: "responsible", label: "Quem fará o quê?" }, { key: "outcome", label: "Resultado na reavaliação" },
  ],
};
export const ADHERENCE_BARRIERS = [
  { key: "memory", label: "Esquecimento / organização", suggestion: "Combinar uma pista da rotina e uma forma simples de registrar a tomada." },
  { key: "access", label: "Acesso / estoque", suggestion: "Conferir disponibilidade, retirada, transporte e responsável pela reposição." },
  { key: "adverse", label: "Efeitos incômodos", suggestion: "Descrever o efeito, horário e impacto para discutir a estratégia com o prescritor." },
  { key: "benefit", label: "Benefício insuficiente", suggestion: "Definir um alvo funcional observável e revisar a resposta no período combinado." },
  { key: "understanding", label: "Dúvida sobre o esquema", suggestion: "Rever a posologia em conjunto e pedir que o paciente explique como a entendeu." },
  { key: "preference", label: "Preferências / receios", suggestion: "Explorar expectativas, preocupações e alternativas aceitáveis para o paciente." },
  { key: "routine", label: "Rotina / sono / alimentação", suggestion: "Identificar a dificuldade concreta e uma adaptação viável da rotina." },
  { key: "unknown", label: "Motivo ainda desconhecido", suggestion: "Esclarecer primeiro; ausência de registro não comprova omissão de medicamento." },
] as const;

export function clinicalDate(at: string | number): string {
  const value = new Date(at);
  if (!Number.isFinite(+value)) return "";
  return new Intl.DateTimeFormat("sv-SE", { timeZone: CLINICAL_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(value);
}
export function clinicalDateTime(at: string | number | null | undefined): string {
  return at != null && Number.isFinite(+new Date(at)) ? new Intl.DateTimeFormat("pt-BR", { timeZone: CLINICAL_ZONE, dateStyle: "short", timeStyle: "short" }).format(new Date(at)) : "Não informado";
}
export function clinicalInput(at: string | number): string {
  const parts = new Intl.DateTimeFormat("sv-SE", { timeZone: CLINICAL_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(at));
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
/** Resolve wall-clock input in the named zone, including historical offset changes. */
export function parseClinicalInput(input: string): string | null {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(input)) return null;
  const target = Date.parse(input + ":00Z");
  if (!Number.isFinite(target)) return null;
  let value = target;
  for (let i = 0; i < 4; i++) {
    const rendered = Date.parse(clinicalInput(value) + ":00Z");
    value += target - rendered;
  }
  return clinicalInput(value) === input ? new Date(value).toISOString() : null;
}
const validText = (value: unknown) => typeof value === "string" ? value : "";
export function workbenchItems(rows: JournalRow[], patientId: string, referenceTime = Infinity): WorkbenchItem[] {
  return rows.flatMap(row => {
    const meta = object(row.legacy_payload), saved = object(meta.workbench);
    if (row.archived || row.source_system !== "patient_chart_v1" || meta.patient_id !== patientId || saved.version !== 1 || !Object.hasOwn(WORKBENCH_KINDS, String(saved.kind)) || !Number.isFinite(Date.parse(row.at)) || Date.parse(row.at) > referenceTime) return [];
    const kind = saved.kind as WorkbenchKind;
    const fields = Object.fromEntries(Object.entries(object(saved.fields)).filter(([, value]) => typeof value === "string")) as Record<string, string>;
    const sources = Array.isArray(saved.sources) ? saved.sources.filter((value): value is ClinicalSource => {
      const s = object(value); return ["key", "id", "kind", "at", "revision", "label", "text"].every(key => typeof s[key] === "string") && ["dose", "checkin", "vital", "chart"].includes(String(s.kind));
    }) : [];
    return [{ row, kind, title: row.title, at: row.at, status: validText(saved.status), reviewDate: validText(saved.reviewDate), medicationId: validText(saved.medicationId), target: validText(saved.target), origin: validText(meta.origin), fields,
      barriers: Array.isArray(saved.barriers) ? saved.barriers.filter((v): v is string => typeof v === "string") : [], sources }];
  }).sort((a, b) => b.row.at.localeCompare(a.row.at));
}
export function newWorkbenchDraft(kind: WorkbenchKind, at: number): WorkbenchDraft {
  return { kind, at: new Date(at).toISOString(), title: "", status: Object.keys(WORKBENCH_KINDS[kind].statuses)[0], reviewDate: "", medicationId: "", target: "", origin: "Avaliação profissional", fields: {}, barriers: [], sources: [] };
}
const isNight = (check: CheckinRow) => object(check.sleep).diary === "night";
const checkinType = (check: CheckinRow) => isNight(check) ? "night" : check.kind;
function checkinStatement(check: CheckinRow): string {
  const overall = typeof check.overall === "string" && check.overall.trim() ? `Estado geral informado: ${check.overall.replace(/_/g, " ")}.` : "";
  return [overall, observedCheckinText(check)].filter(Boolean).join("\n");
}
export function clinicalSources(ws: Workspace, referenceTime: number): ClinicalSource[] {
  const items: ClinicalSource[] = [
    ...ws.checkins.map(c => ({ key: "checkin:" + c.id, id: c.id, kind: "checkin" as const, at: c.at, revision: c.updated_at, label: isNight(c) ? "Diário do sono" : c.kind === "basal" ? "Check-in basal" : "Check-in livre", text: checkinStatement(c) || (Object.keys(object(c.scores)).length ? "Indicadores registrados: " + Object.entries(object(c.scores)).filter(([, v]) => typeof v === "number").map(([k, v]) => k + " " + v + "/100").join("; ") : "Sem avaliação numérica ou narrativa.") })),
    ...ws.doses.filter(d => !d.archived && !d.demo).map(d => ({ key: "dose:" + d.id, id: d.id, kind: "dose" as const, at: d.at, revision: d.updated_at, label: d.substance_name, text: [d.is_unknown_dose ? "Quantidade desconhecida" : d.amount + " " + d.unit, d.route, d.formulation, d.is_dose_estimate ? "Quantidade estimada" : "", d.notes].filter(Boolean).join(" · ") })),
    ...ws.vitals.filter(v => !v.demo).map(v => ({ key: "vital:" + v.id, id: v.id, kind: "vital" as const, at: v.at, revision: v.updated_at, label: "Sinais vitais", text: [v.sys == null ? "" : "PAS " + v.sys + " mmHg", v.dia == null ? "" : "PAD " + v.dia + " mmHg", v.hr == null ? "" : "FC " + v.hr + " bpm", v.rr == null ? "" : "FR " + v.rr + "/min", v.spo2 == null ? "" : "SpO₂ " + v.spo2 + "%"].filter(Boolean).join(" · ") })),
    ...(ws.chartEntries ?? []).filter(r => !r.archived && !object(r.legacy_payload).workbench).map(r => ({ key: "chart:" + r.id, id: r.id, kind: "chart" as const, at: r.at, revision: r.updated_at, label: r.title, text: r.body })),
  ];
  return items.filter(s => Number.isFinite(Date.parse(s.at)) && Date.parse(s.at) <= referenceTime).sort((a, b) => b.at.localeCompare(a.at));
}
export function workbenchPatch(draft: WorkbenchDraft, patientId: string, availableSources: ClinicalSource[], original?: JournalRow, now = Date.now()) {
  if (!patientId) throw Error("Defina o prontuário antes de salvar.");
  if (original && (object(original.legacy_payload).patient_id !== patientId || original.source_system !== "patient_chart_v1")) throw Error("Este registro pertence a outro prontuário.");
  if (!draft.title.trim()) throw Error("Dê um título ao acompanhamento.");
  if (!Number.isFinite(Date.parse(draft.at)) || Date.parse(draft.at) > now) throw Error("Informe uma data de avaliação válida, até o momento atual.");
  if (!Object.hasOwn(WORKBENCH_KINDS[draft.kind].statuses, draft.status)) throw Error("Situação incompatível com o tipo de acompanhamento.");
  if (draft.reviewDate && (!/^\d{4}-\d\d-\d\d$/.test(draft.reviewDate) || clinicalDate(draft.reviewDate + "T12:00:00-03:00") !== draft.reviewDate)) throw Error("Informe uma data de revisão válida.");
  const previous = workbenchItems(original ? [original] : [], patientId)[0];
  for (const source of draft.sources) {
    if (!Number.isFinite(Date.parse(source.at)) || Date.parse(source.at) > Date.parse(draft.at)) throw Error("Uma fonte é posterior à avaliação ou tem data inválida. Ajuste a data ou retire o vínculo.");
    if (previous?.sources.some(s => JSON.stringify(s) === JSON.stringify(source))) continue;
    const live = availableSources.find(s => s.key === source.key);
    if (!live || live.revision !== source.revision || live.text !== source.text || live.at !== source.at) throw Error("Uma fonte vinculada mudou. Confira o registro de origem e selecione-o novamente.");
  }
  const fields = Object.fromEntries(Object.entries(draft.fields).filter(([, value]) => typeof value === "string").map(([key, value]) => [key, value.trim()]));
  const labels = new Map(WORKBENCH_FIELDS[draft.kind].map(field => [field.key, field.label]));
  const metadata = { ...object(original?.legacy_payload), version: 1, patient_id: patientId, section: "Acompanhamento clínico", origin: draft.origin,
    workbench: { ...object(object(original?.legacy_payload).workbench), version: 1, kind: draft.kind, status: draft.status, reviewDate: draft.reviewDate, medicationId: draft.medicationId, target: draft.target, fields, barriers: [...new Set(draft.barriers)], sources: draft.sources } };
  return { title: draft.title.trim(), at: draft.at, body: Object.entries(fields).filter(([, v]) => v).map(([k, v]) => `${labels.get(k) ?? k}: ${v}`).join("\n"), source_system: "patient_chart_v1", data_nature: "relatado", legacy_payload: metadata,
    change_reason: original ? "Revisão de acompanhamento clínico, preservando o histórico de auditoria" : "Acompanhamento clínico estruturado" };
}

const DAY = 86_400_000;
const numeric = (value: unknown, max = 100): number | null => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max ? value : null;
const median = (values: number[]) => { const xs = [...values].sort((a, b) => a - b); return xs.length ? (xs[Math.floor((xs.length - 1) / 2)] + xs[Math.floor(xs.length / 2)]) / 2 : null; };
export function clinicalCoverage(ws: Workspace, referenceTime: number, days: number) {
  const from = referenceTime - days * DAY;
  const inRange = (at: string) => Date.parse(at) > from && Date.parse(at) <= referenceTime;
  const doses = ws.doses.filter(d => !d.archived && !d.demo && inRange(d.at));
  const checks = ws.checkins.filter(c => inRange(c.at));
  const doseDays = new Set(doses.map(d => clinicalDate(d.at))), checkDays = new Set(checks.map(c => clinicalDate(c.at)));
  // Rolling periods can touch days + 1 civil dates; label the actual count.
  const dates: string[] = [];
  for (let t = from + 1; t <= referenceTime; t += DAY) dates.push(clinicalDate(t));
  dates.push(clinicalDate(referenceTime));
  const calendar = [...new Set(dates)].map(day => ({ day, doses: doseDays.has(day), checkin: checkDays.has(day) }));
  return { from, to: referenceTime, doses, checks, calendar, doseDays: doseDays.size, checkinDays: checkDays.size, basal: checks.filter(c => checkinType(c) === "basal").length, free: checks.filter(c => checkinType(c) === "livre").length, nights: checks.filter(isNight).length,
    sleep: checks.filter(c => numeric(object(c.sleep).hours, 24) !== null).length, incompleteDoses: doses.filter(d => d.is_unknown_dose || !d.route || !d.formulation || !d.amount).length };
}
export interface PeriodComparison { key: string; label: string; kind: string; unit: string; before: number | null; after: number | null; delta: number | null; beforeCount: number; afterCount: number; direction: "up" | "down" | null; sourceIds: string[]; comparable: boolean; reason: string }
export function compareClinicalPeriods(checks: CheckinRow[], referenceTime: number, days: number): PeriodComparison[] {
  const boundary = referenceTime - days * DAY, start = boundary - days * DAY;
  const valid = checks.filter(c => Date.parse(c.at) > start && Date.parse(c.at) <= referenceTime);
  const comparisons: PeriodComparison[] = [];
  for (const kind of ["basal", "livre", "night"]) {
    const rows = valid.filter(c => checkinType(c) === kind);
    const keys = new Set(kind === "night" ? [] : rows.flatMap(c => Object.keys(object(c.scores))));
    if ((kind === "basal" || kind === "night") && rows.some(c => numeric(object(c.sleep).hours, 24) !== null)) keys.add("sleep_hours");
    for (const key of keys) {
      const fallback = CLINICAL_SCORE_FIELDS[key];
      const target = catalogue.find(t => t.key === key);
      const definitions = new Set<string>();
      let label = target?.label ?? fallback?.label ?? key, direction: "up" | "down" | null = target?.direction ?? fallback?.improvedWhen ?? null;
      const values = rows.flatMap(c => {
        const n = key === "sleep_hours" ? numeric(object(c.sleep).hours, 24) : numeric(object(c.scores)[key]);
        if (n === null) return [];
        const question = readFrame(c.sleep)?.questions.find(q => q.key === key);
        if (question) { definitions.add([question.label, question.direction, question.question].join("|")); label = question.label; direction = question.direction; }
        else definitions.add(key === "sleep_hours" ? "sleep_hours" : "legacy:" + key);
        return [{ id: c.id, value: n, before: Date.parse(c.at) <= boundary }];
      });
      if (!values.length) continue;
      const a = values.filter(v => v.before).map(v => v.value), b = values.filter(v => !v.before).map(v => v.value);
      const comparable = definitions.size === 1;
      const before = median(a), after = median(b);
      comparisons.push({ key, label: key === "sleep_hours" ? "Duração do sono" : label, kind, unit: key === "sleep_hours" ? "h" : "/100", direction: key === "sleep_hours" ? null : direction,
        before, after, delta: comparable && before !== null && after !== null ? after - before : null, beforeCount: a.length, afterCount: b.length, sourceIds: values.map(v => v.id), comparable,
        reason: !comparable ? "Pergunta ou âncora mudou entre os registros; comparação numérica suspensa." : !a.length || !b.length ? "Um dos períodos não tem observações deste indicador." : Math.min(a.length, b.length) < 2 ? "Poucas observações: diferença descritiva, sem tendência confirmada." : "Medianas dos registros; contextos, frequência de resposta e mudanças simultâneas podem influenciar a diferença." });
    }
  }
  return comparisons;
}

export function buildClinicalHandoff(ws: Workspace, patient: { id: string; code: string }, medications: PatientMedication[], referenceTime: number, days: number) {
  const coverage = clinicalCoverage(ws, referenceTime, days);
  const records = workbenchItems(ws.chartEntries ?? [], patient.id, referenceTime);
  const treatments = medications.filter(m => m.patient_id === patient.id).map(m => ({ id: m.id, name: m.medication_name, status: m.status, prescription: m.prescribed_dose, route: m.route, formulation: m.formulation, start: m.start_date, end: m.end_date, revisionRecordedAt: m.updated_at, regimen: m.regimen ?? {}, indication: m.indication }));
  const doseView = (d: Workspace["doses"][number]) => ({ id: d.id, at: d.at, recordedAt: d.created_at, updatedAt: d.updated_at, substanceId: d.substance_id, substance: d.substance_name, amount: d.is_unknown_dose ? null : d.amount, unit: d.unit, route: d.route, formulation: d.formulation, estimated: d.is_dose_estimate, unknown: d.is_unknown_dose, origin: d.source_label, notes: d.notes, context: d.meal_context, productSnapshot: d.product_snapshot });
  const preceding = ws.doses.filter(d => !d.archived && !d.demo && Number.isFinite(Date.parse(d.at)) && Date.parse(d.at) <= coverage.from).map(doseView);
  const substanceIds = new Set([...coverage.doses.map(d => d.substance_id), ...preceding.map(d => d.substanceId)]);
  const relevantRuleIds = new Set(ws.participants.filter(p => p.substance_id && substanceIds.has(p.substance_id)).map(p => p.rule_id));
  const comparisons = compareClinicalPeriods(ws.checkins, referenceTime, days);
  const report = {
    version: WORKBENCH_VERSION, generatedAt: new Date().toISOString(), timeZone: CLINICAL_ZONE, patient: { id: patient.id, code: patient.code },
    period: { fromExclusive: new Date(coverage.from).toISOString(), toInclusive: new Date(referenceTime).toISOString(), days },
    coverage: { recordedDoses: coverage.doses.length, diaryRecords: coverage.checks.length, checkins: coverage.basal + coverage.free, calendar: coverage.calendar, basal: coverage.basal, free: coverage.free, nightEntries: coverage.nights, sleepRecords: coverage.sleep },
    treatmentSnapshot: { explanation: "Cadastro atual, com datas de vigência e revisão. Não é reconstrução histórica da prescrição nem comprovação de administrações.", medications: treatments },
    administrations: coverage.doses.map(doseView),
    observations: coverage.checks.map(c => ({ id: c.id, at: c.at, recordedAt: c.created_at, kind: c.kind, entryType: checkinType(c), overall: c.overall, scores: c.scores, sleep: c.sleep, statements: checkinStatement(c) })),
    vitalSigns: ws.vitals.filter(v => !v.demo && Date.parse(v.at) > coverage.from && Date.parse(v.at) <= referenceTime).map(v => ({ id: v.id, at: v.at, sys: v.sys, dia: v.dia, hr: v.hr, rr: v.rr, spo2: v.spo2, position: v.position })),
    comparisons, clinicalWork: records.map(({ row, ...item }) => ({ id: row.id, recordedAt: row.created_at, updatedAt: row.updated_at, ...item })),
    initialConditions: { completeness: "Histórico anterior incompleto ou não verificado; ausência de registros não estabelece carga residual zero.", precedingRecordedAdministrations: preceding },
    modelReferences: {
      explanation: "Versões cadastradas no momento da exportação, com origem e revisão; não reconstituem parâmetros antigos alterados sem consultar a auditoria.",
      substances: ws.substances.filter(s => substanceIds.has(s.id)).map(s => ({ id: s.id, name: s.name, librarySlug: s.library_slug, updatedAt: s.updated_at, pdProfile: s.pd_profile, pkEvents: s.pk_events, sourceLinks: s.source_links })),
      pkParameters: ws.pkParams.filter(p => substanceIds.has(p.substance_id)),
      curves: ws.curves.filter(c => substanceIds.has(c.substance_id)), pdProfiles: ws.pdProfiles.filter(p => substanceIds.has(p.substance_id)),
      qualitativeAndReferenceEffects: ws.effects.filter(e => substanceIds.has(e.substance_id)),
      sources: ws.sources.filter(s => s.substance_id && substanceIds.has(s.substance_id)),
      interactionRules: ws.rules.filter(r => !r.archived && (relevantRuleIds.has(r.id) || r.owner_substance_id && substanceIds.has(r.owner_substance_id))),
      interactionParticipants: ws.participants.filter(p => relevantRuleIds.has(p.rule_id)),
    },
    limitations: ["Registros são relatos/documentos, não observação contínua nem comprovação de todas as tomadas.", "Não foram imputados dias sem dados, sintomas ou doses; nenhuma proposta modificou o tratamento.", "Associação temporal não estabelece causalidade. A tolerância subjetiva não desconta automaticamente risco.", "Ideação suicida e estado clínico exigem descrição própria; ausência de registro não equivale a avaliação negativa.", "A exportação contém a versão atual dos registros; o histórico completo de auditoria permanece no prontuário."],
  };
  const bullet = (values: string[]) => values.length ? values.map(v => "- " + v).join("\n") : "Sem dados registrados nesta seção.";
  const status = (item: WorkbenchItem) => (WORKBENCH_KINDS[item.kind].statuses as Record<string, string>)[item.status] ?? item.status;
  const markdown = [
    `# Resumo clínico — ${patient.code}`, `Versão ${WORKBENCH_VERSION} · ${CLINICAL_ZONE}\n\nPeríodo: após ${clinicalDateTime(coverage.from)} até ${clinicalDateTime(referenceTime)}.`,
    "## Cobertura", `${coverage.doses.length} administrações registradas em ${coverage.doseDays} dias civis; ${coverage.basal + coverage.free} check-ins (${coverage.basal} basais, ${coverage.free} livres) e ${coverage.nights} entradas do diário do sono; ${coverage.sleep} registros com horas de sono. O intervalo toca ${coverage.calendar.length} dias civis; as datas nas extremidades podem estar parciais.`,
    "## Tratamento cadastrado", report.treatmentSnapshot.explanation, bullet(treatments.map(m => `${m.name} · ${m.status} · ${m.prescription || "posologia não descrita"} · ${m.route || "via pendente"} · ${m.formulation || "formulação pendente"}. Vigência ${m.start || "não informada"} a ${m.end || "não informada"}; revisão ${clinicalDateTime(m.revisionRecordedAt)}.`)),
    "## Administrações efetivamente registradas", bullet(coverage.doses.map(d => `${clinicalDateTime(d.at)} · ${d.substance_name} · ${d.is_unknown_dose ? "quantidade desconhecida" : d.amount + " " + d.unit}${d.is_dose_estimate ? " (estimada)" : ""} · ${d.route || "via não informada"} · ${d.formulation || "formulação não informada"} [${d.id}]`)),
    "## Evolução descritiva por domínio", `Comparação com os ${days} dias imediatamente anteriores. Basais, livres e diário noturno permanecem separados. Valores em /100 mantêm a escala interna; horas de sono permanecem em h.`,
    bullet(comparisons.map(c => `${c.label} · ${c.kind}: mediana ${c.before ?? "sem dados"} → ${c.after ?? "sem dados"} ${c.unit}; n=${c.beforeCount}/${c.afterCount}${c.delta === null ? "" : "; diferença " + (c.delta > 0 ? "+" : "") + c.delta.toLocaleString("pt-BR") + (c.unit === "h" ? " h" : " pontos")}. ${c.reason}`)),
    "## Relatos, funcionamento e sono", bullet(report.observations.map(c => `${clinicalDateTime(c.at)} · ${c.entryType === "night" ? "diário do sono" : c.kind} [${c.id}]\n${c.statements || "Sem narrativa; conferir indicadores no arquivo estruturado."}${numeric(object(c.sleep).hours,24) === null ? "" : "\nSono relatado: " + object(c.sleep).hours + " h."}`)),
    "## Hipóteses, decisões e apoio à adesão", bullet(records.map(item => `${WORKBENCH_KINDS[item.kind].label}: ${item.title} · ${status(item)} · revisão prevista ${item.reviewDate || "não definida"}.\n${item.row.body}${item.sources.length ? "\nFontes: " + item.sources.map(s => s.key).join(", ") : ""}`)),
    "## Condições iniciais e limites", `${preceding.length} administrações anteriores ao período permanecem no arquivo JSON para reconstrução de exposição, sem supor completude.`, bullet(report.limitations),
  ].join("\n\n");
  return { report, markdown };
}
