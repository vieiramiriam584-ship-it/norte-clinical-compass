import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EffectSlider, Section } from "@/components/kit";
import { deleteRow, insertRow, updateRow, useMutate, type EffectRow } from "@/lib/db/workspace";
import { ADVERSE_DEFAULTS, CONFIDENCE, EFFECT_DIRECTIONS, EFFECT_PANELS, EFFECT_TAXONOMY, INFORMATION_TYPES } from "@/lib/domain";

type Draft = Pick<EffectRow, "id" | "effect_name" | "category" | "intensity" | "direction" | "panel" | "information_type" | "source_text" | "confidence" | "notes" | "context">;

/** Editor de efeitos 0–100 com sliders. Usado na ficha (substância) e em exposições (dose). */
export function EffectsEditor({ rows, target, adverse, title, description, defaultType = "referencia", allowedTypes }: {
  rows: EffectRow[]; target: { substance_id?: string | null; dose_entry_id?: string | null }; adverse?: boolean;
  title: string; description?: string; defaultType?: string; allowedTypes?: string[];
}) {
  const mutate = useMutate();
  const initial = useMemo(() => rows.map((r) => ({ ...r })), [rows]);
  const [drafts, setDrafts] = useState<Draft[]>(initial);
  useEffect(() => setDrafts(initial), [initial]);
  const [custom, setCustom] = useState({ name: "", category: "" });
  const dirtyIds = drafts.filter((d) => { const o = initial.find((x) => x.id === d.id); return o && JSON.stringify(o) !== JSON.stringify({ ...o, ...d }); }).map((d) => d.id);
  const types = INFORMATION_TYPES.filter((t) => !allowedTypes || allowedTypes.includes(t.value));

  const add = async (name: string, category: string) => {
    if (!name.trim()) return;
    if (drafts.some((d) => d.effect_name.toLowerCase() === name.toLowerCase() && d.information_type === defaultType)) { toast.info("Efeito já está na lista."); return; }
    try {
      await mutate(() => insertRow("substance_effects", {
        ...target, effect_name: name.trim(), category: category || (adverse ? "Adversos" : "Outros"), intensity: 0,
        panel: adverse ? "adverso" : "contextual", information_type: defaultType, direction: "aumento",
      }));
    } catch (e) { toast.error((e as Error).message); }
  };
  const saveAll = async () => {
    try {
      await mutate(async () => { for (const id of dirtyIds) { const d = drafts.find((x) => x.id === id)!; const { id: _id, ...patch } = d; await updateRow("substance_effects", id, patch); } });
      toast.success(`${dirtyIds.length} efeito(s) salvo(s).`);
    } catch (e) { toast.error((e as Error).message); }
  };
  const set = (id: string, patch: Partial<Draft>) => setDrafts((ds) => ds.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  const groups = types.map((t) => ({ type: t, items: drafts.filter((d) => d.information_type === t.value) })).filter((g) => g.items.length || g.type.value === defaultType);
  const quick = adverse ? { Adversos: ADVERSE_DEFAULTS } : EFFECT_TAXONOMY;

  return (
    <Section title={title} description={description ?? "0–100 = intensidade relativa do efeito documentado; não é benefício, segurança ou probabilidade."}
      actions={<Button size="sm" disabled={!dirtyIds.length} onClick={saveAll}><Save />Salvar efeitos{dirtyIds.length ? ` (${dirtyIds.length})` : ""}</Button>}>
      {groups.map(({ type, items }) => (
        <div key={type.value} className="mb-5">
          <p className="eyebrow mb-2">{type.label}</p>
          {items.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum efeito deste tipo. Adicione pelos atalhos abaixo.</p> : (
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {items.map((d) => (
                <EffectSlider key={d.id} name={d.effect_name} category={d.category} value={d.intensity} onChange={(v) => set(d.id, { intensity: v })}
                  onRemove={() => mutate(() => deleteRow("substance_effects", d.id)).catch((e) => toast.error(e.message))}
                  meta={<>
                    <select aria-label="Direção" className="h-6 rounded border border-input bg-card px-1 text-[11px]" value={d.direction} onChange={(e) => set(d.id, { direction: e.target.value })}>{EFFECT_DIRECTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                    <select aria-label="Contexto" className="h-6 rounded border border-input bg-card px-1 text-[11px]" value={d.panel} onChange={(e) => set(d.id, { panel: e.target.value })}>{EFFECT_PANELS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                    <select aria-label="Tipo de informação" className="h-6 rounded border border-input bg-card px-1 text-[11px]" value={d.information_type} onChange={(e) => set(d.id, { information_type: e.target.value })}>{types.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                    <select aria-label="Confiança" className="h-6 rounded border border-input bg-card px-1 text-[11px]" value={d.confidence} onChange={(e) => set(d.id, { confidence: e.target.value })}>{CONFIDENCE.map((o) => <option key={o}>{o}</option>)}</select>
                    <input aria-label="Fonte" placeholder="fonte" className="h-6 w-28 rounded border border-input bg-card px-1 text-[11px]" value={d.source_text} onChange={(e) => set(d.id, { source_text: e.target.value })} />
                    <input aria-label="Observações" placeholder="observações" className="h-6 w-32 rounded border border-input bg-card px-1 text-[11px]" value={d.notes} onChange={(e) => set(d.id, { notes: e.target.value })} />
                    {!d.source_text && d.intensity > 0 && d.information_type === "referencia" && <Badge variant="outline" className="border-sev-attention text-[10px] text-warning-foreground">sem fonte</Badge>}
                  </>} />
              ))}
            </div>
          )}
        </div>
      ))}
      <div className="space-y-2 border-t border-border pt-3">
        <p className="eyebrow">Adicionar efeito</p>
        {Object.entries(quick).map(([cat, names]) => (
          <div key={cat} className="flex flex-wrap items-center gap-1.5">
            <span className="w-full text-xs font-medium text-muted-foreground md:w-48">{cat}</span>
            {names.map((n) => {
              const has = drafts.some((d) => d.effect_name === n && d.information_type === defaultType);
              return <button key={n} type="button" disabled={has} onClick={() => add(n, cat)} className="rounded-full border border-border px-2 py-0.5 text-xs hover:border-primary disabled:opacity-40">{has ? "✓ " : "+ "}{n}</button>;
            })}
          </div>
        ))}
        <div className="flex flex-wrap gap-2 pt-1">
          <Input className="h-8 w-48" placeholder="Efeito personalizado" value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} />
          <Input className="h-8 w-48" placeholder="Categoria personalizada" value={custom.category} onChange={(e) => setCustom({ ...custom, category: e.target.value })} />
          <Button size="sm" variant="outline" onClick={() => { void add(custom.name, custom.category); setCustom({ name: "", category: "" }); }}><Plus />Adicionar</Button>
        </div>
      </div>
    </Section>
  );
}
