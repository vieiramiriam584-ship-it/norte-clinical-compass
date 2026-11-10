import { useQuery } from "@tanstack/react-query";
import { fetchAudit } from "@/lib/db/workspace";
import { fmtDateTime } from "@/lib/format";
import { EmptyState, LoadingBlock } from "@/components/kit";

const ACTION: Record<string, string> = { insert: "Criação", update: "Alteração", delete: "Exclusão" };
const short = (v: unknown) => {
  if (v === null || v === undefined || v === "") return "∅";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return s.length > 140 ? s.slice(0, 140) + "…" : s;
};

/** Histórico de auditoria: autor, data, campos alterados, valor anterior → posterior, motivo. */
export function AuditTrail({ recordId, relatedKey, limit = 300 }: { recordId?: string; relatedKey?: { field: string; value: string }; limit?: number }) {
  const q = useQuery({
    queryKey: ["audit", recordId ?? "all", relatedKey?.value ?? "", limit],
    queryFn: () => fetchAudit(limit, relatedKey ? undefined : recordId),
  });
  if (q.isLoading) return <LoadingBlock label="Carregando histórico…" />;
  const rows = (q.data ?? []).filter((r) => {
    if (!relatedKey) return true;
    const n = (r.new_data ?? {}) as Record<string, unknown>; const o = (r.old_data ?? {}) as Record<string, unknown>;
    return r.record_id === relatedKey.value || n[relatedKey.field] === relatedKey.value || o[relatedKey.field] === relatedKey.value;
  });
  if (!rows.length) return <EmptyState title="Sem alterações registradas." />;
  return (
    <ol className="space-y-2">
      {rows.map((r) => {
        const n = (r.new_data ?? {}) as Record<string, unknown>; const o = (r.old_data ?? {}) as Record<string, unknown>;
        return (
          <li key={r.id} className="rounded-md border border-border bg-card p-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p><span className="font-medium">{ACTION[r.action] ?? r.action}</span> · <span className="font-data text-xs">{r.table_name}</span></p>
              <p className="font-data text-xs text-muted-foreground">{fmtDateTime(r.changed_at)} · autor {r.changed_by ? r.changed_by.slice(0, 8) : "sistema"}</p>
            </div>
            {r.reason && <p className="mt-1 text-xs">Motivo: {r.reason}</p>}
            {r.action === "update" && r.changed_fields.length > 0 && (
              <ul className="mt-2 space-y-0.5 text-xs">
                {r.changed_fields.slice(0, 12).map((f) => <li key={f} className="font-data"><span className="text-muted-foreground">{f}:</span> {short(o[f])} → <span className="text-primary">{short(n[f])}</span></li>)}
              </ul>
            )}
            {r.action !== "update" && <p className="mt-1 truncate text-xs text-muted-foreground">{short(n["name"] ?? n["substance_name"] ?? n["effect_name"] ?? n["title"] ?? n["alias"] ?? n["value"] ?? o["name"] ?? o["substance_name"] ?? o["title"] ?? "")}</p>}
          </li>
        );
      })}
    </ol>
  );
}
