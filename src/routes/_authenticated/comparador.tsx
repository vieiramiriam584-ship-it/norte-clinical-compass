import { useMemo, useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Disclaimer, EmptyState, LoadingBlock, PageHeader, QualityBadge, Section, SeverityBadge } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import type { SubstanceRow, Workspace } from "@/lib/db/workspace";
import { PD_PROFILE_FIELDS, pkParamLabel, SAFETY_FIELDS, sourceNatureLabel } from "@/lib/domain";

export const Route = createFileRoute("/_authenticated/comparador")({
  head: () => ({ meta: [{ title: "Comparador farmacológico — Norte Clinical Sync" }, { name: "description", content: "Compare classe, mecanismo, alvos, PK, PD, efeitos, segurança e evidência entre substâncias." }] }),
  component: ComparatorPage,
});

const range = (a: number | null, b: number | null, u = "min") => (a == null && b == null ? "—" : `${a ?? "?"}–${b ?? "?"} ${u}`);

function ComparatorPage() {
  const { ws, isLoading } = useApp();
  const [ids, setIds] = useState<string[]>([]);
  const subs = ids.map((id) => ws.substances.find((s) => s.id === id)).filter(Boolean) as SubstanceRow[];
  const effectNames = useMemo(() => [...new Set(ws.effects.filter((e) => ids.includes(e.substance_id ?? "") && !e.dose_entry_id && e.information_type === "referencia").map((e) => e.effect_name))].sort(), [ws.effects, ids]);
  if (isLoading) return <LoadingBlock />;
  const row = (label: string, f: (s: SubstanceRow) => ReactNode) => (
    <tr className="border-t border-border align-top"><th className="sticky left-0 z-10 w-44 bg-card py-2 pr-3 text-left text-xs font-medium text-muted-foreground">{label}</th>{subs.map((s) => <td key={s.id} className="min-w-56 py-2 pr-3 text-sm">{f(s)}</td>)}</tr>
  );
  const group = (title: string) => <tr><td colSpan={subs.length + 1} className="eyebrow pt-4 pb-1">{title}</td></tr>;
  return (
    <div>
      <PageHeader eyebrow="Análise comparativa" title="Comparador farmacológico" description="Selecione duas ou mais fichas. As diferenças são apresentadas lado a lado, com a fonte de cada informação." />
      <Disclaimer>Comparação descritiva: não estabelece superioridade terapêutica sem dados clínicos comparativos. Intensidades 0–100 vêm de fichas diferentes e podem ter fontes e métodos distintos.</Disclaimer>
      <div className="my-4 flex flex-wrap gap-1.5">
        {ws.substances.filter((s) => !s.archived).map((s) => <button key={s.id} onClick={() => setIds(ids.includes(s.id) ? ids.filter((x) => x !== s.id) : [...ids, s.id])} className={`rounded-full border px-2.5 py-1 text-xs ${ids.includes(s.id) ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{s.name}</button>)}
      </div>
      {subs.length < 2 ? <EmptyState title="Selecione pelo menos duas substâncias." /> : (
        <Section>
          <div className="overflow-x-auto"><table className="w-full">
            <thead><tr><th />{subs.map((s) => <th key={s.id} className="pb-2 pr-3 text-left"><Link to="/substancias/$id" params={{ id: s.id }} className="font-serif text-lg hover:text-primary">{s.name}</Link><div><QualityBadge status={s.quality_status} /></div></th>)}</tr></thead>
            <tbody>
              {group("Perfil")}
              {row("Classe / subclasse", (s) => [s.drug_class, ...s.subclasses].filter(Boolean).join(" · ") || "—")}
              {row("Categorias", (s) => s.categories.join(", ") || "—")}
              {row("Mecanismo", (s) => s.mechanism || "—")}
              {row("Vias / liberação", (s) => [...s.routes, ...s.release].join(", ") || "—")}
              {group("Farmacodinâmica")}
              {row("Alvos", (s) => <Targets ws={ws} s={s} />)}
              {PD_PROFILE_FIELDS.filter((f) => subs.some((s) => (s.pd_profile as Record<string, string> | null)?.[f.key])).map((f) => row(f.label, (s) => (s.pd_profile as Record<string, string> | null)?.[f.key] || "—"))}
              {group("Farmacocinética")}
              {row("Tmax (perfis)", (s) => ws.curves.filter((c) => c.substance_id === s.id).map((c) => <div key={c.id}>{c.label || c.route}: <span className="font-data">{range(c.tmax_min, c.tmax_max)}</span></div>))}
              {row("Meia-vida (perfis)", (s) => ws.curves.filter((c) => c.substance_id === s.id).map((c) => <div key={c.id}>{c.label || c.route}: <span className="font-data">{range(c.half_life_min, c.half_life_max)}</span></div>))}
              {row("Duração subjetiva", (s) => ws.curves.filter((c) => c.substance_id === s.id).map((c) => <div key={c.id}>{c.label || c.route}: <span className="font-data">{range(c.subjective_total_min, c.subjective_total_max)}</span></div>))}
              {row("Parâmetros", (s) => <ul className="space-y-0.5">{ws.pkParams.filter((p) => p.substance_id === s.id).slice(0, 12).map((p) => <li key={p.id}><span className="text-muted-foreground">{pkParamLabel(p.parameter)}:</span> {p.value_numeric != null ? `${p.value_numeric} ${p.unit}` : p.value_text.slice(0, 90)}</li>)}</ul>)}
              {group("Efeitos de referência (0–100)")}
              {effectNames.map((name) => row(name, (s) => {
                const e = ws.effects.find((x) => x.substance_id === s.id && !x.dose_entry_id && x.information_type === "referencia" && x.effect_name === name);
                return e ? <div><div className="flex items-center gap-2"><div className="h-2 w-28 rounded bg-muted"><div className="h-2 rounded bg-pd" style={{ width: `${e.intensity}%` }} /></div><span className="font-data text-xs">{e.intensity}</span></div><p className="text-[11px] text-muted-foreground">{e.source_text || "sem fonte"} · {e.confidence}</p></div> : <span className="text-xs text-muted-foreground">não documentado</span>;
              }))}
              {group("Segurança")}
              {row("Contraindicações", (s) => s.contraindications || "—")}
              {row("Sinais de emergência", (s) => s.emergency_signs || "—")}
              {SAFETY_FIELDS.filter((f) => subs.some((s) => (s.safety_profile as Record<string, string> | null)?.[f.key])).map((f) => row(f.label, (s) => (s.safety_profile as Record<string, string> | null)?.[f.key] || "—"))}
              {group("Interações entre as selecionadas")}
              {row("Regras", (s) => <Rules ws={ws} s={s} others={subs.filter((o) => o.id !== s.id)} />)}
              {group("Evidência")}
              {row("Fontes", (s) => { const src = ws.sources.filter((x) => x.substance_id === s.id); return src.length ? <div className="flex flex-wrap gap-1">{[...new Set(src.map((x) => x.data_nature))].map((n) => <Badge key={n} variant="outline" className="text-[10px]">{sourceNatureLabel(n)} ({src.filter((x) => x.data_nature === n).length})</Badge>)}</div> : "nenhuma"; })}
            </tbody>
          </table></div>
        </Section>
      )}
    </div>
  );
}

function Targets({ ws, s }: { ws: Workspace; s: SubstanceRow }) {
  const t = ws.pdTargets.filter((x) => x.substance_id === s.id);
  if (!t.length) return <span>{s.targets.join(", ") || "—"}</span>;
  return <ul className="space-y-0.5">{t.map((x) => <li key={x.id}><span className="font-medium">{x.target}</span> <span className="text-xs text-muted-foreground">{x.action}{x.role === "primario" ? " · primário" : ""}{x.affinity_value != null ? ` · ${x.affinity_metric} ${x.affinity_value} ${x.affinity_unit}` : ""}</span></li>)}</ul>;
}

function Rules({ ws, s, others }: { ws: Workspace; s: SubstanceRow; others: SubstanceRow[] }) {
  const rules = ws.rules.filter((r) => {
    const parts = ws.participants.filter((p) => p.rule_id === r.id).map((p) => p.substance_id);
    const involves = r.owner_substance_id === s.id || parts.includes(s.id);
    const withOther = others.some((o) => parts.includes(o.id) || r.owner_substance_id === o.id || r.with_label.toLowerCase().includes(o.name.toLowerCase()));
    return involves && withOther;
  });
  if (!rules.length) return <span className="text-xs text-muted-foreground">Nenhuma regra específica cadastrada (não significa ausência de interação).</span>;
  return <ul className="space-y-1">{rules.map((r) => <li key={r.id} className="flex items-center gap-1.5"><SeverityBadge severity={r.severity} /><span className="text-xs">{r.title || r.with_label}</span></li>)}</ul>;
}
