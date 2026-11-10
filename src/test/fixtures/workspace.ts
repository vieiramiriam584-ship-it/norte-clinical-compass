// Monta um Workspace em memória a partir das fichas de referência, usando o MESMO mapeamento da importação.
import { buildReferenceSubstances } from "@/lib/pharma/catalog-seeds";
import { substanceChildren, substanceInsert, ruleInsert, common } from "@/lib/migration/mapping";
import { EMPTY_WORKSPACE, type Workspace } from "@/lib/db/workspace";
import type { DoseLog } from "@/lib/pharma/types";

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const now = "2026-11-10T00:00:00.000Z";
const USER = "11111111-1111-4111-8111-111111111111";

function row<T extends Record<string, unknown>>(r: T): T & { id: string; user_id: string; created_at: string; updated_at: string } {
  return { id: uuid(), user_id: USER, created_at: now, updated_at: now, ...r } as never;
}

export function referenceWorkspace(): Workspace {
  const ws: Workspace = structuredClone(EMPTY_WORKSPACE);
  const subs = buildReferenceSubstances();
  for (const s of subs) {
    const ins = substanceInsert(s, common({ legacyId: s.id, raw: {} }, "test", "batch"), {});
    const sRow = row({ ...defaultsSubstance(), ...ins } as Record<string, unknown>);
    ws.substances.push(sRow as never);
    const ch = substanceChildren(s, sRow.id, "test", "batch");
    ws.effects.push(...ch.effects.map((e) => row({ dose_entry_id: null, direction: "aumento", evidence_source_id: null, ...e }) as never));
    ws.curves.push(...ch.curves.map((c) => row({ formulation_id: null, ...c }) as never));
    ws.pdTargets.push(...ch.targets.map((t) => row(t) as never));
    for (const it of s.interactions) {
      const r = row({ ...ruleInsert({ ...it, participants: [] }, common({ legacyId: it.id, raw: {} }, "test", "batch"), {}, sRow.id), archived: false, respiratory_effects: "", neurological_effects: "", clinical_relevance: "", modifying_factors: "", assessment_conduct: "", non_neutralization_note: "" } as Record<string, unknown>);
      ws.rules.push(r as never);
      ws.participants.push(row({ rule_id: r.id, kind: "substance", substance_id: sRow.id, value: "", position: 0 }) as never);
    }
  }
  return ws;
}

function defaultsSubstance() {
  return { categories: [], quality_status: "nao_verificada", safety_profile: {}, pd_profile: {}, pk_props: {}, change_reason: null, legacy_payload: null };
}

export function dose(ws: Workspace, nameIncludes: string, at: string, extra: Partial<DoseLog> = {}) {
  const s = ws.substances.find((x) => x.name.toLowerCase().includes(nameIncludes.toLowerCase()))!;
  const curve = ws.curves.find((c) => c.substance_id === s.id);
  const d = row({
    substance_id: s.id, substance_name: s.name, amount: extra.amount ?? "", unit: extra.unit ?? "mg",
    formulation: extra.formulation ?? (curve ? `${curve.formulation} ${curve.release.match(/\((\w+)\)/)?.[1] ?? ""}`.trim() : ""), route: extra.route ?? curve?.route ?? "", at,
    archived: false, demo: false, hidden_in_timeline: false, is_dose_estimate: false, is_unknown_dose: false, is_background_med: false,
    context: "", notes: "", effects: "", tolerance_context: "", session_id: null, formulation_id: null, tags: [], source_label: "",
  });
  ws.doses.push(d as never);
  return d.id;
}
