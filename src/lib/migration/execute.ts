// Execução idempotente da importação (cliente autenticado; RLS garante o isolamento).
import { TABLES_WITHOUT_LEGACY_ID } from "./tables";
// Regras: preserva IDs de origem (legacy_id), proprietário (legacy_owner_id), nunca sobrescreve
// registro mais recente nem registro editado localmente, não duplica em reimportações.
import { supabase } from "@/integrations/supabase/client";
import { normalize } from "@/lib/domain";
import { currentUser, fetchAll, type Insert, type TableName } from "@/lib/db/workspace";
import type { Substance } from "@/lib/pharma/types";
import { ownerKey, type CanonBundle, type CanonItem, type CanonMeta } from "./parse";
import {
  common, doseInsert, journalInsert, mergeProfileFillEmpty, profilePatch, ruleInsert, sourceInsert, substanceChildren,
  substanceInsert, toleranceInsert, vitalInsert,
} from "./mapping";

export interface EntityReport {
  entity: string; total: number; inserted: number; updated: number; duplicates: number; skippedOwner: number; skippedDemo: number;
  unlinked: number; errors: string[];
}
export interface ImportReport {
  batchId: string; sourceSystem: string; entities: EntityReport[]; integrity: Array<{ table: string; count: number }>; warnings: string[];
}
export interface ImportOptions { ownerKeys: Set<string>; includeDemo?: boolean }

const rep = (entity: string, total: number): EntityReport => ({ entity, total, inserted: 0, updated: 0, duplicates: 0, skippedOwner: 0, skippedDemo: 0, unlinked: 0, errors: [] });

interface Existing { id: string; legacy_id: string; updated_at: string; legacy_updated_at: string | null; imported_at: string | null }

async function existingFor(table: TableName, sourceSystem: string): Promise<Map<string, Existing>> {
  const withPayload = ["substances", "dose_entries", "vital_signs", "interaction_rules", "journal_entries", "tolerance_records", "clinical_profiles"].includes(table);
  const cols = withPayload ? "id, legacy_id, updated_at, legacy_updated_at, imported_at:legacy_payload->>_imported_at" : "id, legacy_id, updated_at";
  const out = new Map<string, Existing>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select(cols).eq("source_system" as never, sourceSystem as never).not("legacy_id" as never, "is", null).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    for (const r of (data ?? []) as unknown as Existing[]) out.set(r.legacy_id, { ...r, legacy_updated_at: r.legacy_updated_at ?? null, imported_at: r.imported_at ?? null });
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Atualiza apenas se a origem for mais recente e o registro não tiver sido editado aqui. */
export function shouldUpdate(existing: Existing, incoming: CanonMeta): boolean {
  if (!incoming.updatedAt || !existing.legacy_updated_at) return false;
  if (Date.parse(incoming.updatedAt) <= Date.parse(existing.legacy_updated_at)) return false;
  if (!existing.imported_at) return false;
  return Date.parse(existing.updated_at) <= Date.parse(existing.imported_at) + 5000;
}

function aliasIndex(subs: Array<{ id: string; name: string; generic: string; synonyms: string[]; brands: string[] }>, aliases: Array<{ substance_id: string; normalized: string }>) {
  const idx = new Map<string, Set<string>>();
  const add = (k: string, id: string) => { if (!k) return; const s = idx.get(k) ?? new Set(); s.add(id); idx.set(k, s); };
  for (const s of subs) for (const v of [s.name, s.generic, ...s.synonyms, ...s.brands]) {
    add(normalize(v), s.id);
    add(normalize(v.replace(/\s*\([^)]*\)/g, "")), s.id);
  }
  for (const a of aliases) add(a.normalized, a.substance_id);
  return (label: string): string | null => {
    const hit = idx.get(normalize(label)) ?? idx.get(normalize(label.replace(/\s*\([^)]*\)/g, "")));
    return hit && hit.size === 1 ? [...hit][0]! : null;
  };
}

