import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { updateRow, type Workspace } from "@/lib/db/workspace";
import { requireAccountPatient } from "@/lib/db/account-patient";
import { type PatientMedication, useMedicationInventoryMutate } from "@/lib/db/medication-inventory";
import { patientTargets, validTargets } from "@/lib/engine/treatment-checkin";
import { TargetPicker } from "./TargetPicker";

type GoalDraft = {
  medicationId: string; patientId: string; version: string;
  regimen: PatientMedication["regimen"]; targets: ReturnType<typeof validTargets>; diagnoses: string[];
};

export function MedicationGoals({ m, ws, diagnoses, onEditingChange, disabled = false }: { m: PatientMedication; ws: Workspace; diagnoses: string[]; onEditingChange?: (editing: boolean) => void; disabled?: boolean }) {
  const save = useMedicationInventoryMutate(m.patient_id);
  const [draft, setDraft] = useState<GoalDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const saveLock = useRef(false);
  const open = () => { setDraft({
    medicationId: m.id, patientId: m.patient_id, version: m.updated_at, regimen: m.regimen,
    targets: validTargets(m.regimen?.targets), diagnoses: m.regimen?.diagnoses ?? [],
  }); onEditingChange?.(true); };
  async function submit() {
    if (!draft || saveLock.current) return;
    saveLock.current = true; setBusy(true);
    try {
      const active = await requireAccountPatient();
      if (active.id !== draft.patientId || m.id !== draft.medicationId || m.patient_id !== draft.patientId) throw new Error("O prontuário mudou. Reabra os objetivos deste tratamento.");
      await save(() => updateRow("patient_medications", draft.medicationId, {
        regimen: JSON.parse(JSON.stringify({ ...draft.regimen, targets: draft.targets, diagnoses: draft.diagnoses })),
      }, draft.version));
      setDraft(null); onEditingChange?.(false); toast.success("Objetivos atualizados.");
    } catch (error) { toast.error((error as Error).message); }
    finally { saveLock.current = false; setBusy(false); }
  }
  return <div className="my-2 text-sm">{draft ? <fieldset disabled={busy} className="space-y-3 rounded-lg border p-3">
    <legend className="px-1">Objetivos deste tratamento</legend>
    {m.updated_at !== draft.version && <div role="status" className="text-xs">O tratamento mudou enquanto você editava. Seu rascunho foi preservado. <Button type="button" size="sm" variant="ghost" onClick={open}>Descartar rascunho e recarregar</Button></div>}
    <TargetPicker value={draft.targets} choices={patientTargets(ws, draft.patientId)} change={targets => setDraft({ ...draft, targets })}/>
    <div>{[...new Set([...diagnoses, ...draft.diagnoses])].map(diagnosis => <label className="mr-3 inline-flex items-center gap-1" key={diagnosis}>
      <input type="checkbox" checked={draft.diagnoses.includes(diagnosis)} onChange={e => setDraft({ ...draft, diagnoses: e.target.checked
        ? [...draft.diagnoses, diagnosis] : draft.diagnoses.filter(value => value !== diagnosis) })}/>{diagnosis}
    </label>)}</div>
    <div className="flex gap-2"><Button type="button" size="sm" disabled={busy} onClick={() => void submit()}>Salvar objetivos</Button>
      <Button type="button" variant="ghost" disabled={busy} onClick={() => { setDraft(null); onEditingChange?.(false); }}>Cancelar</Button></div>
  </fieldset> : <>
    <p className="text-xs">{[...(m.regimen?.diagnoses ?? []), ...validTargets(m.regimen?.targets).map(target => target.label)].join(" · ") || "Objetivos clínicos ainda não registrados."}</p>
    <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={open}>Editar objetivos clínicos</Button>
  </>}</div>;
}
