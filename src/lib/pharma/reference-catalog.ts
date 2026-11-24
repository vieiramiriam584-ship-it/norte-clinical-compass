import type { AppData } from "./types";
import { buildReferenceSubstances, normalizeSubstanceAlias, seedAliases } from "./catalog-seeds";

/** Inclui perfis ausentes sem substituir parâmetros cadastrados e preserva vínculos de administrações. */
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

      // Nunca substitua cadastro ou parâmetros que o usuário já editou.
      // Inclua apenas novas referências/fases/rotas por identidade canônica.
      const currentCurveProfiles = existing.curveProfiles ?? [];
      const sameRoute = (a: string, b: string) => normalizeSubstanceAlias(a) === normalizeSubstanceAlias(b);
      const missingCurves = (seed.curveProfiles ?? []).filter(profile =>
        !currentCurveProfiles.some(current =>
          current.id === profile.id || (seed.id === "seed-cocaine-intranasal" && sameRoute(current.route, profile.route)),
        ),
      );
      const existingInteractionNames = new Set((existing.interactions ?? []).map(item => normalizeSubstanceAlias(item.with)));
      const missingInteractions = seed.interactions.filter(item => !existingInteractionNames.has(normalizeSubstanceAlias(item.with)));
      const sourceLinks = [...new Set([...(existing.sourceLinks ?? []), ...seed.sourceLinks])];
      const evidenceIds = new Set((existing.evidence ?? []).map(item => item.id));
      const missingEvidence = seed.evidence.filter(item => !evidenceIds.has(item.id));
      const currentFormulations = existing.formulations ?? [];
      const missingFormulations = (seed.formulations ?? []).filter(f =>
        !currentFormulations.some(x => x.id === f.id || (x.presentation === f.presentation && sameRoute(x.route ?? "", f.route ?? ""))),
      );
      const missingRoutes = seed.routes.filter(route => !existing.routes.some(old => sameRoute(old, route)));
      const missingForms = seed.forms.filter(form => !existing.forms.some(old => sameRoute(old, form)));

      changed = Boolean(missingCurves.length || missingInteractions.length || missingEvidence.length || missingFormulations.length ||
        missingRoutes.length || missingForms.length || sourceLinks.length !== existing.sourceLinks.length);

      if (changed) {
        merged = {
          ...existing,
          routes:[...existing.routes,...missingRoutes],
          forms:[...existing.forms,...missingForms],
          formulations:[...currentFormulations,...missingFormulations],
          curveProfiles: [...currentCurveProfiles, ...missingCurves],
          interactions: [...(existing.interactions ?? []), ...missingInteractions],
          sourceLinks,
          evidence: [...(existing.evidence ?? []), ...missingEvidence],
          updatedAt: now,
          history: [
            {
              at: now,
              summary: "Referências, perfis e formulações ausentes incorporados sem alterar parâmetros existentes",
              snapshot: JSON.stringify(existing),
            },
            ...(existing.history ?? []),
          ].slice(0, 30),
        };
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
