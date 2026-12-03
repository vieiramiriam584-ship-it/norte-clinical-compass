/** Qualitative knowledge is deliberately separate from 0–100 observations and PK/PD curves. */
export interface QualitativeEffect {
  id: string;
  name: string;
  domain: string;
  direction: string;
  role: string;
  mechanism: string;
  evidence: string;
  temporal: string;
  doseRelation: string;
  routeContext: string;
  /** Explicit applicability of the cited evidence; absent means not specified in the personal record. */
  routes?: string[];
  limitations: string;
  /** Optional reference entered by a clinician; never populated from a qualitative publication. */
  intensity: number | null;
  source: string;
  sourceIds: string[];
  provenance?: { catalogId: string; version: string; reviewedAt: string; status: "referencia_curada" | "editado" };
}

export function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** Presence is significant: an explicitly empty/deleted list must not inherit defaults again. */
export function hasQualitativeEffects(profile: unknown): boolean {
  return Object.prototype.hasOwnProperty.call(objectValue(profile), "qualitative_effects");
}

export function readQualitativeEffects(profile: unknown): QualitativeEffect[] | undefined {
  if (!hasQualitativeEffects(profile)) return undefined;
  const value = objectValue(profile).qualitative_effects;
  if (!Array.isArray(value)) return [];
  return value.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object" && !Array.isArray(x))
    .filter(x => typeof x.id === "string" && typeof x.name === "string")
    .map(x => ({
      ...x,
      id: String(x.id), name: String(x.name), domain: String(x.domain ?? ""), direction: String(x.direction ?? ""),
      role: String(x.role ?? ""), mechanism: String(x.mechanism ?? ""), evidence: String(x.evidence ?? ""),
      temporal: String(x.temporal ?? ""), doseRelation: String(x.doseRelation ?? ""), routeContext: String(x.routeContext ?? ""),
      ...(Array.isArray(x.routes) ? { routes: x.routes.filter((route): route is string => typeof route === "string") } : {}),
      limitations: String(x.limitations ?? ""), source: String(x.source ?? ""),
      sourceIds: Array.isArray(x.sourceIds) ? x.sourceIds.filter((id): id is string => typeof id === "string") : [],
      intensity: typeof x.intensity === "number" && Number.isFinite(x.intensity) && x.intensity >= 0 && x.intensity <= 100 ? x.intensity : null,
      ...(x.provenance && typeof x.provenance === "object" && !Array.isArray(x.provenance)
        ? { provenance: x.provenance as QualitativeEffect["provenance"] } : {}),
    }));
}
