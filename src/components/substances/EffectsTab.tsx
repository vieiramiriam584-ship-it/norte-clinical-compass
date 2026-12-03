import { useState } from "react";
import { toast } from "sonner";
import { Plus, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EffectSlider, Section } from "@/components/kit";
import { deleteRow, insertRow, updateRow, useMutate, type EffectRow } from "@/lib/db/workspace";
import { ADVERSE_DEFAULTS, CONFIDENCE, EFFECT_DIRECTIONS, EFFECT_PANELS, EFFECT_TAXONOMY, INFORMATION_TYPES } from "@/lib/domain";

type Draft = Pick<EffectRow, "id" | "effect_name" | "category" | "intensity" | "direction" | "panel" | "information_type" | "source_text" | "confidence" | "notes" | "context">;
const draftOf = (r: EffectRow): Draft => ({id:r.id,effect_name:r.effect_name,category:r.category,intensity:r.intensity,direction:r.direction,panel:r.panel,information_type:r.information_type,source_text:r.source_text,confidence:r.confidence,notes:r.notes,context:r.context});
type Edit = { baseline: EffectRow; value: Draft };

/** Editor de efeitos 0–100 com sliders. Usado na ficha (substância) e em exposições (dose). */
export function EffectsEditor({ rows, target, adverse, title, description, defaultType = "referencia", allowedTypes }: {
  rows: EffectRow[]; target: { substance_id?: string | null; dose_entry_id?: string | null }; adverse?: boolean;
  title: string; description?: string; defaultType?: string; allowedTypes?: string[];
}) {
  const mutate = useMutate();
  const [edits, setEdits] = useState<Record<string,Edit>>({});
  const drafts = rows.map(r => edits[r.id]?.value ?? draftOf(r));
  const [saving,setSaving]=useState(false);
  const [custom, setCustom] = useState({ name: "", category: "" });
  const dirtyIds = drafts.filter(d => edits[d.id] && JSON.stringify(draftOf(edits[d.id]!.baseline)) !== JSON.stringify(d)).map(d => d.id);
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
    if(saving)return;
    const submitted=dirtyIds.map(id=>edits[id]!);
    if(submitted.some(({value})=>!Number.isInteger(value.intensity)||value.intensity<0||value.intensity>100)){toast.error("As intensidades devem ser números inteiros entre 0 e 100.");return;}
    setSaving(true);
    let savedCount=0;
    try {
      for (const edit of submitted) {
        const original=draftOf(edit.baseline);
        const patch=Object.fromEntries(Object.entries(edit.value).filter(([key,next])=>key!=="id"&&JSON.stringify(next)!==JSON.stringify(original[key as keyof Draft])));
        await mutate(()=>updateRow("substance_effects",edit.value.id,patch,edit.baseline.updated_at));
        setEdits(old=>{const next={...old};delete next[edit.value.id];return next;});
        savedCount++;
      }
      toast.success(`${savedCount} efeito(s) salvo(s).`);
    } catch (e) { toast.error((savedCount?`${savedCount} efeito(s) salvo(s). Os demais rascunhos foram mantidos. `:"")+(e as Error).message); }
    finally{setSaving(false);}
  };
  const set = (id: string, patch: Partial<Draft>) => setEdits(old=>{
    const baseline=old[id]?.baseline??rows.find(r=>r.id===id);
    if(!baseline)return old;
    return {...old,[id]:{baseline,value:{...(old[id]?.value??draftOf(baseline)),...patch}}};
  });
  const discard=(id:string)=>setEdits(old=>{const next={...old};delete next[id];return next;});
  const groups = types.map((t) => ({ type: t, items: drafts.filter((d) => d.information_type === t.value) })).filter((g) => g.items.length || g.type.value === defaultType);
  const quick = adverse ? { Adversos: ADVERSE_DEFAULTS } : EFFECT_TAXONOMY;

  return (
    <Section title={title} description={description ?? "0–100 = intensidade relativa do efeito documentado; não é benefício, segurança ou probabilidade."}
      actions={<Button size="sm" disabled={!dirtyIds.length||saving} onClick={()=>void saveAll()}><Save />{saving?"Salvando…":"Salvar efeitos"}{dirtyIds.length ? ` (${dirtyIds.length})` : ""}</Button>}>
      <fieldset disabled={saving}>
      {groups.map(({ type, items }) => (
        <div key={type.value} className="mb-5">
          <p className="eyebrow mb-2">{type.label}</p>
          {items.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum efeito deste tipo. Adicione pelos atalhos abaixo.</p> : (
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {items.map((d) => (
                <EffectSlider key={d.id} name={d.effect_name} category={d.category} value={d.intensity} onChange={(v) => set(d.id, { intensity: v })}
                  onRemove={() => mutate(() => deleteRow("substance_effects", d.id)).catch((e) => toast.error(e.message))}
                  meta={<>
                    <label className="flex items-center gap-1">Intensidade<Input aria-label={"Valor numérico de "+d.effect_name} type="number" min={0} max={100} step={1} className="h-7 w-20" value={d.intensity} onChange={e=>{if(e.target.value!=="")set(d.id,{intensity:Number(e.target.value)});}}/> / 100</label>
                    {edits[d.id]&&rows.find(r=>r.id===d.id)?.updated_at!==edits[d.id]!.baseline.updated_at&&<span role="status" className="w-full">Este efeito mudou em outra edição. <button className="underline" onClick={()=>discard(d.id)}>Descartar rascunho e recarregar</button></span>}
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
      </fieldset>
    </Section>
  );
}
