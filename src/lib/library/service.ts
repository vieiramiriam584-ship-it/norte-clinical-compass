// Biblioteca global de conhecimento farmacológico (somente leitura) + revisão por usuário.
// Fluxo: ficha global → revisão pelo usuário → aprovação → cópia/vínculo no catálogo pessoal →
// disponível no seletor de exposições. O registro científico global nunca é alterado.
import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Row, SubstanceRow, Workspace, LibraryReviewRow, Insert } from "@/lib/db/workspace";
import { currentUser } from "@/lib/db/workspace";
import { emptyBundle, type CanonRule } from "@/lib/migration/parse";
import { executeImport, type ImportReport } from "@/lib/migration/execute";
import { substanceChildren } from "@/lib/migration/mapping";
import { aliasResolver } from "@/lib/engine/canonical";
import { normalize } from "@/lib/domain";
import type { Substance } from "@/lib/pharma/types";
import { supplementCuratedEffects } from "@/lib/pharma/curated-pharmacology";

export type LibrarySubstanceRow = Row<"library_substances">;
export type LibraryInteractionRow = Row<"library_interactions">;
export interface Library { substances: LibrarySubstanceRow[]; interactions: LibraryInteractionRow[] }

export const LIBRARY_SOURCE = "norte_biblioteca";

export const LIBRARY_STATUS = [
  { value: "nao_revisado", label: "Não revisado" },
  { value: "em_revisao", label: "Em revisão" },
  { value: "revisado", label: "Revisado" },
  { value: "aprovado", label: "Aprovado" },
  { value: "conflitante", label: "Com informações conflitantes" },
  { value: "necessita_atualizacao", label: "Necessita atualização" },
] as const;
export type LibraryStatus = (typeof LIBRARY_STATUS)[number]["value"];
export const libraryStatusLabel = (v: string) => LIBRARY_STATUS.find((x) => x.value === v)?.label ?? (v === "rascunho" ? "Rascunho pessoal" : v);

/** Estados de revisão de fichas pessoais que podem ser escolhidas ao registrar exposições. */
export const SELECTABLE_REVIEW = new Set(["aprovado", "rascunho"]);

export async function fetchLibrary(): Promise<Library> {
  const [s, i] = await Promise.all([
    supabase.from("library_substances").select("*").order("name"),
    supabase.from("library_interactions").select("*").order("title"),
  ]);
  if (s.error) throw new Error(`library_substances: ${s.error.message}`);
  if (i.error) throw new Error(`library_interactions: ${i.error.message}`);
  return { substances: s.data ?? [], interactions: i.data ?? [] };
}
export const libraryQuery = queryOptions({ queryKey: ["library"], queryFn: fetchLibrary, staleTime: 10 * 60_000 });
export function useLibrary() { return useQuery(libraryQuery); }

export const payloadOf = (lib: LibrarySubstanceRow): Substance => {
  const payload = lib.payload as unknown as Substance;
  return payload && typeof payload === "object" ? supplementCuratedEffects(payload) : payload;
};

export function reviewFor(ws: Workspace, libraryId: string): LibraryReviewRow | undefined {
  return ws.libraryReviews.find((r) => r.library_id === libraryId);
}
export function statusFor(ws: Workspace, lib: LibrarySubstanceRow): LibraryStatus {
  return (reviewFor(ws, lib.id)?.status as LibraryStatus) ?? "nao_revisado";
}
/** Ficha pessoal ligada à ficha global (por vínculo explícito). */
export function personalCopy(ws: Workspace, lib: LibrarySubstanceRow): SubstanceRow | undefined {
  const rev = reviewFor(ws, lib.id);
  return ws.substances.find((s) => !s.archived && ((rev?.substance_id && s.id === rev.substance_id) || s.library_slug === lib.slug));
}
/** Ficha pessoal já existente que corresponde por nome/sinônimo (evita duplicar a mesma molécula). */
export function matchingPersonal(ws: Workspace, lib: LibrarySubstanceRow): SubstanceRow | undefined {
  const linked = personalCopy(ws, lib);
  if (linked) return linked;
  const resolve = aliasResolver(ws.substances.filter((s) => !s.archived), ws.aliases);
  for (const label of [lib.name, lib.generic, ...lib.synonyms]) {
    const id = label ? resolve(label) : null;
    if (id) return ws.substances.find((s) => s.id === id);
  }
  return undefined;
}

