import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApp } from "@/lib/db/use-app";
import { requireAccountPatient } from "@/lib/db/account-patient";
import { currentUser, insertRow, updateRow, useMutate } from "@/lib/db/workspace";
import { CLINICAL_PREFERENCE_FIELDS, DEFAULT_CLINICAL_PREFERENCES, withClinicalPreferences, type ClinicalPreferences } from "@/lib/engine/clinical-preferences";

export function ClinicalAnalysisSettings({ value, onSaved }: { value: ClinicalPreferences; onSaved?: (value: ClinicalPreferences) => void }) {
  const { accountWs, patient } = useApp(), mutate = useMutate();
  const [edit, setEdit] = useState<{ values: Record<string, string | boolean>; patientId: string; settings: unknown; profileId?: string; revision?: string } | null>(null);
  const [busy, setBusy] = useState(false), lock = useRef(false);
  const begin = (values: ClinicalPreferences) => {
    if (!patient) return;
    setEdit({ values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, typeof v === "boolean" ? v : String(v)])),
      patientId: patient.id, settings: accountWs.profile?.settings, profileId: accountWs.profile?.id, revision: accountWs.profile?.updated_at });
  };
  const save = async () => {
    if (!edit || lock.current) return;
    const next = { ...DEFAULT_CLINICAL_PREFERENCES };
    for (const f of CLINICAL_PREFERENCE_FIELDS) {
      const raw = String(edit.values[f.key]), n = Number(raw.replace(",", "."));
      if (!raw.trim() || !Number.isFinite(n) || n < f.min || n > f.max) { toast.error(`Confira ${f.label}.`); return; }
      next[f.key] = n;
    }
    for (const key of ["sleepEnabled", "anxietyEnabled", "sedationEnabled"] as const) next[key] = edit.values[key] === true;
    lock.current = true; setBusy(true);
    try {
      if ((await requireAccountPatient()).id !== edit.patientId || patient?.id !== edit.patientId) throw Error("O prontuário mudou. Reabra os critérios para o paciente correto.");
      const settings = JSON.parse(JSON.stringify(withClinicalPreferences(edit.settings, edit.patientId, next)));
      await mutate(async () => edit.profileId
        ? updateRow("clinical_profiles", edit.profileId, { settings, change_reason: "Revisão dos critérios de inteligência clínica" }, edit.revision)
        : insertRow("clinical_profiles", { user_id: (await currentUser()).id, settings }));
      onSaved?.(next); setEdit(null); toast.success("Critérios salvos e análise atualizada.");
    } catch (error) { toast.error((error as Error).message); }
    finally { lock.current = false; setBusy(false); }
  };
  return <details className="rounded-xl border border-border bg-card p-4">
    <summary className="cursor-pointer text-sm font-semibold">Editar critérios e janelas da análise</summary>
    <p className="my-3 text-xs text-muted-foreground">Estes valores organizam a revisão dos registros. Não são pontos de corte diagnósticos, doses seguras nem multiplicadores de risco. As fases PK/PD vêm das fichas farmacológicas, editáveis separadamente.</p>
    {!edit ? <Button size="sm" variant="outline" onClick={() => begin(value)}>Editar critérios deste paciente</Button> : <form onSubmit={e => { e.preventDefault(); void save(); }} className="space-y-3">
      {patient?.id !== edit.patientId ? <p role="alert">O prontuário mudou. Feche esta edição e abra novamente.</p> : <>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{CLINICAL_PREFERENCE_FIELDS.map(f => <label key={f.key} className="text-xs">{f.label}<Input type="number" min={f.min} max={f.max} step={f.step} value={String(edit.values[f.key])} onChange={e => setEdit({ ...edit, values: { ...edit.values, [f.key]: e.target.value } })}/></label>)}</div>
        <div className="flex flex-wrap gap-4">{([["sleepEnabled", "Revisar hipóteses de sono"], ["anxietyEnabled", "Revisar hipóteses de ansiedade"], ["sedationEnabled", "Revisar hipóteses de sonolência"]] as const).map(([key, label]) => <label key={key} className="flex gap-2 text-sm"><input type="checkbox" checked={edit.values[key] === true} onChange={e => setEdit({ ...edit, values: { ...edit.values, [key]: e.target.checked } })}/>{label}</label>)}</div>
        <Button disabled={busy}>Salvar critérios e reavaliar</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => setEdit({ ...edit, values: Object.fromEntries(Object.entries(DEFAULT_CLINICAL_PREFERENCES).map(([k, v]) => [k, typeof v === "boolean" ? v : String(v)])) })}>Repor valores iniciais no rascunho</Button>
      </>}
      <Button type="button" variant="ghost" disabled={busy} onClick={() => setEdit(null)}>Cancelar</Button>
    </form>}
  </details>;
}
