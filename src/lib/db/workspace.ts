import { assertTextPersisted } from "./text-integrity";
// Camada única de dados: todas as telas leem o mesmo "workspace" do usuário autenticado
// (RLS isola por usuário) e gravam pelas funções abaixo, que invalidam o cache compartilhado.
import { queryOptions, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type PublicTables = Database["public"]["Tables"];
export type TableName = keyof PublicTables;
export type Row<T extends TableName> = PublicTables[T]["Row"];
export type Insert<T extends TableName> = PublicTables[T]["Insert"];
export type Update<T extends TableName> = PublicTables[T]["Update"];

export type SubstanceRow = Row<"substances">;
export type MealContext = {state?:string; type?:string; minutes_before?:string; caffeine?:string; caffeine_mg?:string; caffeine_minutes?:string;
  treatment?:import("@/lib/engine/treatment-exposure").TreatmentSelection;
  exposure_observations?:import("@/integrations/supabase/types").Json;
};
export type DoseRow = Omit<Row<"dose_entries">, "meal_context"> & { meal_context: MealContext };
export function asDoseRow(row: Row<"dose_entries">): DoseRow {
  return { ...row, meal_context: row.meal_context && typeof row.meal_context === "object" && !Array.isArray(row.meal_context) ? row.meal_context as MealContext : {} };
}
export type VitalRow = Row<"vital_signs">;
export type RuleRow = Row<"interaction_rules">;
export type ParticipantRow = Row<"interaction_participants">;
export type EffectRow = Row<"substance_effects">;
export type CurveRow = Row<"pk_curve_profiles">;
export type PdProfileRow = Row<"pd_effect_profiles">;
export type PkParamRow = Row<"pharmacokinetic_parameters">;
export type PdTargetRow = Row<"pharmacodynamic_targets">;
export type FormulationRow = Row<"substance_formulations">;
export type AliasRow = Row<"substance_aliases">;
export type SourceRow = Row<"evidence_sources">;
export type JournalRow = Row<"journal_entries">;
export type SymptomRow = Row<"symptom_records">;
export type ToleranceRow = Row<"tolerance_records">;
export type ProfileRow = Row<"clinical_profiles">;
export type OrthostaticRow = Row<"orthostatic_measurements">;
export type AssessmentRow = Row<"interaction_assessments">;
export type ImportBatchRow = Row<"import_batches">;
export type AuditRow = Row<"audit_logs">;
export type CheckinRow = Row<"checkins">;
export type LibraryReviewRow = Row<"library_reviews">;

export interface Workspace {
  scopedTargets?: {patientId:string; values:unknown};
  chartEntries?: JournalRow[];
  substances: SubstanceRow[];
  aliases: AliasRow[];
  formulations: FormulationRow[];
  pkParams: PkParamRow[];
  pdTargets: PdTargetRow[];
  effects: EffectRow[];
  curves: CurveRow[];
  pdProfiles: PdProfileRow[];
  doses: DoseRow[];
  vitals: VitalRow[];
  orthostatics: OrthostaticRow[];
  symptoms: SymptomRow[];
  tolerance: ToleranceRow[];
  journal: JournalRow[];
  rules: RuleRow[];
  participants: ParticipantRow[];
  assessments: AssessmentRow[];
  sources: SourceRow[];
  profile: ProfileRow | null;
  batches: ImportBatchRow[];
  checkins: CheckinRow[];
  libraryReviews: LibraryReviewRow[];
}

export const EMPTY_WORKSPACE: Workspace = {
  substances: [], aliases: [], formulations: [], pkParams: [], pdTargets: [], effects: [], curves: [], pdProfiles: [],
  doses: [], vitals: [], orthostatics: [], symptoms: [], tolerance: [], journal: [], rules: [], participants: [],
  assessments: [], sources: [], profile: null, batches: [], checkins: [], libraryReviews: [],
};

const PAGE = 1000;

/** Lê todas as linhas (paginando além do limite de 1000 da API). */
export async function fetchAll<T extends TableName>(table: T, orderBy = "created_at"): Promise<Row<T>[]> {
  const out: Row<T>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .order(orderBy as never, { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as Row<T>[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

export async function fetchWorkspace(): Promise<Workspace> {
  const [
    substances, aliases, formulations, pkParams, pdTargets, effects, curves, pdProfiles, doses, vitals,
    orthostatics, symptoms, tolerance, journal, rules, participants, assessments, sources, profiles, batches,
    checkins, libraryReviews,
  ] = await Promise.all([
    fetchAll("substances"), fetchAll("substance_aliases"), fetchAll("substance_formulations"),
    fetchAll("pharmacokinetic_parameters"), fetchAll("pharmacodynamic_targets"), fetchAll("substance_effects"),
    fetchAll("pk_curve_profiles"), fetchAll("pd_effect_profiles"), fetchAll("dose_entries", "at"),
    fetchAll("vital_signs", "at"), fetchAll("orthostatic_measurements", "started_at"), fetchAll("symptom_records", "at"),
    fetchAll("tolerance_records"), fetchAll("journal_entries", "at"), fetchAll("interaction_rules"),
    fetchAll("interaction_participants"), fetchAll("interaction_assessments"), fetchAll("evidence_sources"),
    fetchAll("clinical_profiles"), fetchAll("import_batches"), fetchAll("checkins", "at"), fetchAll("library_reviews"),
  ]);
  return {
    substances, aliases, formulations, pkParams, pdTargets, effects, curves, pdProfiles,
    doses: doses.map(asDoseRow), vitals, orthostatics, symptoms, tolerance, journal, rules, participants, assessments, sources,
    profile: profiles[0] ?? null, batches, checkins, libraryReviews,
  };
}

export const workspaceQuery = queryOptions({
  queryKey: ["workspace"],
  queryFn: fetchWorkspace,
  staleTime: 15_000,
});

export function useWorkspace() {
  return useQuery(workspaceQuery);
}

export function invalidateWorkspace(qc: QueryClient) {
  return qc.invalidateQueries({ queryKey: ["workspace"] });
}

function fail(table: string, error: { message: string } | null): never {
  throw new Error(`${table}: ${error?.message ?? "erro desconhecido"}`);
}

export async function insertRow<T extends TableName>(table: T, row: Insert<T>): Promise<Row<T>> {
  const { data, error } = await supabase.from(table).insert(row as never).select("*").single();
  if (error || !data) fail(table, error);
  assertTextPersisted(table, row, data);
  return data as unknown as Row<T>;
}

export async function insertRows<T extends TableName>(table: T, rows: Insert<T>[]): Promise<Row<T>[]> {
  if (!rows.length) return [];
  const out: Row<T>[] = [];
  for (let i = 0; i < rows.length; i += 200) {
    const { data, error } = await supabase.from(table).insert(rows.slice(i, i + 200) as never).select("*");
    if (error) fail(table, error);
    out.push(...((data ?? []) as unknown as Row<T>[]));
  }
  return out;
}

export async function updateRow<T extends TableName>(table: T, id: string, patch: Update<T>, expectedUpdatedAt?: string): Promise<Row<T>> {
  let query = supabase.from(table).update(patch as never).eq("id" as never, id as never);
  if (expectedUpdatedAt) query = query.eq("updated_at" as never, expectedUpdatedAt as never);
  const { data, error } = await query.select("*").maybeSingle();
  if (!error && !data && expectedUpdatedAt) throw new Error("O registro mudou em outra edição. Recarregue e compare antes de salvar; seu rascunho não foi sobrescrito.");
  if (error || !data) fail(table, error);
  assertTextPersisted(table, patch, data);
  return data as unknown as Row<T>;
}

export async function deleteRow(table: TableName, id: string, expectedUpdatedAt?: string): Promise<void> {
  const query = supabase.from(table).delete().eq("id" as never, id as never);
  if (expectedUpdatedAt) {
    const { data, error } = await query.eq("updated_at" as never, expectedUpdatedAt as never).select("id").maybeSingle();
    if (error) fail(table, error);
    if (!data) throw new Error("O registro mudou antes da remoção. A edição concorrente foi preservada.");
  } else {
    const { error } = await query;
    if (error) fail(table, error);
  }
}

export async function deleteWhere(table: TableName, column: string, value: string): Promise<void> {
  const { error } = await supabase.from(table).delete().eq(column as never, value as never);
  if (error) fail(table, error);
}

/** Hook utilitário: executa uma gravação e atualiza todas as telas. */
export function useMutate() {
  const qc = useQueryClient();
  return async <R,>(fn: () => Promise<R>): Promise<R> => {
    const result = await fn();
    await invalidateWorkspace(qc);
    return result;
  };
}

export async function currentUser() {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("Sessão expirada. Entre novamente.");
  return data.user;
}

export async function fetchAudit(limit = 300, recordId?: string): Promise<AuditRow[]> {
  let query = supabase.from("audit_logs").select("*").order("changed_at", { ascending: false }).limit(limit);
  if (recordId) query = query.eq("record_id", recordId);
  const { data, error } = await query;
  if (error) fail("audit_logs", error);
  return data ?? [];
}