/** Substâncias disponíveis no registro de exposições: catálogo pessoal aprovado + rascunhos próprios. */
export function selectableSubstances(ws: Workspace): SubstanceRow[] {
  return ws.substances.filter((s) => !s.archived && SELECTABLE_REVIEW.has(s.review_status));
}

async function upsertReview(libraryId: string, patch: Partial<Insert<"library_reviews">>) {
  const user = await currentUser();
  const { error } = await supabase.from("library_reviews").upsert({ user_id: user.id, library_id: libraryId, ...patch }, { onConflict: "user_id,library_id" });
  if (error) throw new Error(`library_reviews: ${error.message}`);
}

/** Muda o estado de revisão; sincroniza a ficha pessoal vinculada (se houver). */
export async function setReviewStatus(ws: Workspace, lib: LibrarySubstanceRow, status: LibraryStatus, notes?: string) {
  const copy = personalCopy(ws, lib);
  await upsertReview(lib.id, {
    status, ...(notes !== undefined ? { notes } : {}), library_version: lib.version, substance_id: copy?.id ?? null,
    reviewed_at: status === "aprovado" || status === "revisado" ? new Date().toISOString() : null,
    change_reason: `Revisão: ${libraryStatusLabel(status)}`,
  });
  if (copy && copy.review_status !== status) {
    const { error } = await supabase.from("substances").update({ review_status: status, change_reason: `Revisão da biblioteca: ${libraryStatusLabel(status)}` }).eq("id", copy.id);
    if (error) throw new Error(`substances: ${error.message}`);
  }
}

/**
 * Cria a cópia editável no catálogo pessoal (importador idempotente; legacy_id = slug) ou vincula a uma
 * ficha pessoal equivalente já existente, apenas completando o que estiver vazio. Nada é sobrescrito.
 */
export async function ensurePersonalCopy(ws: Workspace, lib: LibrarySubstanceRow, status: LibraryStatus = "em_revisao"): Promise<{ substanceId: string; mode: "existente" | "vinculada" | "criada"; report?: ImportReport }> {
  const linked = personalCopy(ws, lib);
  if (linked) {
    await linkAndComplete(ws, linked, lib);
    return { substanceId: linked.id, mode: "existente" };
  }
  const match = matchingPersonal(ws, lib);
  if (match) {
    await linkAndComplete(ws, match, lib);
    await upsertReview(lib.id, { status, substance_id: match.id, library_version: lib.version, change_reason: "Vinculada a ficha pessoal equivalente" });
    return { substanceId: match.id, mode: "vinculada" };
  }
  const bundle = emptyBundle(LIBRARY_SOURCE, [`biblioteca:${lib.slug}`]);
  bundle.substances = [{ meta: { legacyId: lib.slug, raw: {} }, value: payloadOf(lib) }];
  const report = await executeImport(bundle, { ownerKeys: new Set(["sem_proprietario"]), includeDemo: true });
  const { data, error } = await supabase.from("substances").select("id").eq("source_system", LIBRARY_SOURCE).eq("legacy_id", lib.slug).maybeSingle();
  if (error || !data) throw new Error(report.entities.flatMap((e) => e.errors).join("; ") || "Cópia não criada.");
  const up = await supabase.from("substances").update({ library_slug: lib.slug, review_status: status, change_reason: "Cópia editável da biblioteca global" }).eq("id", data.id);
  if (up.error) throw new Error(up.error.message);
  await upsertReview(lib.id, { status, substance_id: data.id, library_version: lib.version, change_reason: "Cópia editável criada" });
  return { substanceId: data.id, mode: "criada", report };
}

