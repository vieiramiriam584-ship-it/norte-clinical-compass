import type { AppData } from "./types";
import { buildReferenceSubstances, normalizeSubstanceAlias, seedAliases } from "./catalog-seeds";

/** Inclui fichas de referência, substitui o rascunho anterior de cocaína e preserva os IDs já usados pelos registros. */
export function mergeReferenceCatalog(data: AppData): AppData {
  const substances = [...data.substances];
  const aliasToId = new Map<string, string>();

  for (const substance of substances) {
    for (const alias of seedAliases(substance)) {
      if (!aliasToId.has(alias)) aliasToId.set(alias, substance.id);
    }
  }

  for (const seed of buildReferenceSubstances()) {
    const aliases = new Set(seedAliases(seed));
    const existing = substances.find((substance) =>
      seedAliases(substance).some((alias) => aliases.has(alias)),
    );

    if (existing) {
      const index = substances.findIndex((substance) => substance.id === existing.id);
      const now = new Date().toISOString();
      let merged = existing;
      let changed = false;

      // A cocaína previamente criada é substituída pela ficha de referência,
      // conservando o identificador para não quebrar o diário.
      if (
        seed.id === "seed-cocaine-intranasal" &&
        !seed.sourceLinks.every((link) => existing.sourceLinks.includes(link))
      ) {
        const { history: previousHistory = [], ...previousSnapshot } = existing;
        merged = {
          ...seed,
          id: existing.id,
          archived: existing.archived,
          createdAt: existing.createdAt || seed.createdAt,
          updatedAt: now,
          history: [
            {
              at: now,
              summary: "Perfil substituído pela ficha de referência completa de cocaína intranasal",
              snapshot: JSON.stringify(previousSnapshot),
            },
            ...previousHistory,
          ].slice(0, 30),
        };
        changed = true;
      } else {
        // Para fichas próprias de clonazepam/clonidina, completar somente
        // modelos de curva, fontes e regras de referência que ainda faltam.
        const currentCurveProfiles = existing.curveProfiles ?? [];
        const missingCurves = (seed.curveProfiles ?? []).filter(
          (profile) => !currentCurveProfiles.some((current) => current.id === profile.id),
        );
        const existingInteractionNames = new Set((existing.interactions ?? []).map((item) => normalizeSubstanceAlias(item.with)));
        const missingInteractions = seed.interactions.filter(
          (item) => !existingInteractionNames.has(normalizeSubstanceAlias(item.with)),
        );
        const sourceLinks = [...new Set([...(existing.sourceLinks ?? []), ...seed.sourceLinks])];
        const evidenceIds = new Set((existing.evidence ?? []).map((item) => item.id));
        const missingEvidence = seed.evidence.filter((item) => !evidenceIds.has(item.id));

        changed =
          missingCurves.length > 0 ||
          missingInteractions.length > 0 ||
          sourceLinks.length !== existing.sourceLinks.length ||
          missingEvidence.length > 0;

        if (changed) {
          merged = {
            ...existing,
            curveProfiles: [...currentCurveProfiles, ...missingCurves],
            interactions: [...(existing.interactions ?? []), ...missingInteractions],
            sourceLinks,
            evidence: [...(existing.evidence ?? []), ...missingEvidence],
            updatedAt: now,
            history: [
              {
                at: now,
                summary: "Perfis de curva PK/PD, interações e fontes de referência incorporados sem sobrescrever campos existentes",
                snapshot: JSON.stringify(existing),
              },
              ...(existing.history ?? []),
            ].slice(0, 30),
          };
        }
      }

      if (changed) substances[index] = merged;

      for (const alias of aliases) aliasToId.set(alias, existing.id);
      continue;
    }

    substances.push(seed);
    for (const alias of aliases) aliasToId.set(alias, seed.id);
  }

  const logs = data.logs.map((log) => {
    if (log.substanceId) return log;
    const matchId = aliasToId.get(normalizeSubstanceAlias(log.substanceName));
    return matchId ? { ...log, substanceId: matchId } : log;
  });

  return { ...data, substances, logs };
}
