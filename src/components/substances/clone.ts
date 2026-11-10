// Duplicação, exportação e importação de fichas com todos os filhos (IDs remapeados).
import { insertRow, insertRows, type TableName, type Workspace } from "@/lib/db/workspace";
import { normalize } from "@/lib/domain";

const STRIP = ["id", "user_id", "created_at", "updated_at", "legacy_id", "legacy_owner_id", "import_batch_id", "legacy_updated_at"];
const clean = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([k]) => !STRIP.includes(k)));

export interface SubstanceBundle {
  substance: Record<string, unknown>;
  sources: Record<string, unknown>[]; aliases: Record<string, unknown>[]; formulations: Record<string, unknown>[];
  pkParams: Record<string, unknown>[]; pdTargets: Record<string, unknown>[]; effects: Record<string, unknown>[];
  curves: Record<string, unknown>[]; pdProfiles: Record<string, unknown>[];
}

export function bundleOf(ws: Workspace, id: string): SubstanceBundle {
  const s = ws.substances.find((x) => x.id === id);
  if (!s) throw new Error("Ficha não encontrada.");
  const by = <T extends { substance_id: string | null }>(rows: T[]) => rows.filter((r) => r.substance_id === id) as unknown as Record<string, unknown>[];
  return {
    substance: s as unknown as Record<string, unknown>, sources: by(ws.sources), aliases: by(ws.aliases), formulations: by(ws.formulations),
    pkParams: by(ws.pkParams), pdTargets: by(ws.pdTargets),
    effects: by(ws.effects).filter((e) => !e["dose_entry_id"] && e["information_type"] === "referencia"),
    curves: by(ws.curves), pdProfiles: by(ws.pdProfiles),
  };
}

export function exportSubstances(ws: Workspace, ids: string[]) {
  return { format: "norte_substances_v1", exported_at: new Date().toISOString(), substances: ids.map((id) => bundleOf(ws, id)) };
}

/** Cria uma nova ficha a partir de um pacote, remapeando fonte/formulação/curva. */
export async function createFromBundle(b: SubstanceBundle, nameOverride?: string): Promise<string> {
  const sub = await insertRow("substances", { ...clean(b.substance), name: nameOverride ?? String(b.substance["name"]), source_system: "norte", legacy_payload: null } as never);
  const map = new Map<string, string>();
  const ins = async (table: TableName, rows: Record<string, unknown>[], remap: (r: Record<string, unknown>) => Record<string, unknown> = (r) => r) => {
    for (const r of rows) {
      const created = await insertRow(table, { ...clean(remap(r)), substance_id: sub.id, source_system: "norte" } as never);
      map.set(String(r["id"]), (created as { id: string }).id);
    }
  };
  const fk = (k: string) => (r: Record<string, unknown>) => ({ ...r, [k]: r[k] ? map.get(String(r[k])) ?? null : null });
  await ins("evidence_sources", b.sources);
  await insertRows("substance_aliases", b.aliases.map((a) => ({ ...clean(a), substance_id: sub.id }) as never));
  await ins("substance_formulations", b.formulations, fk("evidence_source_id"));
  await ins("pharmacokinetic_parameters", b.pkParams, (r) => fk("formulation_id")(fk("evidence_source_id")(r)));
  await ins("pharmacodynamic_targets", b.pdTargets, fk("evidence_source_id"));
  await ins("substance_effects", b.effects.map((e) => ({ ...e, dose_entry_id: null })), fk("evidence_source_id"));
  await ins("pk_curve_profiles", b.curves, fk("formulation_id"));
  await ins("pd_effect_profiles", b.pdProfiles, (r) => fk("curve_profile_id")(fk("evidence_source_id")(r)));
  return sub.id;
}

export async function duplicateSubstance(ws: Workspace, id: string) {
  const b = bundleOf(ws, id);
  return createFromBundle(b, `${String(b.substance["name"])} (cópia)`);
}

export async function importSubstancesJson(ws: Workspace, data: unknown) {
  const list = (data as { format?: string; substances?: SubstanceBundle[] })?.substances;
  if ((data as { format?: string })?.format !== "norte_substances_v1" || !Array.isArray(list)) throw new Error("Arquivo não é uma exportação de fichas do Norte.");
  const existing = new Set(ws.substances.map((s) => normalize(s.name)));
  let inserted = 0; let skipped = 0;
  for (const b of list) {
    if (existing.has(normalize(String(b.substance["name"])))) { skipped++; continue; }
    await createFromBundle(b);
    inserted++;
  }
  return { inserted, skipped };
}
