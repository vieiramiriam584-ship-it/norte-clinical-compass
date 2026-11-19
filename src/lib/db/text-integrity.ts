// PostgREST serializes timestamptz in the database timezone and may omit trailing zeros.
const timestampFields = new Set(["at", "started_at", "recorded_at", "assessed_at", "reference_time", "created_at", "updated_at", "legacy_updated_at", "reviewed_at"]);
const zonedTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.(\d{1,6}))?(?:Z|[+-]\d{2}:\d{2})$/;

function sameInstant(left: string, right: unknown): boolean {
  if (typeof right !== "string") return false;
  const a = zonedTimestamp.exec(left);
  const b = zonedTimestamp.exec(right);
  if (!a || !b) return false;
  // Date.parse resolves milliseconds. Compare the remaining microseconds separately.
  return Date.parse(left) === Date.parse(right)
    && (a[1] ?? "").padEnd(6,"0").slice(3) === (b[1] ?? "").padEnd(6,"0").slice(3);
}

/** Compara os textos enviados com os devolvidos pelo banco; lista campos truncados ou alterados. */
export function findTextMismatches(sent: Record<string, unknown>, saved: Record<string, unknown>): string[] {
  const bad: string[] = [];
  for (const [k, v] of Object.entries(sent)) {
    if (typeof v !== "string" || saved[k] === v) continue;
    if (timestampFields.has(k) && sameInstant(v, saved[k])) continue;
    bad.push(k);
  }
  return bad;
}

export function assertTextPersisted(table: string, sent: unknown, saved: unknown): void {
  const bad = findTextMismatches((sent ?? {}) as Record<string, unknown>, (saved ?? {}) as Record<string, unknown>);
  if (bad.length) throw new Error(`Falha de integridade ao salvar em ${table}: texto não foi gravado integralmente (${bad.join(", ")}). Confira o registro antes de tentar novamente.`);
}

