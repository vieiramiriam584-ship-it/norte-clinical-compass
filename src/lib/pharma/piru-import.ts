import type { DoseLog, JournalSession } from "./types";

export interface PiruImportPreview {
  logs: DoseLog[];
  sessions: JournalSession[];
  experiences: number;
  skipped: number;
  source: string;
  additionalItems: string[];
}

type AnyRecord = Record<string, unknown>;

function isRecord(value: unknown): value is AnyRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asIso(value: unknown): string | null {
  const ms = typeof value === "number" ? value : Number(value);
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null;
}

function routeLabel(value: unknown): string {
  const raw = String(value ?? "").trim();
  const labels: Record<string, string> = {
    ORAL: "Oral",
    INSUFFLATED: "Insuflada",
    INSUFFLATION: "Insuflada",
    INHALED: "Inalada",
    INHALATION: "Inalada",
    SMOKED: "Fumada",
    VAPORIZED: "Vaporizada",
    SUBLINGUAL: "Sublingual",
    RECTAL: "Retal",
    TRANSDERMAL: "Transdérmica",
    INTRAMUSCULAR: "Intramuscular",
    INTRAVENOUS: "Intravenosa",
    BUCCAL: "Bucal",
    NASAL: "Nasal",
    INTRANASAL: "Intranasal",
  };
  return labels[raw.toUpperCase()] ?? raw;
}

function textValue(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  try { return JSON.stringify(value); } catch { return String(value); }
}

function buildAdditionalItems(input: AnyRecord): string[] {
  const items: string[] = [];
  const scheduled = Array.isArray(input.dailyDoseItems) ? input.dailyDoseItems.length : 0;
  const quickLogs = Array.isArray(input.quickLogDoses) ? input.quickLogDoses.length : 0;
  const routines = Array.isArray(input.routineOccurrences) ? input.routineOccurrences.length : 0;
  const inventory = Array.isArray(input.inventory) ? input.inventory.length : 0;
  const labs = Array.isArray(input.labMeasurements) ? input.labMeasurements.length : 0;
  if (scheduled) items.push(scheduled + " esquema(s) programado(s): não convertido(s) em exposições realizadas.");
  if (quickLogs) items.push(quickLogs + " atalho(s) de registro rápido: são predefinições, não doses realizadas.");
  if (routines) items.push(routines + " ocorrência(s) de rotina: não importadas separadamente para evitar duplicar eventos.");
  if (inventory) items.push(inventory + " item(ns) de inventário: ainda sem módulo equivalente no diário.");
  if (labs) items.push(labs + " medição(ões) laboratoriais: ainda sem mapeamento no diário.");
  if (Array.isArray(input.customSubstances) && input.customSubstances.length) {
    items.push("Apresentações personalizadas serão preservadas nos registros de dose correspondentes; não serão criadas como substâncias duplicadas.");
  }
  items.push("Preferências, notificações, favoritos e cores do Piru não alteram o diário do Norte e não são aplicados.");
  return items;
}

