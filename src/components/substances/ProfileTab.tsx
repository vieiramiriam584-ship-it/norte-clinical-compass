import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmergencyBanner, Field, Section } from "@/components/kit";
import { FormGrid, type FieldSpec } from "@/components/forms";
import { updateRow, useMutate, type SubstanceRow } from "@/lib/db/workspace";
import { PD_PROFILE_FIELDS, QUALITY_STATUS, ROUTES, SAFETY_FIELDS, SUBSTANCE_CATEGORIES } from "@/lib/domain";

const PROFILE_SPECS: FieldSpec[] = [
  { key: "name", label: "Nome" },
  { key: "generic", label: "Nome genérico" },
  { key: "synonyms", label: "Sinônimos", type: "list" },
  { key: "brands", label: "Nomes comerciais", type: "list" },
  { key: "drug_class", label: "Classe" },
  { key: "subclasses", label: "Subclasses", type: "list" },
  { key: "categories", label: "Categorias", type: "multi", options: SUBSTANCE_CATEGORIES },
  { key: "mechanism", label: "Mecanismo (resumo)", type: "textarea" },
  { key: "targets", label: "Alvos (receptores, transportadores, enzimas)", type: "list", wide: true },
  { key: "indications", label: "Indicações documentadas", type: "textarea" },
  { key: "forms", label: "Formas farmacêuticas", type: "list" },
  { key: "routes", label: "Vias", type: "multi", options: ROUTES },
  { key: "presentation", label: "Apresentações" },
  { key: "source_status", label: "Status das fontes", type: "select", options: [{ value: "verificado", label: "Verificado" }, { value: "parcial", label: "Parcial" }, { value: "nao_verificado", label: "Não verificado" }] },
  { key: "quality_status", label: "Qualidade da ficha", type: "select", options: QUALITY_STATUS.map((q) => ({ value: q.value, label: q.label })) },
  { key: "source_links", label: "Links de referência", type: "list", wide: true },
  { key: "tags", label: "Tags", type: "list" },
  { key: "profile_notes", label: "Observações do perfil", type: "textarea" },
  { key: "notes", label: "Notas", type: "textarea" },
];

const SAFETY_SPECS: FieldSpec[] = [
  { key: "contraindications", label: "Contraindicações", type: "textarea" },
  { key: "warnings", label: "Advertências", type: "textarea" },
  { key: "emergency_signs", label: "Sinais de emergência", type: "textarea" },
  { key: "allergies", label: "Alergias / hipersensibilidade", type: "textarea" },
];

