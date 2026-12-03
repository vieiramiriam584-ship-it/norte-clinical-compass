import type { CheckinRow } from "@/lib/db/workspace";
import { object, previousDay } from "@/lib/engine/night-diary";
import { clinicalDate, parseClinicalInput } from "./journal-time";

export type SleepDraft = {
  patientId: string;
  date: string;
  source: CheckinRow | null;
  sleep: Record<string, unknown>;
  values: Record<string, string>;
};
export const SLEEP_FIELDS = ["bedDate", "bedtime", "waking", "hours", "goalHours", "awakenings", "latencyMinutes", "terror", "restorative", "status", "context"] as const;

export function newSleepDraft(patientId: string, date: string, source: CheckinRow | null): SleepDraft {
  const snapshot = source ? structuredClone(source) : null;
  const sleep = object(snapshot?.sleep);
  return { patientId, date, source: snapshot,
    // A basal remains its own observation. Carry sleep fields, not its mood/medication assessment.
    sleep: sleep.diary === "night" ? sleep : Object.fromEntries(SLEEP_FIELDS.filter(key => Object.hasOwn(sleep, key)).map(key => [key, sleep[key]])), values: {} };
}

export function sleepDraftValue(draft: SleepDraft, key: string): string {
  return draft.values[key] ?? (draft.sleep[key] == null ? "" : String(draft.sleep[key]));
}

export function sleepDraftPayload(draft: SleepDraft, now = new Date()) {
  const day = draft.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !parseClinicalInput(day + "T12:00") || day > clinicalDate(now.getTime())) throw new Error("Confira a data em que acordou.");
  const value = (key: string) => sleepDraftValue(draft, key);
  if (!SLEEP_FIELDS.filter(key => key !== "bedDate").some(key => value(key).trim())) throw new Error("Conte ao menos uma observação sobre a noite.");
  const sleep: Record<string, unknown> = { ...draft.sleep, diary: "night", patient_id: draft.patientId, wakeDate: day };
  for (const [key, raw] of Object.entries(draft.values)) {
    if (["hours", "goalHours", "awakenings", "latencyMinutes"].includes(key)) {
      const number = raw.trim() ? Number(raw.replace(",", ".")) : null;
      if (number !== null && (!Number.isFinite(number) || number < 0 || ((key === "hours" || key === "goalHours") && number > 24) || (key === "awakenings" && !Number.isInteger(number)))) throw new Error("Confira as durações e os despertares. Campos vazios continuam sem avaliação.");
      sleep[key] = number;
    } else sleep[key] = raw.trim();
  }
  const bedDate = value("bedDate") || previousDay(day), bedtime = value("bedtime"), waking = value("waking");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(bedDate) || !parseClinicalInput(bedDate + "T12:00") || bedDate > day) throw new Error("Confira a data em que se deitou.");
  if ([bedtime, waking].some(time => time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) throw new Error("Confira os horários de deitar e de acordar.");
  const bedAt = bedtime ? parseClinicalInput(bedDate + "T" + bedtime) : null;
  const wakeAt = waking ? parseClinicalInput(day + "T" + waking) : null;
  if (bedtime && !bedAt || waking && !wakeAt) throw new Error("Confira os horários em São Paulo; esse horário não existe nesta data.");
  if (bedAt && wakeAt && Date.parse(bedAt) > Date.parse(wakeAt)) throw new Error("O horário de deitar precisa anteceder o despertar.");
  sleep.bedDate = bedDate;
  const observed = wakeAt ? new Date(wakeAt) : day === clinicalDate(now.getTime()) ? now : new Date(parseClinicalInput(day + "T12:00")!);
  if (observed > now) throw new Error("O horário de despertar não pode estar no futuro.");
  const unchangedTime = draft.source && object(draft.source.sleep).diary === "night" && !Object.hasOwn(draft.values, "waking");
  return { at: unchangedTime ? draft.source!.at : observed.toISOString(), sleep,
    // A date anchor is not a reported waking time.
    timeKnown: Boolean(waking) };
}
