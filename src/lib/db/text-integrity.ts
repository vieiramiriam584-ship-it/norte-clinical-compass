/** Compara os textos enviados com os devolvidos pelo banco; lista campos truncados ou alterados. */
export function findTextMismatches(sent: Record<string, unknown>, saved: Record<string, unknown>): string[] {
  const bad: string[] = [];
  for (const [k, v] of Object.entries(sent)) {
    if (typeof v === "string" && saved[k] !== v) bad.push(k);
  }
  return bad;
}

export function assertTextPersisted(table: string, sent: unknown, saved: unknown): void {
  const bad = findTextMismatches((sent ?? {}) as Record<string, unknown>, (saved ?? {}) as Record<string, unknown>);
  if (bad.length) throw new Error(`Falha de integridade ao salvar em ${table}: texto não foi gravado integralmente (${bad.join(", ")}). Nada foi confirmado.`);
}
