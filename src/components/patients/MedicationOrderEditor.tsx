import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { currentUser, insertRow, updateRow, type Workspace } from "@/lib/db/workspace";
import { requireAccountPatient } from "@/lib/db/account-patient";
import { useMedicationInventoryMutate, type PatientMedication } from "@/lib/db/medication-inventory";
import { interpretSig, toleranceLevels, type Regimen } from "@/lib/patients/regimen";
import { treatmentFormulations } from "@/lib/patients/treatment-inputs";
import { useVersionedDraft } from "@/components/substances/use-versioned-draft";
import { TargetPicker } from "./TargetPicker";
import { patientTargets, validTargets } from "@/lib/engine/treatment-checkin";
import { medicationOrderDraft, medicationOrderErrors, parseTreatmentTimes, regimenNumber, type MedicationOrderDraft } from "./medication-order-form";

type Props = { patientId: string; ws: Workspace; diagnoses: string[]; medication?: PatientMedication; close: () => void };
const selectClass = "mt-1 h-10 w-full rounded border border-input bg-background px-2 text-sm";

export function MedicationOrderEditor({ patientId, ws, diagnoses, medication: medication, close }: Props) {
  const mutate = useMedicationInventoryMutate(patientId);
  const { draft, setDraft, baseline, dirty, revision, stale, reload } = useVersionedDraft(
    medicationOrderDraft(medication, patientId, ws.formulations));
  const [busy, setBusy] = useState(false);
  const saveLock = useRef(false);
  const patch = (value: Partial<MedicationOrderDraft>) => setDraft(previous => ({ ...previous, ...value }));
  const setRegimen = (value: Partial<Regimen>) => setDraft(previous => ({ ...previous, regimen: { ...previous.regimen, ...value } }));
  const r = draft.regimen;
  const forms = treatmentFormulations(ws.formulations, draft.substanceId);
  const selectedForm = forms.find(f => f.id === draft.formulationId);
  const parsed = interpretSig(draft.sig);
  const parsedTimes = parseTreatmentTimes(draft.times);
  const amount = regimenNumber(r.amount), strength = regimenNumber(r.strength);
  const units = amount !== null && strength !== null && strength > 0 ? amount / strength : null;
  const identityChanged = baseline.patientId !== patientId || Boolean(medication && (medication.patient_id !== patientId || medication.id !== baseline.id));
  const manual = !draft.substanceId || draft.manualPresentation || !forms.length;
  const availableUnits = [...new Set(["mg", "mcg", "g", "UI", "mL", r.unit].filter(Boolean))];

  async function save() {
    if (saveLock.current) return;
    if (identityChanged) { toast.error("O prontuário mudou. Feche e reabra o editor no paciente correto."); return; }
    const errors = medicationOrderErrors(draft);
    if (errors.length) { toast.error(errors.join(" ")); return; }
    if (draft.substanceId && !ws.substances.some(s => s.id === draft.substanceId)) {
      toast.error("A ficha vinculada não está disponível. Confira o medicamento."); return;
    }
    if (draft.substanceId && !manual && !selectedForm) {
      toast.error("Escolha uma apresentação ou a opção de informação manual."); return;
    }
    if (selectedForm && (selectedForm.label !== draft.formulation || selectedForm.route !== draft.route)) {
      toast.error("A apresentação foi alterada. Selecione-a novamente para conferir nome e via."); return;
    }
    saveLock.current = true;
    setBusy(true);
    try {
      const active = await requireAccountPatient();
      if (active.id !== baseline.patientId || active.id !== patientId) throw new Error("O prontuário ativo mudou. Reabra o editor.");
      const changedTolerance = !medication || baseline.regimen.tolerance !== r.tolerance;
      const times = draft.scheduleType === "as_needed" ? [] : parsedTimes.times;
      const frequency = draft.scheduleType === "as_needed" ? "" : r.dailyFrequency.trim();
      const regimen = {
        ...r, amount: r.amount.trim(), strength: r.strength.trim(), unit: r.unit.trim(),
        dailyFrequency: frequency, time: times.length === 1 ? times[0] : "",
        scheduledTimes: times, scheduleType: draft.scheduleType || undefined,
        minIntervalHours: draft.minIntervalHours.trim() || null,
        formulationId: draft.formulationId || undefined,
        reviews: changedTolerance ? [...r.reviews, { at: new Date().toISOString(), level: r.tolerance }] : r.reviews,
      };
      const payload = {
        substance_id: draft.substanceId || null, medication_name: draft.medicationName.trim(),
        formulation: draft.formulation.trim(), route: draft.route.trim(),
        indication: draft.indication.trim(), prescribed_dose: draft.sig.trim(),
        frequency: draft.scheduleType === "as_needed" ? "Se necessário (SOS)"
          : frequency ? frequency + " tomada(s)/dia" : times.length ? times.join(", ") : draft.frequencyText.trim(),
        prescriber: draft.source.trim(), notes: draft.notes.trim(), status: draft.status,
        start_date: draft.start || null, end_date: r.continuous ? null : draft.end || null,
        regimen: JSON.parse(JSON.stringify(regimen)),
      };
      await mutate(async () => medication
        ? updateRow("patient_medications", medication.id, payload, revision)
        : insertRow("patient_medications", { ...payload, patient_id: patientId, user_id: (await currentUser()).id }));
      toast.success("Tratamento salvo.");
      close();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      saveLock.current = false;
      setBusy(false);
    }
  }

  return <form className="space-y-4 rounded-xl border bg-background p-4" onSubmit={event => { event.preventDefault(); void save(); }}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">{medication ? "Editar tratamento" : "Novo tratamento"}</h3>
      <span className="text-xs text-muted-foreground">{dirty ? "Alterações não salvas" : "Esquema documentado"}</span>
    </div>
    {identityChanged && <p role="alert" className="text-sm">O prontuário mudou. Feche e reabra este editor.</p>}
    {stale && <div role="status" className="space-y-2 rounded border p-3 text-sm">
      <p>Este tratamento recebeu outra edição. Seu rascunho foi mantido; compare antes de salvar.</p>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={reload}>Descartar rascunho e carregar versão atual</Button>
    </div>}
    <fieldset disabled={busy || identityChanged} className="grid min-w-0 gap-3 sm:grid-cols-2">
      <legend className="mb-2 font-medium">Medicamento e apresentação</legend>
      <label className="text-sm">Substância<select className={selectClass} value={draft.substanceId} onChange={event => {
        const id = event.target.value, substance = ws.substances.find(s => s.id === id);
        patch({ substanceId: id, medicationName: substance?.name ?? "", formulationId: "", formulation: "", route: "",
          manualPresentation: !treatmentFormulations(ws.formulations, id).length });
      }}>
        <option value="">Nome manual / sem ficha vinculada</option>
        {ws.substances.filter(s => !s.archived || s.id === draft.substanceId).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select></label>
      {!draft.substanceId && <label className="text-sm">Nome do medicamento<Input value={draft.medicationName} onChange={e => patch({ medicationName: e.target.value })} required/></label>}
      {draft.substanceId && <label className="text-sm">Apresentação e via<select className={selectClass} value={manual ? "__manual" : draft.formulationId}
        onChange={event => {
          const form = forms.find(f => f.id === event.target.value);
          if (form) patch({ formulationId: form.id, formulation: form.label, route: form.route, manualPresentation: false });
          else patch({ formulationId: "", manualPresentation: event.target.value === "__manual" });
        }}>
        <option value="">Selecione</option>
        {forms.map(f => <option key={f.id} value={f.id}>{f.label} · {f.route}</option>)}
        <option value="__manual">Informar apresentação e via manualmente</option>
      </select></label>}
      {manual && <>
        <label className="text-sm">Apresentação documentada<Input value={draft.formulation} onChange={e => patch({ formulation: e.target.value })} placeholder="Se conhecida"/></label>
        <label className="text-sm">Via documentada<Input value={draft.route} onChange={e => patch({ route: e.target.value })} placeholder="Se conhecida"/></label>
      </>}
      <label className="text-sm">Quantidade por unidade da apresentação<Input type="number" min="0.000001" step="any" value={r.strength}
        onChange={e => setRegimen({ strength: e.target.value })} placeholder="Não informada"/></label>
      <label className="text-sm">Unidade<select className={selectClass} value={r.unit} onChange={e => setRegimen({ unit: e.target.value })}>
        {availableUnits.map(unit => <option key={unit}>{unit}</option>)}
      </select></label>
      <label className="text-sm">{r.variableDose ? "Dose de referência, se documentada" : "Dose por tomada"} ({r.unit})<Input type="number" step="any" min="0.000001" value={r.amount}
        onChange={e => setRegimen({ amount: e.target.value })} placeholder="Não informada"/></label>
      <p className="self-end text-sm">{units !== null && Number.isFinite(units) && units > 0 ? units.toLocaleString("pt-BR") + (r.variableDose ? " unidade(s) na dose de referência" : " unidade(s) por tomada") : "Quantidades desconhecidas podem ficar em branco."}</p>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={Boolean(r.variableDose)}
        onChange={e => setRegimen({ variableDose: e.target.checked })}/>A dose varia por horário ou necessidade</label>
      {r.variableDose && <p className="text-xs text-muted-foreground sm:col-span-2">Descreva as doses distintas na posologia. A referência numérica não será aplicada a todas as tomadas, e o sistema não confirmará dias completos por quantidade.</p>}
      <label className="text-sm sm:col-span-2">Posologia original<Textarea rows={2} value={draft.sig} onChange={e => patch({ sig: e.target.value })}
        placeholder="Transcreva o esquema documentado, incluindo diferenças entre tomadas quando existirem."/></label>
      <label className="text-sm sm:col-span-2">Frequência em texto (opcional)<Input value={draft.frequencyText} onChange={e => patch({ frequencyText: e.target.value })}
        placeholder="Preserva orientações anteriores quando não há frequência estruturada."/></label>
    </fieldset>

    <fieldset disabled={busy || identityChanged} className="grid min-w-0 gap-3 sm:grid-cols-2">
      <legend className="mb-2 font-medium">Esquema planejado</legend>
      <label className="text-sm">Forma de uso<select className={selectClass} value={draft.scheduleType}
        onChange={e => patch({ scheduleType: e.target.value as MedicationOrderDraft["scheduleType"] })}>
        <option value="">Não informada</option><option value="scheduled">Esquema fixo</option><option value="as_needed">Se necessário (SOS)</option>
      </select></label>
      <label className="text-sm">Intervalo mínimo documentado (horas, opcional)<Input type="number" min="0.000001" step="any"
        value={draft.minIntervalHours} onChange={e => patch({ minIntervalHours: e.target.value })} placeholder="Sem intervalo informado"/>
        <span className="mt-1 block text-xs text-muted-foreground">Preencha apenas se constar no plano; a frequência não determina automaticamente este intervalo.</span>
      </label>
      {draft.scheduleType !== "as_needed" ? <>
        <label className="text-sm">Tomadas por dia confirmadas<Input type="number" min="1" step="1" value={r.dailyFrequency}
          onChange={e => setRegimen({ dailyFrequency: e.target.value })} placeholder="Frequência não informada"/></label>
        <label className="text-sm">Horários planejados (opcional)<Input value={draft.times} onChange={e => patch({ times: e.target.value })}
          placeholder="08:00, 14:00, 22:00" aria-invalid={Boolean(parsedTimes.error)}/></label>
        {parsedTimes.error && <p role="alert" className="text-xs sm:col-span-2">{parsedTimes.error}</p>}
        {draft.sig && <div className="text-sm sm:col-span-2">{parsed.perDay
          ? <Button type="button" variant="outline" onClick={() => { setRegimen({ dailyFrequency: String(parsed.perDay) }); patch({ scheduleType: "scheduled" }); }}>
            Confirmar leitura da posologia · {parsed.perDay} tomada(s)/dia
          </Button> : <p className="text-xs text-muted-foreground">O texto não define uma frequência fixa inequívoca. Confirme os campos conforme o plano.</p>}</div>}
      </> : <p className="rounded border p-3 text-sm sm:col-span-2">Uso conforme necessidade não gera meta diária nem dias “completos”. Ao salvar como SOS, os horários e a frequência fixos deixam de compor este esquema.</p>}
      <p className="text-xs text-muted-foreground sm:col-span-2">Este formulário descreve o planejado. As doses efetivamente tomadas são registradas e corrigidas em Exposições.</p>
    </fieldset>

    <fieldset disabled={busy || identityChanged} className="grid min-w-0 gap-3 sm:grid-cols-2">
      <legend className="mb-2 font-medium">Vigência e contexto clínico</legend>
      <label className="text-sm">Status<select className={selectClass} value={draft.status} onChange={e => patch({ status: e.target.value })}>
        <option value="ativo">Ativo</option><option value="pausado">Pausado</option><option value="encerrado">Encerrado</option>
      </select></label>
      <label className="text-sm">Início do tratamento<Input type="date" value={draft.start} onChange={e => patch({ start: e.target.value })}/></label>
      <label className="text-sm">Término previsto<Input disabled={r.continuous} type="date" value={draft.end} onChange={e => patch({ end: e.target.value })}/></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={r.continuous} onChange={e => setRegimen({ continuous: e.target.checked })}/>Uso contínuo, sem término previsto</label>
      <p className="text-xs text-muted-foreground sm:col-span-2">Duração contínua e uso SOS são informações independentes. Datas não documentadas permanecem em branco.</p>
      <label className="text-sm">Finalidade clínica<Input value={draft.indication} onChange={e => patch({ indication: e.target.value })}/></label>
      <label className="text-sm">Tolerância avaliada<select className={selectClass} value={r.tolerance} onChange={e => setRegimen({ tolerance: e.target.value })}>
        {[...new Set([...toleranceLevels, r.tolerance])].map(level => <option key={level}>{level}</option>)}
      </select></label>
      <fieldset className="sm:col-span-2"><legend className="mb-2 text-sm">Diagnósticos relacionados</legend>
        {[...new Set([...diagnoses, ...r.diagnoses])].map(diagnosis => <label key={diagnosis} className="mr-4 inline-flex items-center gap-1 text-sm">
          <input type="checkbox" checked={r.diagnoses.includes(diagnosis)} onChange={e => setRegimen({
            diagnoses: e.target.checked ? [...r.diagnoses, diagnosis] : r.diagnoses.filter(item => item !== diagnosis),
          })}/>{diagnosis}
        </label>)}
        {!diagnoses.length && <p className="text-xs text-muted-foreground">Diagnósticos podem ser acrescentados no prontuário.</p>}
      </fieldset>
      <div className="sm:col-span-2"><TargetPicker value={validTargets(r.targets)} choices={patientTargets(ws, patientId)} change={targets => setRegimen({ targets })}/></div>
      <label className="text-sm">Prescritor / fonte<Input value={draft.source} onChange={e => patch({ source: e.target.value })}/></label>
      <label className="text-sm">Observações<Textarea rows={2} value={draft.notes} onChange={e => patch({ notes: e.target.value })}/></label>
    </fieldset>
    <div className="flex flex-wrap gap-2">
      <Button type="submit" disabled={busy || identityChanged}>{busy ? "Salvando…" : "Salvar tratamento"}</Button>
      <Button type="button" variant="outline" disabled={busy} onClick={close}>Cancelar</Button>
    </div>
  </form>;
}