function parseLegacyBackup(input: AnyRecord): PiruImportPreview {
  const logs: DoseLog[] = [];
  const sessions: JournalSession[] = [];
  let skipped = 0;

  (input.experiences as unknown[]).forEach((experience, experienceIndex) => {
    if (!isRecord(experience)) return;
    const sessionAt = asIso(experience.sortDate ?? experience.creationDate) ?? new Date(0).toISOString();
    const sessionId = ["piru-session", experienceIndex, new Date(sessionAt).getTime()].join(":");
    const title = String(experience.title ?? "").trim() || "Entrada importada";
    const timedNotes = (Array.isArray(experience.timedNotes) ? experience.timedNotes : [])
      .filter(isRecord)
      .map((note) => ({
        at: asIso(note.time ?? note.timestamp ?? note.creationDate),
        text: String(note.text ?? note.note ?? note.content ?? ""),
      }));
    const ratings = (Array.isArray(experience.ratings) ? experience.ratings : [])
      .map((rating, ratingIndex) => {
        if (!isRecord(rating)) return { label: "Avaliação " + (ratingIndex + 1), value: textValue(rating) };
        const label = String(rating.label ?? rating.name ?? rating.title ?? rating.type ?? ("Avaliação " + (ratingIndex + 1)));
        const value = rating.value ?? rating.score ?? rating.rating ?? rating.description ?? "";
        return { label, value: textValue(value) };
      });

    sessions.push({
      id: sessionId,
      title,
      at: sessionAt,
      location: String(experience.location ?? ""),
      text: String(experience.text ?? ""),
      isFavorite: experience.isFavorite === true,
      timedNotes,
      ratings,
      sourceLabel: String(input.exportSource ?? "Piru Track"),
      externalSourceId: sessionId,
    });

    if (!Array.isArray(experience.ingestions)) return;
    experience.ingestions.forEach((entry, ingestionIndex) => {
      if (!isRecord(entry)) {
        skipped += 1;
        return;
      }
      const substanceName = String(entry.substanceName ?? "").trim();
      const rawTime = entry.time ?? entry.creationDate;
      const timestamp = typeof rawTime === "number" ? rawTime : Number(rawTime);
      if (!substanceName || !Number.isFinite(timestamp) || timestamp <= 0) {
        skipped += 1;
        return;
      }

      const rawDose = entry.dose;
      const amount = typeof rawDose === "number" && Number.isFinite(rawDose)
        ? String(rawDose)
        : typeof rawDose === "string" ? rawDose.trim() : "";
      const rawDeviation = entry.estimatedDoseStandardDeviation;
      const deviation = typeof rawDeviation === "number" && Number.isFinite(rawDeviation)
        ? rawDeviation
        : null;
      const externalSourceId = ["piru", experienceIndex, ingestionIndex, Math.trunc(timestamp)].join(":");

      logs.push({
        id: externalSourceId,
        demo: false,
        substanceId: null,
        sessionId,
        substanceName,
        amount,
        unit: String(entry.units ?? ""),
        formulation: "",
        route: routeLabel(entry.administrationRoute),
        at: new Date(timestamp).toISOString(),
        context: "",
        notes: String(entry.notes ?? ""),
        effects: "",
        sourceLabel: String(input.exportSource ?? "Piru Track"),
        externalSourceId,
        isDoseEstimate: entry.isDoseAnEstimate === true,
        estimatedDoseStandardDeviation: deviation,
        stomachFullness: entry.stomachFullness == null ? null : String(entry.stomachFullness),
        hiddenInTimeline: entry.isHiddenInTimeline === true,
      });
    });
  });

  if (logs.length === 0 && sessions.length === 0) {
    throw new Error("O backup foi lido, mas não contém entradas válidas para importar.");
  }

  return {
    logs,
    sessions,
    experiences: (input.experiences as unknown[]).length,
    skipped,
    source: String(input.exportSource ?? "Piru Track"),
    additionalItems: [],
  };
}