async function insertMany<T extends TableName>(table: T, rows: Insert<T>[]): Promise<Array<{ id: string; legacy_id?: string | null }>> {
  const out: Array<{ id: string; legacy_id?: string | null }> = [];
  const cols = TABLES_WITHOUT_LEGACY_ID.has(table) ? "id" : "id, legacy_id";
  for (let i = 0; i < rows.length; i += 200) {
    const { data, error } = await supabase.from(table).insert(rows.slice(i, i + 200) as never).select(cols as never);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as Array<{ id: string; legacy_id?: string | null }>));
  }
  return out;
}

export async function executeImport(bundle: CanonBundle, opts: ImportOptions, onProgress?: (msg: string) => void): Promise<ImportReport> {
  if (bundle.backupTables) return restoreBackup(bundle, onProgress);
  await currentUser();
  const ss = bundle.sourceSystem;
  const { data: batch, error: batchErr } = await supabase.from("import_batches").insert({
    source_system: ss, file_names: bundle.fileNames, owner_filter: [...opts.ownerKeys].join(", "), status: "em_andamento",
  }).select("*").single();
  if (batchErr || !batch) throw new Error(`Não foi possível iniciar o lote: ${batchErr?.message}`);
  const batchId = batch.id;
  const reports: EntityReport[] = [];
  const allowed = <T,>(item: CanonItem<T>, r: EntityReport, isDemo = false) => {
    if (!opts.ownerKeys.has(ownerKey(item.meta))) { r.skippedOwner++; return false; }
    if (isDemo && !opts.includeDemo) { r.skippedDemo++; return false; }
    return true;
  };
  const c = (m: CanonMeta) => common(m, ss, batchId);

  // 1) Diário (sessões) — necessário antes das doses.
  onProgress?.("Diário…");
  const rJ = rep("JournalEntry", bundle.journal.length); reports.push(rJ);
  const exJ = await existingFor("journal_entries", ss);
  const journalMap = new Map<string, string>([...exJ].map(([k, v]) => [k, v.id]));
  const newJ = bundle.journal.filter((j) => allowed(j, rJ)).filter((j) => {
    const ex = exJ.get(j.meta.legacyId);
    if (ex) { rJ.duplicates++; return false; }
    return true;
  });
  try {
    const ins = await insertMany("journal_entries", newJ.map((j) => journalInsert(j.value, c(j.meta), j.meta.raw)));
    ins.forEach((r) => r.legacy_id && journalMap.set(r.legacy_id, r.id)); rJ.inserted += ins.length;
  } catch (e) { rJ.errors.push(String((e as Error).message)); }

  // 2) Substâncias + filhos.
  onProgress?.("Substâncias…");
  const rS = rep("Substance", bundle.substances.length); reports.push(rS);
  const exS = await existingFor("substances", ss);
  const subMap = new Map<string, string>([...exS].map(([k, v]) => [k, v.id]));
  const createdSubs: Array<{ item: CanonItem<Substance>; id: string }> = [];
  for (const item of bundle.substances) {
    if (!allowed(item, rS, item.value.demo)) continue;
    const ex = exS.get(item.meta.legacyId);
    try {
      if (ex) {
        if (shouldUpdate(ex, item.meta)) {
          const { legacy_id: _l, import_batch_id: _b, ...patch } = substanceInsert(item.value, c(item.meta), item.meta.raw);
          const { error } = await supabase.from("substances").update({ ...patch, change_reason: "Reimportação: origem mais recente" }).eq("id", ex.id);
          if (error) throw error; rS.updated++;
        } else rS.duplicates++;
        continue;
      }
      const { data, error } = await supabase.from("substances").insert(substanceInsert(item.value, c(item.meta), item.meta.raw)).select("id").single();
      if (error || !data) throw error ?? new Error("sem retorno");
      const ch = substanceChildren(item.value, data.id, ss, batchId);
      try {
        await insertMany("substance_formulations", ch.formulations);
        await insertMany("evidence_sources", ch.sources);
        await insertMany("pk_curve_profiles", ch.curves);
        await insertMany("substance_effects", ch.effects);
        await insertMany("pharmacodynamic_targets", ch.targets);
        await insertMany("pharmacokinetic_parameters", ch.params);
        await insertMany("substance_aliases", ch.aliases);
      } catch (childErr) {
        // Desfaz a ficha parcial para que uma nova importação tente novamente por completo.
        await supabase.from("substances").delete().eq("id", data.id);
        throw childErr;
      }
      subMap.set(item.meta.legacyId, data.id);
      createdSubs.push({ item, id: data.id });
      rS.inserted++;
    } catch (e) { rS.errors.push(`${item.value.name}: ${(e as Error).message}`); }
  }

  const [allSubs, allAliases] = await Promise.all([fetchAll("substances"), fetchAll("substance_aliases")]);
  const resolveAlias = aliasIndex(allSubs, allAliases);

  // 3) Regras embutidas nas fichas + regras estruturadas.
  onProgress?.("Interações…");
  const embedded = createdSubs.flatMap(({ item, id }) => item.value.interactions.map((it) => ({ it, ownerId: id, ownerLegacy: item.meta.legacyId, meta: item.meta })));
  const rR = rep("InteractionRule", bundle.rules.length + embedded.length); reports.push(rR);
  const exR = await existingFor("interaction_rules", ss);
  for (const { it, ownerId, ownerLegacy, meta } of embedded) {
    const legacyId = `${ownerLegacy}:${it.id}`;
    if (exR.has(legacyId)) { rR.duplicates++; continue; }
    try {
      const { data, error } = await supabase.from("interaction_rules").insert(
        ruleInsert({ ...it, participants: [] }, { ...c(meta), legacy_id: legacyId }, it as unknown as Record<string, unknown>, ownerId),
      ).select("id").single();
      if (error || !data) throw error;
      const other = resolveAlias(it.with);
      const parts: Insert<"interaction_participants">[] = [{ rule_id: data.id, kind: "substance", substance_id: ownerId, value: "", position: 0 }];
      if (other && other !== ownerId) parts.push({ rule_id: data.id, kind: "substance", substance_id: other, value: it.with, position: 1 });
      else rR.unlinked++;
      try { await insertMany("interaction_participants", parts); }
      catch (pe) { await supabase.from("interaction_rules").delete().eq("id", data.id); throw pe; }
      rR.inserted++;
    } catch (e) { rR.errors.push(`${it.with}: ${(e as Error).message}`); }
  }
  for (const item of bundle.rules) {
    if (!allowed(item, rR)) continue;
    if (exR.has(item.meta.legacyId)) { rR.duplicates++; continue; }
    try {
      const ownerSub = item.value.ownerSubstanceLegacyId ? subMap.get(item.value.ownerSubstanceLegacyId) ?? null : null;
      const { data, error } = await supabase.from("interaction_rules").insert(ruleInsert(item.value, c(item.meta), item.meta.raw, ownerSub)).select("id").single();
      if (error || !data) throw error;
      const parts = item.value.participants.map((p, i): Insert<"interaction_participants"> => {
        if (p.kind === "class") return { rule_id: data.id, kind: "class", value: p.value, position: i };
        const sid = (p.legacySubstanceId && subMap.get(p.legacySubstanceId)) || resolveAlias(p.value);
        if (!sid) rR.unlinked++;
        return { rule_id: data.id, kind: "substance", substance_id: sid ?? null, value: p.value, position: i };
      });
      try { await insertMany("interaction_participants", parts); }
      catch (pe) { await supabase.from("interaction_rules").delete().eq("id", data.id); throw pe; }
      rR.inserted++;
    } catch (e) { rR.errors.push(`${item.value.with || item.meta.legacyId}: ${(e as Error).message}`); }
  }

  // 4) Fontes independentes.
  const rE = rep("EvidenceSource", bundle.sources.length); reports.push(rE);
  const exE = await existingFor("evidence_sources", ss);
  const newE = bundle.sources.filter((s) => allowed(s, rE)).filter((s) => (exE.has(s.meta.legacyId) ? (rE.duplicates++, false) : true));
  try { rE.inserted += (await insertMany("evidence_sources", newE.map((s) => sourceInsert(s.value, c(s.meta), s.value.substanceLegacyId ? subMap.get(s.value.substanceLegacyId) ?? null : null)))).length; }
  catch (e) { rE.errors.push((e as Error).message); }

  // 5) Doses.
  onProgress?.("Doses…");
  const rD = rep("DoseEntry", bundle.doses.length); reports.push(rD);
  const exD = await existingFor("dose_entries", ss);
  const newD: Insert<"dose_entries">[] = [];
  for (const item of bundle.doses) {
    if (!allowed(item, rD, item.value.demo)) continue;
    if (!item.value.at) { rD.errors.push(`${item.meta.legacyId}: data/hora ausente ou inválida`); continue; }
    const ex = exD.get(item.meta.legacyId);
    if (ex) { rD.duplicates++; continue; }
    const sid = (item.value.substanceLegacyId && subMap.get(item.value.substanceLegacyId)) || resolveAlias(item.value.substanceName);
    if (!sid) rD.unlinked++;
    const sess = item.value.sessionLegacyId ? journalMap.get(item.value.sessionLegacyId) ?? null : null;
    newD.push(doseInsert(item.value, c(item.meta), item.meta.raw, sid ?? null, sess));
  }
  try { rD.inserted += (await insertMany("dose_entries", newD)).length; } catch (e) { rD.errors.push((e as Error).message); }

  // 6) Sinais vitais.
  const rV = rep("VitalSign", bundle.vitals.length); reports.push(rV);
  const exV = await existingFor("vital_signs", ss);
  const newV = bundle.vitals.filter((v) => allowed(v, rV)).filter((v) => {
    if (exV.has(v.meta.legacyId)) { rV.duplicates++; return false; }
    if (!v.value.at) { rV.errors.push(`${v.meta.legacyId}: data/hora ausente`); return false; }
    if (v.value.sys !== null && v.value.dia !== null && v.value.dia >= v.value.sys) { rV.errors.push(`${v.meta.legacyId}: diastólica ≥ sistólica (${v.value.sys}/${v.value.dia}); mantido fora para revisão`); return false; }
    return true;
  });
  try { rV.inserted += (await insertMany("vital_signs", newV.map((v) => vitalInsert(v.value, c(v.meta), v.meta.raw)))).length; }
  catch (e) { rV.errors.push((e as Error).message); }

  // 7) Tolerância.
  const rT = rep("ToleranceRecord", bundle.tolerance.length); reports.push(rT);
  const exT = await existingFor("tolerance_records", ss);
  const newT = bundle.tolerance.filter((t) => allowed(t, rT)).filter((t) => (exT.has(t.meta.legacyId) ? (rT.duplicates++, false) : true));
  try {
    rT.inserted += (await insertMany("tolerance_records", newT.map((t) => toleranceInsert(t.value, c(t.meta), t.meta.raw,
      t.value.participant.kind === "substance" ? subMap.get(t.value.participant.value) ?? resolveAlias(t.value.participant.value) : null)))).length;
  } catch (e) { rT.errors.push((e as Error).message); }

  // 8) Perfil clínico (um por usuário; só preenche campos vazios).
  const rP = rep("ClinicalProfile", bundle.profiles.length); reports.push(rP);
  for (const item of bundle.profiles) {
    if (!allowed(item, rP)) continue;
    try {
      const { data: existing } = await supabase.from("clinical_profiles").select("*").maybeSingle();
      const patch = profilePatch(item.value);
      if (!existing) {
        const { error } = await supabase.from("clinical_profiles").insert({ ...patch, ...c(item.meta), legacy_payload: item.meta.raw as never });
        if (error) throw error; rP.inserted++;
      } else {
        const fill = mergeProfileFillEmpty(existing as unknown as Record<string, unknown>, patch as Record<string, unknown>);
        if (Object.keys(fill).length) {
          const { error } = await supabase.from("clinical_profiles").update({ ...fill, change_reason: "Importação: campos vazios preenchidos" }).eq("id", existing.id);
          if (error) throw error; rP.updated++;
        } else rP.duplicates++;
      }
    } catch (e) { rP.errors.push((e as Error).message); }
  }

  // Conferência de integridade: o que de fato está no banco com este lote.
  const integrityTables: TableName[] = ["substances", "dose_entries", "vital_signs", "interaction_rules", "journal_entries", "tolerance_records", "evidence_sources", "substance_effects", "pk_curve_profiles", "clinical_profiles"];
  const integrity = await Promise.all(integrityTables.map(async (t) => {
    const { count } = await supabase.from(t).select("id", { count: "exact", head: true }).eq("import_batch_id" as never, batchId as never);
    return { table: t, count: count ?? 0 };
  }));
  const report: ImportReport = { batchId, sourceSystem: ss, entities: reports, integrity, warnings: bundle.warnings };
  await supabase.from("import_batches").update({
    status: reports.some((r) => r.errors.length) ? "concluido_com_erros" : "concluido",
    counts: Object.fromEntries(reports.map((r) => [r.entity, r.inserted])) as never,
    report: report as never,
  }).eq("id", batchId);
  return report;
}