/** Vincula ficha pessoal existente e completa somente o que falta (curvas, fontes, aliases, parâmetros PK). */
async function linkAndComplete(ws: Workspace, sub: SubstanceRow, lib: LibrarySubstanceRow) {
  const p = payloadOf(lib);
  const patch: Record<string, unknown> = { library_slug: lib.slug, change_reason: `Vinculada à ficha global ${lib.name} (campos vazios completados)` };
  const fill: Array<[keyof SubstanceRow, unknown]> = [["generic", p.generic], ["drug_class", p.drugClass], ["mechanism", p.mechanism], ["indications", p.indications], ["presentation", p.presentation], ["contraindications", p.contraindications], ["warnings", p.warnings], ["emergency_signs", p.emergencySigns], ["profile_notes", p.profileNotes]];
  for (const [k, v] of fill) if (!String(sub[k] ?? "").trim() && v) patch[k as string] = v;
  const arrFill: Array<[keyof SubstanceRow, string[]]> = [["synonyms", p.synonyms], ["brands", p.brands], ["subclasses", p.subclasses], ["targets", p.targets], ["routes", p.routes], ["forms", p.forms], ["release", p.release], ["source_links", p.sourceLinks]];
  for (const [k, v] of arrFill) {
    const cur = (sub[k] as string[] | null) ?? [];
    const add = (v ?? []).filter((x) => !cur.some((c) => normalize(c) === normalize(x)));
    if (add.length) patch[k as string] = [...cur, ...add];
  }
  const { error } = await supabase.from("substances").update(patch as never).eq("id", sub.id);
  if (error) throw new Error(`substances: ${error.message}`);
  const ch = substanceChildren(p, sub.id, LIBRARY_SOURCE, null as never);
  ch.sources.forEach((x) => { x.import_batch_id = null; });
  const curveKey = (c: {route?:string|null; formulation?:string|null; release?:string|null}) => [c.route,c.formulation,c.release].map(v=>normalize(v??"")).join("|");
  const ownCurves = ws.curves.filter(c=>c.substance_id===sub.id);
  const existingCurveKeys = new Set(ownCurves.map(curveKey));
  const existingCurveIds = new Set(ownCurves.map(c=>c.legacy_id).filter(Boolean));
  const ownForms = ws.formulations.filter(f=>f.substance_id===sub.id);
  const missingForms = ch.formulations.filter(f=>!ownForms.some(x=>normalize(x.label)===normalize(f.label??"") && (!x.route||!f.route||normalize(x.route)===normalize(f.route))));
  const hasPk = ws.pkParams.some((c) => c.substance_id === sub.id);
  const hasRefEffects = ws.effects.some((e) => e.substance_id === sub.id && e.information_type === "referencia");
  const urls = new Set(ws.sources.filter((s) => s.substance_id === sub.id).map((s) => normalize(s.url || s.title)));
  const aliases = new Set(ws.aliases.filter((a) => a.substance_id === sub.id).map((a) => a.normalized));
  const ins = async (t: "substance_formulations" | "pk_curve_profiles" | "pharmacokinetic_parameters" | "substance_effects" | "evidence_sources" | "substance_aliases" | "pharmacodynamic_targets", rows: unknown[]) => {
    if (!rows.length) return;
    const { error: e } = await supabase.from(t).insert(rows as never);
    if (e) throw new Error(`${t}: ${e.message}`);
  };
  await ins("substance_formulations", missingForms);
  await ins("pk_curve_profiles", ch.curves.filter(c=>!existingCurveKeys.has(curveKey(c)) && !existingCurveIds.has(c.legacy_id??null)));
  if (!hasPk) await ins("pharmacokinetic_parameters", ch.params);
  if (!hasRefEffects) await ins("substance_effects", ch.effects);
  if (!ws.pdTargets.some((t) => t.substance_id === sub.id)) await ins("pharmacodynamic_targets", ch.targets);
  await ins("evidence_sources", ch.sources.filter((s) => !urls.has(normalize(s.url || s.title || ""))));
  await ins("substance_aliases", ch.aliases.filter((a) => !aliases.has(a.normalized)));
}