function useDraft(s: SubstanceRow, keys: string[]) {
  const initial = useMemo(() => Object.fromEntries(keys.map((k) => [k, (s as unknown as Record<string, unknown>)[k]])), [s.id,s.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const [value, setValue] = useState<Record<string, unknown>>(initial);
  useEffect(() => setValue(initial), [initial]);
  const dirty = JSON.stringify(value) !== JSON.stringify(initial);
  return { value, setValue, dirty };
}

function SaveBar({ dirty, onSave }: { dirty: boolean; onSave: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  return (
    <div className="sticky bottom-2 z-10 mt-4 flex flex-wrap items-center gap-2 rounded-md border border-border bg-card/95 p-2 backdrop-blur">
      <span className={`text-xs ${dirty ? "text-sev-moderate" : "text-muted-foreground"}`}>{dirty ? "Alterações não salvas" : "Sem alterações pendentes"}</span>
      <Input className="h-8 max-w-xs flex-1" placeholder="Motivo da alteração (opcional)" value={reason} onChange={(e) => setReason(e.target.value)} />
      <Button size="sm" disabled={!dirty} onClick={() => onSave(reason).then(() => setReason(""))}><Save />Salvar</Button>
    </div>
  );
}

export function ProfileTab({ s,simple=false }: { s: SubstanceRow;simple?:boolean }) {
  const mutate = useMutate();
  const { value, setValue, dirty } = useDraft(s, PROFILE_SPECS.map((x) => x.key));
  const save = async (reason: string) => {
    if (!String(value["name"] ?? "").trim()) { toast.error("O nome é obrigatório."); return; }
    const original=s as unknown as Record<string,unknown>;
    const changes=Object.fromEntries(Object.entries(value).filter(([key,next])=>JSON.stringify(next)!==JSON.stringify(original[key])));
    try { await mutate(() => updateRow("substances", s.id, { ...changes, change_reason: reason || "Edição do perfil" } as never,s.updated_at)); toast.success("Perfil salvo."); }
    catch (e) { toast.error((e as Error).message); }
  };
  return <Section title="Perfil"><FormGrid specs={simple?PROFILE_SPECS.filter(f=>["name","generic","brands","drug_class","indications","mechanism","source_links"].includes(f.key)):PROFILE_SPECS} value={value} onChange={setValue} /><SaveBar dirty={dirty} onSave={save} /></Section>;
}

export function PdProfileFields({ s }: { s: SubstanceRow }) {
  const mutate = useMutate();
  const initial = useMemo(() => (s.pd_profile ?? {}) as Record<string, string>, [s.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const [v, setV] = useState(initial);
  useEffect(() => setV(initial), [initial]);
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);
  return (
    <Section title="Farmacodinâmica qualitativa" description="Neuroadaptação, tolerância, dependência e reações paradoxais — texto com fonte, sem conversão em números.">
      <div className="grid gap-3 md:grid-cols-2">
        {PD_PROFILE_FIELDS.map((f) => <Field key={f.key} label={f.label}><Textarea rows={2} value={v[f.key] ?? ""} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} /></Field>)}
      </div>
      <SaveBar dirty={dirty} onSave={async (reason) => {
        try { await mutate(() => updateRow("substances", s.id, { pd_profile: v as never, change_reason: reason || "Edição PD qualitativa" })); toast.success("Salvo."); } catch (e) { toast.error((e as Error).message); }
      }} />
    </Section>
  );
}

export function SafetyTab({ s }: { s: SubstanceRow }) {
  const mutate = useMutate();
  const { value, setValue, dirty } = useDraft(s, SAFETY_SPECS.map((x) => x.key));
  const initialProfile = useMemo(() => (s.safety_profile ?? {}) as Record<string, string>, [s.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sp, setSp] = useState(initialProfile);
  useEffect(() => setSp(initialProfile), [initialProfile]);
  const legacy = (s.safety ?? {}) as Record<string, { level?: string; note?: string; source?: string }>;
  const [lg, setLg] = useState(legacy);
  const anyDirty = dirty || JSON.stringify(sp) !== JSON.stringify(initialProfile) || JSON.stringify(lg) !== JSON.stringify(legacy);
  const emergency = String(value["emergency_signs"] ?? "").trim();
  return (
    <div className="space-y-4">
      {emergency && <EmergencyBanner title="Sinais de emergência documentados" items={emergency.split(/\n|;/).map((x) => x.trim()).filter(Boolean)} />}
      <Section title="Segurança">
        <FormGrid specs={SAFETY_SPECS} value={value} onChange={setValue} />
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {SAFETY_FIELDS.map((f) => <Field key={f.key} label={f.label}><Textarea rows={2} value={sp[f.key] ?? ""} onChange={(e) => setSp({ ...sp, [f.key]: e.target.value })} /></Field>)}
        </div>
      </Section>
      {Object.keys(lg).length > 0 && (
        <Section title="Matriz de risco (registro original)" description="Campos herdados da ficha original, preservados e editáveis.">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="eyebrow text-left"><th className="py-1">Domínio</th><th>Nível</th><th>Nota</th><th>Fonte</th></tr></thead>
              <tbody>{Object.entries(lg).map(([k, item]) => (
                <tr key={k} className="border-t border-border">
                  <td className="py-1.5 pr-2">{k}</td>
                  <td className="pr-2"><select className="h-8 rounded border border-input bg-card px-1 text-xs" value={item.level ?? "desconhecido"} onChange={(e) => setLg({ ...lg, [k]: { ...item, level: e.target.value } })}>{["desconhecido", "baixo", "moderado", "alto", "nao_aplicavel"].map((l) => <option key={l}>{l}</option>)}</select></td>
                  <td className="pr-2"><Input className="h-8" value={item.note ?? ""} onChange={(e) => setLg({ ...lg, [k]: { ...item, note: e.target.value } })} /></td>
                  <td><Input className="h-8" value={item.source ?? ""} onChange={(e) => setLg({ ...lg, [k]: { ...item, source: e.target.value } })} /></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </Section>
      )}
      <SaveBar dirty={anyDirty} onSave={async (reason) => {
        try { await mutate(() => updateRow("substances", s.id, { ...value, safety_profile: sp as never, safety: lg as never, change_reason: reason || "Edição de segurança" } as never)); toast.success("Segurança salva."); } catch (e) { toast.error((e as Error).message); }
      }} />
    </div>
  );
}
