import { useEffect, useMemo, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Section } from "@/components/kit";
import { updateRow, useMutate, type FormulationRow, type SubstanceRow } from "@/lib/db/workspace";
import { ROUTES } from "@/lib/domain";
import {
  DOSE_LEVELS, DOSE_UNITS, EVIDENCE_TYPES, canonicalJson, createDoseProfile,
  doseProfilesOf, validateDoseProfiles, withDoseProfiles,
  type DoseInterval, type DoseLevel, type DoseProfile,
} from "@/lib/pharma/dose-profiles";

const numberFromInput = (value: string): number | null => value.trim() === "" ? null : Number(value);
const CLINICAL_FIELDS = [["starting","Dose inicial"],["maintenance","Manutenção ou alvo"],["frequency","Frequência"],["titration","Titulação"],["maximum","Dose máxima e contexto"],["adjustments","Ajustes especiais"]] as const;
const SIMPLE_CLINICAL_FIELDS = new Set(["starting","maintenance","frequency","maximum"]);

function Numeric({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <label className="space-y-1 text-xs text-muted-foreground">
      <span>{label}</span>
      <Input type="number" min="0" step="any" inputMode="decimal" className="h-9"
        value={value ?? ""} onChange={(e) => onChange(numberFromInput(e.target.value))} />
    </label>
  );
}

