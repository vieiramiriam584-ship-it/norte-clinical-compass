import type { CheckinRow, JournalRow } from "@/lib/db/workspace";
import { normalize } from "@/lib/domain";
import { object } from "@/lib/engine/treatment-checkin";
import { observedCheckinText } from "@/lib/engine/checkin-narrative";

export type JournalFeedItem = { key: string; kind: "checkin"; at: string; row: CheckinRow } | { key: string; kind: "narrative"; at: string; row: JournalRow };
export type JournalFeedFilter = { query: string; kind: "all" | "checkin" | "narrative"; favorites: boolean; archived: boolean };

export function journalFeed(journal: JournalRow[], checkins: CheckinRow[], filter: JournalFeedFilter): JournalFeedItem[] {
  const query = normalize(filter.query);
  const narratives: JournalFeedItem[] = filter.kind === "checkin" ? [] : journal
    .filter(row => row.archived === filter.archived && (!filter.favorites || row.is_favorite)
      && (!query || normalize([row.title, row.body, row.location, ...row.tags].join(" ")).includes(query)))
    .map(row => ({ key: "journal:" + row.id, kind: "narrative", at: row.at, row }));
  const checks: JournalFeedItem[] = filter.kind === "narrative" || filter.archived || filter.favorites ? [] : checkins
    .filter(row => object(row.sleep).diary !== "night")
    .filter(row => !query || normalize([row.kind, row.overall, String(object(object(row.sleep).clinical).purpose ?? ""), observedCheckinText(row)].join(" ")).includes(query))
    .map(row => ({ key: "checkin:" + row.id, kind: "checkin", at: row.at, row }));
  return [...narratives, ...checks].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