function parseV2Backup(input: AnyRecord): PiruImportPreview {
  const logs: DoseLog[] = [];
  const sessions: JournalSession[] = [];
  let skipped = 0;
  const customSubstances = (Array.isArray(input.customSubstances) ? input.customSubstances : []).filter(isRecord);
  const customByName = new Map(customSubstances.map((item) => [String(item.name ?? "").trim().toLocaleLowerCase("pt-BR"), item]));
  const rawSessions = input.sessions as unknown[];

  rawSessions.forEach((rawSession, sessionIndex) => {
    if (!isRecord(rawSession)) {
      skipped += 1;
      return;
    }
    const sourceSessionId = String(rawSession.id ?? ("session-" + sessionIndex)).trim();
    const rawDoses = (Array.isArray(rawSession.doses) ? rawSession.doses : []).filter(isRecord);
    const firstDoseAt = rawDoses.map((dose) => asIso(dose.timestamp)).find(Boolean) ?? null;
    const sessionAt = asIso(rawSession.startDate) ?? firstDoseAt ?? new Date(0).toISOString();
    const stableSessionId = "piru-v2-session:" + sourceSessionId;
    const rawTitle = String(rawSession.title ?? "").trim();
    const title = rawTitle || ("Sessão " + new Date(sessionAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }));
    const rawNotes = Array.isArray(rawSession.notes) ? rawSession.notes : [];
    const noteText = rawNotes.map((note) => {
      if (isRecord(note)) return String(note.text ?? note.note ?? note.content ?? textValue(note));
      return textValue(note);
    }).filter(Boolean).join("\n");

    sessions.push({
      id: stableSessionId,
      title,
      at: sessionAt,
      location: "",
      text: noteText,
      isFavorite: rawSession.isFavorite === true,
      timedNotes: [],
      ratings: [],
      sourceLabel: String(input.appVersion ?? "Piru Track") + " · exportação v2",
      externalSourceId: sourceSessionId,
    });

    rawDoses.forEach((dose, doseIndex) => {
      const substanceName = String(dose.displayNameSnapshot ?? dose.substance ?? "").trim();
      const at = asIso(dose.timestamp);
      if (!substanceName || !at) {
        skipped += 1;
        return;
      }
      const originalDoseId = String(dose.id ?? (sourceSessionId + ":" + doseIndex + ":" + at));
      const unknownDose = dose.isUnknownDose === true;
      const approximate = dose.isApproximate === true;
      const amount = unknownDose ? "" : textValue(dose.amount).trim();
      const unit = unknownDose ? "" : textValue(dose.unit).trim();
      const combinationName = String(dose.combinationName ?? "").trim();
      const custom = combinationName ? customByName.get(combinationName.toLocaleLowerCase("pt-BR")) : undefined;
      let formulation = combinationName;
      if (custom && Array.isArray(custom.components)) {
        const components = custom.components.filter(isRecord).map((component) => {
          const amountPerUnit = textValue(component.amountPerUnit);
          const componentUnit = textValue(component.unit);
          const substance = String(component.substance ?? "").trim();
          return [substance, amountPerUnit && componentUnit ? amountPerUnit + " " + componentUnit + "/" + String(custom.unit ?? "unidade") : ""].filter(Boolean).join(": ");
        }).filter(Boolean);
        if (components.length) formulation += (formulation ? " — " : "") + components.join("; ");
      }
      const noteParts: string[] = [];
      if (dose.volumeML != null) noteParts.push("Volume registrado no Piru: " + textValue(dose.volumeML) + " mL");
      if (Array.isArray(dose.tags) && dose.tags.length) noteParts.push("Etiquetas originais: " + dose.tags.map(textValue).join(", "));
      if (unknownDose) noteParts.push("Quantidade marcada como desconhecida no arquivo de origem.");
      if (approximate) noteParts.push("Quantidade marcada como aproximada no arquivo de origem.");
      if (dose.isBackgroundMed === true) noteParts.push("Marcado como medicação de base no arquivo de origem.");
      if (dose.timeZone) noteParts.push("Fuso original: " + String(dose.timeZone));
      logs.push({
        id: "piru-v2:" + sourceSessionId + ":" + originalDoseId,
        demo: false,
        substanceId: null,
        sessionId: stableSessionId,
        substanceName,
        amount,
        unit,
        formulation,
        route: routeLabel(dose.route),
        at,
        context: dose.isBackgroundMed === true ? "Medicação de base (marcação do Piru)" : "",
        notes: noteParts.join("; "),
        effects: "",
        sourceLabel: String(input.appVersion ?? "Piru Track") + " · exportação v2",
        externalSourceId: originalDoseId,
        isDoseEstimate: approximate,
        isUnknownDose: unknownDose,
        isBackgroundMed: dose.isBackgroundMed === true,
        tags: Array.isArray(dose.tags) ? dose.tags.map(textValue) : [],
        timeZone: dose.timeZone == null ? undefined : String(dose.timeZone),
        volumeML: typeof dose.volumeML === "number" ? dose.volumeML : undefined,
        estimatedDoseStandardDeviation: null,
        stomachFullness: null,
        hiddenInTimeline: false,
      });
    });
  });

  if (logs.length === 0 && sessions.length === 0) {
    throw new Error("O backup v2 foi lido, mas não contém sessões ou doses válidas.");
  }

  return {
    logs,
    sessions,
    experiences: rawSessions.length,
    skipped,
    source: String(input.appVersion ?? "Piru Track") + " · exportação v2",
    additionalItems: buildAdditionalItems(input),
  };
}

/** Importa os formatos de diário Piru/iOS Journal v1 e Piru Export v2 sem recalcular doses ou horários. */
export function parsePiruBackup(input: unknown): PiruImportPreview {
  if (!isRecord(input)) throw new Error("Arquivo incompatível: o conteúdo não é um objeto JSON.");
  if (Array.isArray(input.experiences)) return parseLegacyBackup(input);
  if (Array.isArray(input.sessions) && (input.piruExportVersion === 2 || typeof input.appVersion === "string")) return parseV2Backup(input);
  throw new Error("Arquivo incompatível: não encontrei experiências do formato antigo nem sessões de um Piru Export v2.");
}