/** Editor de faixas por indicação, via e formulação, com fontes e sem inferências de dose. */
export function DosesTab({ s, formulations, simple=false }: { simple?:boolean; s: SubstanceRow; formulations: FormulationRow[] }) {
  const mutate = useMutate();
  const initial = useMemo(() => doseProfilesOf(s.advanced), [s.id, s.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const [profiles, setProfiles] = useState<DoseProfile[]>(initial);
  const [filters,setFilters]=useState({indication:"",population:"",route:""});
  const [version,setVersion]=useState(s.updated_at);
  const [baseline,setBaseline]=useState(initial);
  const [saving, setSaving] = useState(false);
  useEffect(() => {if(canonicalJson(profiles)===canonicalJson(baseline)){setProfiles(initial);setBaseline(initial);setVersion(s.updated_at);}}, [initial]);

  const dirty = canonicalJson(profiles) !== canonicalJson(baseline);
  const update = (id: string, patch: Partial<DoseProfile>) =>
    setProfiles((rows) => rows.map((p) => p.id === id ? { ...p, ...patch } : p));
  const updateTier = (id: string, key: DoseLevel, patch: Partial<DoseInterval>) =>
    setProfiles((rows) => rows.map((p) => p.id !== id ? p : ({
      ...p, tiers: { ...p.tiers, [key]: { ...p.tiers[key], ...patch } },
    })));

  const save = async () => {
    if(saving)return;
    const errors = validateDoseProfiles(profiles);
    if (errors.length) { toast.error(errors[0]); return; }
    const advanced = withDoseProfiles(s.advanced, profiles);
    setSaving(true);
    try {
      const saved = await mutate(() => updateRow("substances", s.id, {
        advanced: advanced as never,
        change_reason: "Edição dos perfis documentais de dose",
      },version));
      const returned = doseProfilesOf(saved.advanced);
      if (canonicalJson(returned) !== canonicalJson(profiles)) {
        throw new Error("Falha de integridade: as faixas de dose não voltaram idênticas do banco. Não foi confirmado o salvamento.");
      }
      setBaseline(returned);setVersion(saved.updated_at);
      toast.success("Perfis de dose gravados e verificados.");
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };

  const clinicalField=(p:DoseProfile,k:typeof CLINICAL_FIELDS[number][0],label:string)=><div className="rounded border p-2" key={k}>
    <label>{label}<Input value={p[k]??""} onChange={e=>update(p.id,{[k]:e.target.value,schema_version:2,origins:{...p.origins,[k]:"Personalizado"}})}/></label>
    {!!p[k]&&<label>Origem<select value={p.origins?.[k]??"Não documentado"} onChange={e=>update(p.id,{origins:{...p.origins,[k]:e.target.value}})}>{["Documentado","Inferido","Personalizado","Não documentado"].map(v=><option key={v}>{v}</option>)}</select></label>}
    {p.origins?.[k]==="Inferido"&&<Input aria-label="Regra de inferência" value={p.rules?.[k]??""} onChange={e=>update(p.id,{rules:{...p.rules,[k]:e.target.value}})}/>}
  </div>;

  return (
    <Section title="Doses por indicação, via e formulação"
      description="Cadastre referências clínicas e faixas descritivas separadamente. Campos vazios significam dados não documentados; nenhuma dose é inferida. As faixas não geram prescrições nem equivalência entre vias."
      actions={<div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => setProfiles((rows) => [...rows, {...createDoseProfile(crypto.randomUUID()),schema_version:2,...filters}])}><Plus />Novo perfil</Button>
        <Button size="sm" disabled={!dirty || saving} onClick={() => void save()}><Save />{saving ? "Salvando…" : "Salvar doses"}</Button>
      </div>}>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">{([["indication","Indicação clínica"],["population","População"],["route","Via de administração"]] as const).map(([k,label])=><label key={k}>{label}<select className="block w-full rounded border p-2" value={filters[k]} onChange={e=>setFilters({...filters,[k]:e.target.value})}><option value="">Todas</option>{[...new Set(profiles.map(p=>p[k]).filter(Boolean))].map(v=><option key={v}>{v}</option>)}</select></label>)}</div>
      {!profiles.some(p=>Object.entries(filters).every(([k,v])=>!v||p[k as keyof typeof filters]===v))&&profiles.length>0&&<p>Nenhum perfil para esta seleção.</p>}
      {profiles.length === 0 && <p className="text-sm text-muted-foreground">Nenhum perfil de dose cadastrado. Utilize “Novo perfil” para registrar a primeira referência.</p>}
      {profiles.filter(p=>Object.entries(filters).every(([k,v])=>!v||p[k as keyof typeof filters]===v)).map((p, index) => (
        <div key={p.id} className="mb-4 rounded-xl border border-border bg-card/70 p-4" data-testid={"dose-profile-" + index}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">Perfil {index + 1} {p.label && <span className="font-normal text-muted-foreground">· {p.label}</span>}</p>
            <div className="flex items-center gap-2">
              <Badge variant="outline">{p.schema_version!==2?"Legado · requer revisão":p.source_text.trim()?"Perfil por indicação":"Fonte pendente"}</Badge>
              <Button variant="ghost" size="icon" aria-label={"Excluir perfil " + (index + 1)} onClick={() => setProfiles((rows) => rows.filter((r) => r.id !== p.id))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <label className="space-y-1 text-xs text-muted-foreground">Nome do perfil
              <Input value={p.label} placeholder="Ex.: manutenção oral, adultos" onChange={(e) => update(p.id, { label: e.target.value })} />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">Natureza das faixas
              <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={p.mode}
                onChange={(e) => update(p.id, { mode: e.target.value as DoseProfile["mode"] })}>
                <option value="clinico">Clínica (mínima / usual / máxima)</option>
                <option value="descritivo">Descritiva (threshold / light / common / strong / heavy)</option>
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">Indicação ou contexto
              <Input value={p.indication} placeholder="Indicação documentada; não inferir" onChange={(e) => update(p.id, { indication: e.target.value })} />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">Via de administração
              <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={p.route}
                onChange={(e) => update(p.id, { route: e.target.value, formulation_id: "" })}>
                <option value="">Selecionar via</option>
                {ROUTES.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">Formulação / liberação
              <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={p.formulation_id} onChange={(e) => {
                  const f = formulations.find((x) => x.id === e.target.value);
                  update(p.id, { formulation_id: e.target.value, route: f?.route || p.route });
                }}>
                <option value="">Sem formulação vinculada</option>
                {formulations.filter((f) => !p.route || !f.route || f.route === p.route).map((f) =>
                  <option key={f.id} value={f.id}>{f.label || f.presentation} · {f.release_type || "liberação não especificada"}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">Unidade da dose
              <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={p.dose_unit}
                onChange={(e) => update(p.id, { dose_unit: e.target.value })}>
                {DOSE_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">População
              <Input value={p.population} placeholder="Adultos, pediatria, renal, etc." onChange={(e) => update(p.id, { population: e.target.value })} />
            </label>
            {p.formulation_id&&<p>Apresentação vinculada · {formulations.find(f=>f.id===p.formulation_id)?.strength||"teor indisponível"}</p>}
          </div>
          {p.mode === "clinico" ? (
            <div className="mt-4 space-y-2"><div className="grid gap-3 sm:grid-cols-2">
            {CLINICAL_FIELDS.filter(([k])=>!simple||SIMPLE_CLINICAL_FIELDS.has(k)).map(([k,label])=>clinicalField(p,k,label))}</div>
            {simple&&<details className="rounded border p-3"><summary className="cursor-pointer text-sm font-semibold">Titulação e ajustes especiais</summary><div className="mt-3 grid gap-3 sm:grid-cols-2">{CLINICAL_FIELDS.filter(([k])=>!SIMPLE_CLINICAL_FIELDS.has(k)).map(([k,label])=>clinicalField(p,k,label))}</div></details>}
            {[p.clinical_min,p.clinical_usual,p.clinical_max].some(v=>v!=null)&&<details><summary>Valores legados · origem não validada</summary><p>Mínima {p.clinical_min??"—"} · usual {p.clinical_usual??"—"} · máxima {p.clinical_max??"—"} {p.dose_unit}</p></details>}</div>
          ) : (
            <div className="mt-4 space-y-3">
              <p className="text-xs text-muted-foreground">Classificações descritivas dependem da fonte, da via e da população. Não são faixas terapêuticas nem orientação de administração.</p>
              {DOSE_LEVELS.map(({ key, label }) => (
                <div key={key} className="grid gap-2 rounded-md border border-border/60 p-2 sm:grid-cols-[minmax(115px,1fr)_minmax(90px,1fr)_minmax(90px,1fr)_minmax(140px,2fr)]">
                  <span className="self-center text-xs font-medium">{label}</span>
                  <Numeric label={"Mínimo (" + p.dose_unit + ")"} value={p.tiers[key].min} onChange={(v) => updateTier(p.id, key, { min: v })} />
                  <Numeric label={"Máximo (" + p.dose_unit + ")"} value={p.tiers[key].max} onChange={(v) => updateTier(p.id, key, { max: v })} />
                  <label className="space-y-1 text-xs text-muted-foreground">Observações da faixa
                    <Input value={p.tiers[key].notes} onChange={(e) => updateTier(p.id, key, { notes: e.target.value })} />
                  </label>
                </div>
              ))}
            </div>
          )}
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <label className="space-y-1 text-xs text-muted-foreground">Natureza da evidência
              <select className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={p.evidence_type}
                onChange={(e) => update(p.id, { evidence_type: e.target.value })}>
                {EVIDENCE_TYPES.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">Fonte / DOI / referência
              <Input value={p.source_text} placeholder="Referência e versão; obrigatório para interpretação científica" onChange={(e) => update(p.id, { source_text: e.target.value })} />
            </label>
            <details className="md:col-span-2"><summary>Detalhes avançados e limitações</summary>
            <label className="space-y-1 text-xs text-muted-foreground">Limitações
              <Textarea rows={3} value={p.limitations} onChange={(e) => update(p.id, { limitations: e.target.value })} />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">Notas extensas
              <Textarea rows={3} value={p.notes} onChange={(e) => update(p.id, { notes: e.target.value })} />
            </label></details>
          </div>
          {!p.source_text.trim() && <p className="mt-2 text-xs text-amber-500">Perfil sem referência: registrar como rascunho; não interpretar como dose documentada.</p>}
        </div>
      ))}
      <div className="flex justify-end">
        <Button disabled={!dirty || saving} onClick={() => void save()}><Save />{saving ? "Salvando…" : "Salvar perfis de dose"}</Button>
      </div>
    </Section>
  );
}
