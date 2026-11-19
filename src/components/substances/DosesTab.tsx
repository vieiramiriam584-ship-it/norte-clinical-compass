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
export function DosesTab({ s, formulations }: { s: SubstanceRow; formulations: FormulationRow[] }) {
  const mutate = useMutate();
  const initial = useMemo(() => doseProfilesOf(s.advanced), [s.id, s.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const [profiles, setProfiles] = useState<DoseProfile[]>(initial);
  const [saving, setSaving] = useState(false);
  useEffect(() => setProfiles(initial), [initial]);

  const dirty = canonicalJson(profiles) !== canonicalJson(initial);
  const update = (id: string, patch: Partial<DoseProfile>) =>
    setProfiles((rows) => rows.map((p) => p.id === id ? { ...p, ...patch } : p));
  const updateTier = (id: string, key: DoseLevel, patch: Partial<DoseInterval>) =>
    setProfiles((rows) => rows.map((p) => p.id !== id ? p : ({
      ...p, tiers: { ...p.tiers, [key]: { ...p.tiers[key], ...patch } },
    })));

  const save = async () => {
    const errors = validateDoseProfiles(profiles);
    if (errors.length) { toast.error(errors[0]); return; }
    const advanced = withDoseProfiles(s.advanced, profiles);
    setSaving(true);
    try {
      const saved = await mutate(() => updateRow("substances", s.id, {
        advanced: advanced as never,
        change_reason: "Edição dos perfis documentais de dose",
      }));
      const returned = doseProfilesOf(saved.advanced);
      if (canonicalJson(returned) !== canonicalJson(profiles)) {
        throw new Error("Falha de integridade: as faixas de dose não voltaram idênticas do banco. Não foi confirmado o salvamento.");
      }
      toast.success("Perfis de dose gravados e verificados.");
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };

  return (
    <Section title="Doses por indicação, via e formulação"
      description="Cadastre referências clínicas e faixas descritivas separadamente. Campos vazios significam dados não documentados; nenhuma dose é inferida. As faixas não geram prescrições nem equivalência entre vias."
      actions={<div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => setProfiles((rows) => [...rows, createDoseProfile(crypto.randomUUID())])}><Plus />Novo perfil</Button>
        <Button size="sm" disabled={!dirty || saving} onClick={() => void save()}><Save />{saving ? "Salvando…" : "Salvar doses"}</Button>
      </div>}>
      {profiles.length === 0 && <p className="text-sm text-muted-foreground">Nenhum perfil de dose cadastrado. Utilize “Novo perfil” para registrar a primeira referência.</p>}
      {profiles.map((p, index) => (
        <div key={p.id} className="mb-4 rounded-xl border border-border bg-card/70 p-4" data-testid={"dose-profile-" + index}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">Perfil {index + 1} {p.label && <span className="font-normal text-muted-foreground">· {p.label}</span>}</p>
            <div className="flex items-center gap-2">
              <Badge variant="outline">{p.mode === "clinico" ? "Referência clínica" : "Classificação descritiva"}</Badge>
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
            <label className="space-y-1 text-xs text-muted-foreground">Tolerância / exposição prévia
              <Input value={p.tolerance_context} placeholder="Virgem, tolerante, não especificado" onChange={(e) => update(p.id, { tolerance_context: e.target.value })} />
            </label>
            <Numeric label="Concentração (opcional)" value={p.concentration_value} onChange={(v) => update(p.id, { concentration_value: v })} />
            <label className="space-y-1 text-xs text-muted-foreground">Unidade de concentração
              <Input value={p.concentration_unit} placeholder="mg/mL, mg/comprimido" onChange={(e) => update(p.id, { concentration_unit: e.target.value })} />
            </label>
          </div>
          {p.mode === "clinico" ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Numeric label={"Dose mínima (" + p.dose_unit + ")"} value={p.clinical_min} onChange={(v) => update(p.id, { clinical_min: v })} />
              <Numeric label={"Dose usual/padrão (" + p.dose_unit + ")"} value={p.clinical_usual} onChange={(v) => update(p.id, { clinical_usual: v })} />
              <Numeric label={"Dose máxima documentada (" + p.dose_unit + ")"} value={p.clinical_max} onChange={(v) => update(p.id, { clinical_max: v })} />
            </div>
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
            <label className="space-y-1 text-xs text-muted-foreground">Limitações
              <Textarea rows={3} value={p.limitations} onChange={(e) => update(p.id, { limitations: e.target.value })} />
            </label>
            <label className="space-y-1 text-xs text-muted-foreground">Notas extensas
              <Textarea rows={3} value={p.notes} onChange={(e) => update(p.id, { notes: e.target.value })} />
            </label>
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