// ---------- Backup completo / restauração segura ----------
export const BACKUP_TABLES: TableName[] = [
  "substances", "substance_aliases", "substance_formulations", "evidence_sources", "pharmacokinetic_parameters", "pharmacodynamic_targets",
  "pk_curve_profiles", "pd_effect_profiles", "journal_entries", "dose_entries", "substance_effects", "orthostatic_measurements", "vital_signs",
  "symptom_records", "tolerance_records", "clinical_profiles", "interaction_rules", "interaction_participants", "interaction_assessments",
];

export async function buildBackup() {
  const user = await currentUser();
  const tables: Record<string, unknown[]> = {};
  for (const t of BACKUP_TABLES) tables[t] = await fetchAll(t);
  return { format: "norte_backup_v2", exported_at: new Date().toISOString(), account_email: user.email, tables };
}

/** Restaura sem sobrescrever: IDs já existentes são ignorados; o proprietário passa a ser a conta atual. */
async function restoreBackup(bundle: CanonBundle, onProgress?: (m: string) => void): Promise<ImportReport> {
  const user = await currentUser();
  const entities: EntityReport[] = [];
  for (const t of BACKUP_TABLES) {
    const rows = (bundle.backupTables?.[t] ?? []) as Record<string, unknown>[];
    const r = rep(t, rows.length); entities.push(r);
    if (!rows.length) continue;
    onProgress?.(t);
    if (t === "clinical_profiles") {
      const { data: existing } = await supabase.from("clinical_profiles").select("id").maybeSingle();
      if (existing) { r.duplicates = rows.length; continue; }
    }
    const clean = rows.map((row) => ({ ...row, user_id: user.id, import_batch_id: null }));
    for (let i = 0; i < clean.length; i += 200) {
      const { data, error } = await supabase.from(t).upsert(clean.slice(i, i + 200) as never, { onConflict: "id", ignoreDuplicates: true }).select("id");
      if (error) { r.errors.push(error.message); continue; }
      r.inserted += data?.length ?? 0;
    }
    r.duplicates = rows.length - r.inserted - (r.errors.length ? 0 : 0);
  }
  return { batchId: "", sourceSystem: "norte_backup", entities, integrity: [], warnings: bundle.warnings };
}
