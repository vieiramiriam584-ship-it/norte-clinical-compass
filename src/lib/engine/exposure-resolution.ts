/** Resolves historical unlinked exposure names for read-only modelling.
 * Never writes source IDs to the database. Ambiguity is left unresolved.
 */
import type { AppData, Substance } from "@/lib/pharma/types";
import { buildReferenceSubstances } from "@/lib/pharma/catalog-seeds";
export const nameKey = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
function labels(s: Substance) {
  return new Set([s.name, s.generic, ...(s.synonyms ?? []), ...(s.brands ?? [])].map(nameKey).filter(Boolean));
}
function uniqueByName(pool: Substance[], value: string): Substance | null {
  const needle = nameKey(value);
  if (!needle) return null;
  const hits = pool.filter(s => labels(s).has(needle));
  return hits.length === 1 ? hits[0]! : null;
}
export interface ReadonlyResolvedData { data: AppData; resolvedIds: string[]; unresolvedIds: string[] }
/** Personal cards take precedence; references only fill gaps. No fuzzy guesses. */
export function resolveExposureData(data: AppData): ReadonlyResolvedData {
  const personal = data.substances;
  const reference = buildReferenceSubstances();
  const appended = new Map<string, Substance>();
  const resolvedIds: string[] = [];
  const unresolvedIds: string[] = [];
  const logs = data.logs.map(log => {
    if (log.substanceId && personal.some(s => s.id === log.substanceId)) return log;
    const name = nameKey(log.substanceName);
    const personalMatches = personal.filter(s => !s.archived && labels(s).has(name));
    // Two personal records sharing the same alias are ambiguous; do not guess.
    if (personalMatches.length > 1) { unresolvedIds.push(log.id); return log; }
    const match = personalMatches[0] ?? uniqueByName(reference, log.substanceName);
    if (!match) { unresolvedIds.push(log.id); return log; }
    if (!personalMatches.length) appended.set(match.id, match);
    resolvedIds.push(log.id);
    return {...log, substanceId:match.id};
  });
  return { data:{...data,substances:[...personal, ...appended.values()],logs},resolvedIds,unresolvedIds };
}
