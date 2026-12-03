// Motor genérico de formulários e listas CRUD dirigido por especificações de campos.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ConfirmButton, EmptyState, Field } from "@/components/kit";
import { deleteRow, insertRow, updateRow, useMutate, type TableName } from "@/lib/db/workspace";
import { fromLocalInput, toLocalInput } from "@/lib/format";
import { cn } from "@/lib/utils";

export type Opt = string | { value: string; label: string };
export interface FieldSpec {
  key: string;
  label: string;
  type?: "text" | "textarea" | "number" | "select" | "list" | "date" | "datetime" | "bool" | "slider" | "multi";
  options?: Opt[];
  hint?: string;
  placeholder?: string;
  wide?: boolean;
  allowCustom?: boolean;
}
type Values = Record<string, unknown>;
const optValue = (o: Opt) => (typeof o === "string" ? o : o.value);
const optLabel = (o: Opt) => (typeof o === "string" ? o : o.label);

export function FieldInput({ spec, value, onChange }: { spec: FieldSpec; value: unknown; onChange: (v: unknown) => void }) {
  const t = spec.type ?? "text";
  if (t === "textarea") return <Textarea rows={3} value={String(value ?? "")} placeholder={spec.placeholder} onChange={(e) => onChange(e.target.value)} />;
  if (t === "number") return <Input type="number" step="any" inputMode="decimal" value={value === null || value === undefined ? "" : String(value)} placeholder={spec.placeholder} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />;
  if (t === "date") return <Input type="date" value={String(value ?? "").slice(0, 10)} onChange={(e) => onChange(e.target.value || null)} />;
  if (t === "datetime") return <Input type="datetime-local" value={value ? toLocalInput(String(value)) : ""} onChange={(e) => onChange(e.target.value ? fromLocalInput(e.target.value) : null)} />;
  if (t === "bool") return <div className="flex h-9 items-center"><Switch checked={Boolean(value)} onCheckedChange={onChange} /></div>;
  if (t === "slider") {
    const v = Number(value ?? 0);
    const present = value !== null && value !== undefined && value !== "";
    return <div className="flex items-center gap-3"><Slider aria-label={spec.label} aria-valuetext={present ? String(v) : "Não informado"} value={[Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 0]} min={0} max={100} step={1} onValueChange={(x) => onChange(x[0] ?? 0)} /><Input aria-label={spec.label + " (0–100)"} className="w-24 shrink-0 font-data" type="number" min={0} max={100} step={1} placeholder="—" value={present ? String(value) : ""} onChange={e => onChange(e.target.value === "" ? null : Number(e.target.value))} /></div>;
  }
  if (t === "list") return <ListText value={Array.isArray(value) ? (value as string[]) : []} onChange={onChange} placeholder={spec.placeholder} />;
  if (t === "multi") {
    const cur = Array.isArray(value) ? (value as string[]) : [];
    const opts = [...new Set([...(spec.options ?? []).map(optValue), ...cur])];
    return (
      <div className="flex flex-wrap gap-1.5">
        {opts.map((o) => {
          const on = cur.includes(o);
          return (
            <button key={o} type="button" onClick={() => onChange(on ? cur.filter((x) => x !== o) : [...cur, o])}
              className={cn("rounded-full border px-2.5 py-0.5 text-xs transition-colors", on ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:border-primary/50")}>
              {(spec.options ?? []).find((x) => optValue(x) === o) ? optLabel((spec.options ?? []).find((x) => optValue(x) === o)!) : o}
            </button>
          );
        })}
        {spec.allowCustom !== false && <CustomAdd onAdd={(v) => !cur.includes(v) && onChange([...cur, v])} />}
      </div>
    );
  }
  if (t === "select") {
    const opts = spec.options ?? [];
    const v = String(value ?? "");
    const known = opts.some((o) => optValue(o) === v);
    return (
      <div className="flex gap-2">
        <select value={known || !v ? v : "__custom"} onChange={(e) => onChange(e.target.value === "__custom" ? v || "" : e.target.value)}
          className="h-9 w-full min-w-0 rounded-md border border-input bg-card px-2 text-sm">
          <option value="">—</option>
          {opts.map((o) => <option key={optValue(o)} value={optValue(o)}>{optLabel(o)}</option>)}
          {spec.allowCustom && <option value="__custom">Outro…</option>}
        </select>
        {spec.allowCustom && (!known && v !== "" || false) && <Input value={v} onChange={(e) => onChange(e.target.value)} className="w-40" />}
      </div>
    );
  }
  return <Input value={String(value ?? "")} placeholder={spec.placeholder} onChange={(e) => onChange(e.target.value)} />;
}

function CustomAdd({ onAdd }: { onAdd: (v: string) => void }) {
  const [v, setV] = useState("");
  return (
    <span className="inline-flex items-center gap-1">
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder="outro…" className="h-6 w-24 rounded-full border border-dashed border-border bg-transparent px-2 text-xs"
        onKeyDown={(e) => { if (e.key === "Enter" && v.trim()) { e.preventDefault(); onAdd(v.trim()); setV(""); } }} />
    </span>
  );
}

function ListText({ value, onChange, placeholder }: { value: string[]; onChange: (v: unknown) => void; placeholder?: string }) {
  const [text, setText] = useState(value.join("; "));
  useEffect(() => setText(value.join("; ")), [value.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Input value={text} placeholder={placeholder ?? "Separe por ponto e vírgula"} onChange={(e) => setText(e.target.value)}
    onBlur={() => onChange(text.split(/[;\n]/).map((x) => x.trim()).filter(Boolean))} />;
}

export function FormGrid({ specs, value, onChange }: { specs: FieldSpec[]; value: Values; onChange: (v: Values) => void }) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {specs.map((s) => (
        <Field key={s.key} label={s.label} hint={s.hint} className={cn((s.wide || s.type === "textarea" || s.type === "multi") && "md:col-span-2")}>
          <FieldInput spec={s} value={value[s.key]} onChange={(v) => onChange({ ...value, [s.key]: v })} />
        </Field>
      ))}
    </div>
  );
}

/** Diálogo de criação/edição de uma linha. */
export function RowDialog({ table, title, specs, row, defaults, trigger, validate, onSaved, extra, reasonField }: {
  table: TableName; title: string; specs: FieldSpec[]; row?: Values | null; defaults?: Values; trigger: ReactNode;
  validate?: (v: Values) => string[]; onSaved?: (saved: Values) => void; extra?: (v: Values, set: (v: Values) => void) => ReactNode; reasonField?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<Values>({});
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const mutate = useMutate();
  useEffect(() => { if (open) { setValue({ ...(defaults ?? {}), ...(row ?? {}) }); setReason(""); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    if (saveLock.current) return;
    const sliderErrors = specs.filter(s => s.type === "slider" && value[s.key] !== null && value[s.key] !== undefined && value[s.key] !== "")
      .filter(s => !Number.isInteger(Number(value[s.key])) || Number(value[s.key]) < 0 || Number(value[s.key]) > 100)
      .map(s => s.label + ": informe um número inteiro entre 0 e 100, ou deixe em branco.");
    const errs = [...sliderErrors, ...(validate?.(value) ?? [])];
    if (errs.length) { toast.error(errs.join(" ")); return; }
    const payload: Values = {};
    for (const s of specs) payload[s.key] = value[s.key] ?? (s.type === "list" || s.type === "multi" ? [] : s.type === "bool" ? false : s.type === "number" || s.type === "slider" || s.type === "date" || s.type === "datetime" ? null : "");
    for (const [k, v] of Object.entries(defaults ?? {})) if (!(k in payload)) payload[k] = v;
    for (const k of Object.keys(value)) if (!(k in payload) && !["id", "user_id", "created_at", "updated_at"].includes(k) && !(row && k in row)) payload[k] = value[k];
    if (reasonField && row) payload["change_reason"] = reason || null;
    saveLock.current=true;
    setSaving(true);
    try {
      // Use the revision captured when the dialog opened, not a newer prop from a cache refresh.
      const revision = typeof value.updated_at === "string" ? value.updated_at : undefined;
      const saved = await mutate(() => (row?.["id"] ? (revision ? updateRow(table, String(row["id"]), payload as never, revision) : updateRow(table, String(row["id"]), payload as never)) : insertRow(table, payload as never)));
      toast.success("Salvo.");
      setOpen(false);
      onSaved?.(saved as Values);
    } catch (e) { toast.error((e as Error).message); }
    finally { saveLock.current=false;setSaving(false); }
  };
  return (
    <Dialog open={open} onOpenChange={v => { if (!saveLock.current) setOpen(v); }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle className="font-serif text-xl">{title}</DialogTitle></DialogHeader>
        <fieldset disabled={saving}><FormGrid specs={specs} value={value} onChange={setValue} />
        {extra?.(value, setValue)}
        {reasonField && row && <Field label="Motivo da alteração (opcional)"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
        </fieldset>
        <DialogFooter><Button variant="outline" disabled={saving} onClick={() => setOpen(false)}>Cancelar</Button><Button disabled={saving} onClick={() => void save()}>{saving ? "Salvando…" : "Salvar"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Lista CRUD compacta para tabelas-filhas. */
export function ChildTable({ table, title, rows, specs, columns, defaults, emptyText, validate, renderRow, addLabel = "Adicionar" }: {
  table: TableName; title: string; rows: Values[]; specs: FieldSpec[]; columns: Array<{ key: string; label: string; render?: (r: Values) => ReactNode }>;
  defaults?: Values; emptyText?: string; validate?: (v: Values) => string[]; renderRow?: (r: Values) => ReactNode; addLabel?: string;
}) {
  const mutate = useMutate();
  const remove = async (id: string) => {
    try { await mutate(() => deleteRow(table, id)); toast.success("Excluído."); } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{title} <span className="font-data text-muted-foreground">({rows.length})</span></p>
        <RowDialog table={table} title={`${addLabel}: ${title}`} specs={specs} defaults={defaults} validate={validate}
          trigger={<Button size="sm" variant="outline"><Plus />{addLabel}</Button>} />
      </div>
      {rows.length === 0 ? <EmptyState title={emptyText ?? "Nenhum registro."} /> : (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-muted/60 text-left"><tr>{columns.map((c) => <th key={c.key} className="eyebrow px-3 py-2 font-normal">{c.label}</th>)}<th className="w-24" /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={String(r["id"])} className="border-t border-border align-top">
                  {renderRow ? <td colSpan={columns.length} className="px-3 py-2">{renderRow(r)}</td> : columns.map((c) => (
                    <td key={c.key} className="px-3 py-2">{c.render ? c.render(r) : display(r[c.key])}</td>
                  ))}
                  <td className="whitespace-nowrap px-2 py-1.5 text-right">
                    <RowDialog table={table} title={`Editar: ${title}`} specs={specs} row={r} validate={validate} trigger={<Button size="icon" variant="ghost" aria-label="Editar"><Pencil /></Button>} />
                    <ConfirmButton variant="ghost" size="icon" title="Excluir registro?" description="A exclusão fica registrada na auditoria." onConfirm={() => remove(String(r["id"]))}><Trash2 /></ConfirmButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function display(v: unknown): ReactNode {
  if (v === null || v === undefined || v === "") return <span className="text-muted-foreground">—</span>;
  if (Array.isArray(v)) return v.length ? v.join(", ") : <span className="text-muted-foreground">—</span>;
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  if (typeof v === "object") return <code className="text-xs">{JSON.stringify(v)}</code>;
  return String(v);
}