/** Aprovação: garante a ficha pessoal, marca como aprovada e importa interações da biblioteca aplicáveis. */
export async function approve(ws: Workspace, library: Library, lib: LibrarySubstanceRow, notes?: string) {
  const copy = await ensurePersonalCopy(ws, lib, "aprovado");
  const { error } = await supabase.from("substances").update({ review_status: "aprovado", change_reason: "Aprovada após revisão da ficha da biblioteca" }).eq("id", copy.substanceId);
  if (error) throw new Error(error.message);
  await upsertReview(lib.id, { status: "aprovado", substance_id: copy.substanceId, library_version: lib.version, reviewed_at: new Date().toISOString(), ...(notes !== undefined ? { notes } : {}), change_reason: "Aprovada" });
  const rules = await importApplicableInteractions(library, lib.slug);
  return { ...copy, rules };
}

/** Regras da biblioteca cujos participantes-substância já estão aprovados no catálogo pessoal. */
export async function importApplicableInteractions(library: Library, focusSlug?: string): Promise<ImportReport | null> {
  const { data: subs, error } = await supabase.from("substances").select("id, library_slug, legacy_id, source_system, review_status, drug_class, subclasses").eq("archived", false);
  if (error) throw new Error(error.message);
  const approvedSlugs = new Map((subs ?? []).filter((s) => s.library_slug && s.review_status === "aprovado").map((s) => [s.library_slug!, s]));
  const focus = focusSlug ? library.substances.find((s) => s.slug === focusSlug) : undefined;
  const focusClasses = focus ? [focus.drug_class, ...(payloadOf(focus).subclasses ?? [])].map(normalize) : [];
  const rules = library.interactions.filter((r) => {
    const payload = r.payload as unknown as CanonRule;
    const subParts = payload.participants.filter((p) => p.kind === "substance");
    if (!subParts.every((p) => approvedSlugs.has(p.legacySubstanceId ?? ""))) return false;
    if (!focusSlug) return true;
    return payload.participants.some((p) => (p.kind === "substance" ? p.legacySubstanceId === focusSlug : focusClasses.includes(normalize(p.value))));
  });
  if (!rules.length) return null;
  const bundle = emptyBundle(LIBRARY_SOURCE, ["biblioteca:interações"]);
  bundle.rules = rules.map((r) => {
    const payload = r.payload as unknown as CanonRule;
    return {
      meta: { legacyId: `rule:${r.canonical_key}`, raw: {} },
      value: {
        ...payload,
        participants: payload.participants.map((p) => {
          if (p.kind !== "substance") return p;
          const s = approvedSlugs.get(p.legacySubstanceId ?? "");
          // O importador resolve pelo legacy_id da mesma origem; fichas vinculadas (outra origem) resolvem pelo nome.
          return s && s.source_system === LIBRARY_SOURCE ? p : { ...p, legacySubstanceId: undefined, value: s ? s.id : p.value };
        }),
      },
    };
  });
  return executeImport(bundle, { ownerKeys: new Set(["sem_proprietario"]), includeDemo: true });
}

/** Cria uma ficha pessoal em rascunho (substância ainda inexistente) para registrar exposição e revisar depois. */
export async function createDraftSubstance(name: string): Promise<SubstanceRow> {
  const n = name.trim();
  if (!n) throw new Error("Informe o nome da substância.");
  const { data, error } = await supabase.from("substances").insert({
    name: n, review_status: "rascunho", quality_status: "nao_verificada", source_status: "nao_verificado", source_system: "norte",
    notes: "Rascunho criado no registro de exposição; encaminhado à biblioteca para revisão. Nenhum dado farmacológico foi presumido.",
    change_reason: "Rascunho criado no registro de exposição",
  }).select("*").single();
  if (error || !data) throw new Error(error?.message ?? "Rascunho não criado.");
  return data;
}

/** Vincula exposições de uma ficha (ex.: rascunho) a outra ficha aprovada, sem apagar o rascunho. */
export async function relinkDoses(fromSubstanceId: string, toSubstance: SubstanceRow) {
  const { error } = await supabase.from("dose_entries").update({ substance_id: toSubstance.id, change_reason: `Vinculada à ficha aprovada ${toSubstance.name}` }).eq("substance_id", fromSubstanceId);
  if (error) throw new Error(error.message);
  const arch = await supabase.from("substances").update({ archived: true, change_reason: `Rascunho substituído por ${toSubstance.name}` }).eq("id", fromSubstanceId);
  if (arch.error) throw new Error(arch.error.message);
}
