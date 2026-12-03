import type { CheckinRow } from "@/lib/db/workspace";
import { CLINICAL_ZONE, clinicalDate, clinicalDateTime, clinicalInput, parseClinicalInput } from "@/lib/engine/clinical-workbench";
import { nightsFrom, object } from "@/lib/engine/night-diary";

export { CLINICAL_ZONE, clinicalDate, clinicalDateTime, parseClinicalInput };
export const journalInput = (at?: string | null) => at && Number.isFinite(Date.parse(at)) ? clinicalInput(at) : "";
export function journalDayOffset(day: string, offset: number) {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
/** Project legacy basals into the clinical calendar without rewriting the source record. */
export function journalNights(rows: CheckinRow[]) {
  return nightsFrom(rows.map(row => {
    const sleep = object(row.sleep);
    return row.kind === "basal" && typeof sleep.wakeDate !== "string"
      ? { ...row, sleep: { ...sleep, wakeDate: clinicalDate(row.at) } as CheckinRow["sleep"] } : row;
  }));
}
