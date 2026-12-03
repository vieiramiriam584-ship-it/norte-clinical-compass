import { useServerFn } from "@tanstack/react-start";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { BookOpen, Check, ChevronRight, Clock3, MessageCircle, Moon, Pill, SlidersHorizontal, Sunrise, Waves } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { currentUser, insertRow, updateRow, useMutate, type CheckinRow, type Insert } from "@/lib/db/workspace";
import { assignCheckin, usePatientMutate } from "@/lib/db/patients";
import { useApp } from "@/lib/db/use-app";
import { useMedicationInventory } from "@/lib/db/medication-inventory";
import { requireAccountPatient } from "@/lib/db/account-patient";
import { object, patientTargets, treatmentQuestions, readLocalSymptoms, readFrame } from "@/lib/engine/treatment-checkin";
import { checkinContext } from "@/lib/engine/checkin-context";
import { interpretWithAI } from "@/lib/ai/interpret.functions";
import { CLINICAL_ZONE, journalInput as toLocalInput, parseClinicalInput } from "./journal-time";
import {
  checkinNumber, emptyCheckinDraft, draftFromCheckin, FREE_CHECKIN_PURPOSES, hasCheckinResponse,
  checkinQuestionsForEdit, checkinSleepChanges, eligibleCheckinDoses,
  summarizeCheckinForm, visibleCheckinQuestions, type CheckinDraft, type CheckinMode,
} from "./checkin-form";
import { JournalChoices, JournalDetails, JournalScaleToggle, JournalScoreInput, MoodStatePicker, type JournalScale } from "./JournalControls";

const selectClass = "mt-1 min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm";
const emptyDrafts = (): Record<CheckinMode, CheckinDraft> => ({
  basal: emptyCheckinDraft(), livre: emptyCheckinDraft(),
});

export function MoodCheckinDialog({
  trigger, relatedDoseIds = [], patientId, includeSleep = true, initialMode = "livre", initialPurpose = "Rápido", initialAt, initialScale, entry,
}: {
  trigger: ReactNode; relatedDoseIds?: string[]; patientId?: string;
  includeSleep?: boolean; initialMode?: CheckinMode;
  initialPurpose?: string; initialAt?: number; initialScale?: JournalScale;
  entry?: CheckinRow;
}) {
  const interpretText = useServerFn(interpretWithAI);
  const mutate = useMutate(), patientMutate = usePatientMutate();
  const { patient, ws, data } = useApp();
  const inventory = useMedicationInventory(patient?.id ?? "");
  const [open, setOpen] = useState(false);
  const [draftPatientId, setDraftPatientId] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<CheckinRow | null>(null);
  const [mode, setMode] = useState<CheckinMode>(initialMode);
  const [scale, setScale] = useState<JournalScale>(initialScale??"10");
  const [openingDoseIds,setOpeningDoseIds]=useState<string[]>([]);
  const [at, setAt] = useState(new Date().toISOString());
  // Switching the kind must never silently submit answers from the other form.
  const [drafts, setDrafts] = useState(emptyDrafts);
  const [reading, setReading] = useState(false), [busy, setBusy] = useState(false);
  const saveLock = useRef(false);
  const [pending, setPending] = useState<{ patient: string; id: string } | null>(null);
  const draft = drafts[mode];
  const afterAdjustment = mode === "livre" && draft.purpose === "Após ajuste";
  const patch = (values: Partial<CheckinDraft>) => setDrafts(previous => ({
    ...previous, [mode]: { ...previous[mode], ...values },
  }));
  const {
    purpose, overall, notes, scores, unrated, hours, latency, wakeUps, bedtime, waking,
    sleepStatus, restorative, sleepContext, confounders, clinicalNote, perceived,
    readings, activity, change, doseRef, additional, morningDose, effectSummary,
  } = draft;
  const finish = () => {
    setPending(null);
    setOpen(false);
    setDraftPatientId(null);
    setEditingEntry(null);
    setDrafts(emptyDrafts());
  };
  const day = toLocalInput(at).slice(0, 10);
  const originalFrame = editingEntry ? readFrame(editingEntry.sleep) : null;
  const originalClinical = object(object(editingEntry?.sleep).clinical);
  const capturedContext = Object.hasOwn(originalClinical, "context_at_creation")
    ? originalClinical.context_at_creation : originalClinical.unified;
  const capturedFrame = readFrame({ clinical: { unified: capturedContext } });
  const medications = (inventory.data?.medications ?? []).filter(m =>
    (m.status === "ativo" || Boolean(editingEntry && originalFrame?.meds.some(old => old.id === m.id)))
      && (!m.start_date || m.start_date <= day) && (!m.end_date || m.end_date >= day));
  const activePerceptions = Object.fromEntries(Object.entries(perceived).filter(([id]) => medications.some(m => m.id === id)));
  const patientChanged = open && (!draftPatientId || patient?.id !== draftPatientId || Boolean(patientId && patientId !== draftPatientId));
  const entryUnavailable = Boolean(open && editingEntry && !ws.checkins.some(c => c.id === editingEntry.id));
  const targets = patientTargets(ws, patient?.id ?? "");
  const currentQuestions = treatmentQuestions(medications, targets, ws.effects, mode);
  const { questions, legacyQuestionKeys } = checkinQuestionsForEdit(currentQuestions, editingEntry, mode);
  const shown = visibleCheckinQuestions(questions, mode, draft, new Set(targets.map(t => t.key)));
  const earlier = eligibleCheckinDoses(ws.doses, at);
  const referenceDose = mode === "livre" && purpose === "Pós-dose"
    ? earlier.find(d => d.id === doseRef) : undefined;
  const purposeKey = FREE_CHECKIN_PURPOSES.find(p => p.value === purpose)?.key ?? "estado_atual";
  const summary = summarizeCheckinForm(draft, questions, mode, includeSleep, medications);

  const interpret = async () => {
    setReading(true);
    try {
      const result = await interpretText({ data: { text: notes, knownSubstances: medications.map(m => m.medication_name) } });
      if (!result.ok) {
        patch({ readings: readLocalSymptoms(notes) });
        toast.info((result.error ?? "IA indisponível.") + " Leitura local por termos aplicada.");
        return;
      }
      const items = result.items.filter(i => i.kind === "symptom" && i.symptom?.trim()
        && i.evidence_span.trim() && notes.includes(i.evidence_span))
        .map(i => ({ quote: i.evidence_span, meaning: (i.negated ? "Negado" : i.uncertain ? "Incerto" : "Mencionado") + " · " + i.symptom }));
      patch({ readings: items });
      if (!items.length) toast.info("Nenhuma manifestação explícita identificada.");
    } catch {
      patch({ readings: readLocalSymptoms(notes) });
      toast.info("Leitura local por termos aplicada.");
    } finally {
      setReading(false);
    }
  };

  const save = async () => {
    if (saveLock.current || busy || reading) return;
    if (pending) {
      saveLock.current = true;
      setBusy(true);
      try {
        const active = await requireAccountPatient();
        if (active.id !== pending.patient) throw new Error("Reabra o prontuário original.");
        await patientMutate(() => assignCheckin(active.id, pending.id));
        finish();
        toast.success("Check-in vinculado.");
      } catch (error) {
        toast.error((error as Error).message);
      } finally {
        saveLock.current = false;
        setBusy(false);
      }
      return;
    }
    if (!draftPatientId || patientChanged) {
      toast.error("O prontuário ativo mudou. Feche e reabra o check-in para registrar no paciente correto.");
      return;
    }
    if (entryUnavailable) { toast.error("Este check-in não está disponível no prontuário ativo. Feche e reabra o registro."); return; }
    if (!Number.isFinite(Date.parse(at))) { toast.error("Informe quando esta observação ocorreu."); return; }
    if (Date.parse(at) > Date.now()) { toast.error("O horário observado não pode estar no futuro."); return; }
    if (mode === "livre" && purpose === "Pós-dose" && !referenceDose) {
      toast.error("Vincule uma administração registrada antes deste check-in.");
      return;
    }
    const parsed = Object.entries(scores).filter(([key, value]) =>
      value.trim() && questions.some(q => q.key === key)).map(([key, value]) => [key, checkinNumber(value)] as const);
    if (parsed.some(([, value]) => value === null || !Number.isFinite(value) || value < 0 || value > 100)) {
      toast.error("As escalas devem estar entre 0 e 100.");
      return;
    }
    const sleep = {
      hours: includeSleep ? checkinNumber(hours) : null,
      latencyMinutes: includeSleep ? checkinNumber(latency) : null,
      awakenings: includeSleep ? checkinNumber(wakeUps) : null,
    };
    if (Object.values(sleep).some(value => value !== null && (!Number.isFinite(value) || value < 0))
      || sleep.hours !== null && sleep.hours > 24
      || sleep.awakenings !== null && !Number.isInteger(sleep.awakenings)) {
      toast.error("Confira os dados de sono.");
      return;
    }
    if (inventory.isLoading || inventory.isError) { toast.error("A lista de tratamentos precisa ser carregada."); return; }
    if (!hasCheckinResponse({ ...draft, perceived: activePerceptions }, questions, mode, includeSleep)) {
      toast.error("Registre ao menos uma observação antes de salvar.");
      return;
    }
    saveLock.current = true;
    setBusy(true);
    try {
      const { id: activeId } = await requireAccountPatient();
      if (patientId && patientId !== activeId) throw new Error("O paciente informado não é o perfil ativo.");
      if (draftPatientId !== activeId || patient?.id !== activeId) throw new Error("O prontuário ativo mudou. Reabra o check-in.");
      if (editingEntry && !ws.checkins.some(c => c.id === editingEntry.id)) throw new Error("Este check-in não pertence ao prontuário ativo.");
      const previousReference = editingEntry ? draftFromCheckin(editingEntry).doseRef : "";
      const linkedDoseIds = [...new Set([...openingDoseIds, ...(editingEntry?.related_dose_ids ?? [])])]
        .filter(id => earlier.some(d => d.id === id) && (id !== previousReference || id === referenceDose?.id));
      const frame = checkinContext(ws, data, at, medications, questions, activePerceptions, readings,
        referenceDose ? [...new Set([...linkedDoseIds, referenceDose.id])] : linkedDoseIds,
        { kind: mode, purpose: mode === "basal" ? "Basal" : purpose });
      if (editingEntry) frame.limitations.push("Contexto recalculado durante a edição com o cadastro farmacológico e os tratamentos disponíveis; o contexto original foi preservado.");
      const user = await currentUser();
      const previousSleep = editingEntry ? object(editingEntry.sleep) : {}, previousClinical = object(previousSleep.clinical);
      const payload: Insert<"checkins"> = {
        user_id: user.id, at, kind: mode, overall: overall || "nao_avaliado", notes: notes.trim(),
        timezone: editingEntry?.at === at ? editingEntry.timezone : CLINICAL_ZONE, certainty: editingEntry?.certainty || "autorrelato",
        scores: { ...Object.fromEntries(Object.entries(editingEntry ? object(editingEntry.scores) : {}).filter(([, value]) => typeof value !== "number")), ...Object.fromEntries(parsed) } as Insert<"checkins">["scores"],
        sleep: {
          ...previousSleep, ...checkinSleepChanges(draft, includeSleep, editingEntry, mode),
          clinical: {
            ...previousClinical,
            ...(editingEntry ? { context_at_creation: capturedContext ?? null } : {}),
            form_version: 2, reference_dose_id: referenceDose?.id ?? null,
            purpose: mode === "basal" ? "Basal" : purpose,
            morning_dose_context: mode === "basal" ? morningDose : null,
            effect_summary: effectSummary.trim(),
            free_prompt: mode === "livre" ? purposeKey : null,
            activity: mode === "livre" ? activity.trim() : "",
            change: mode === "livre" ? change.trim() : "",
            summary,
            unrated: Object.fromEntries(Object.entries(unrated).filter(([key, value]) =>
              value && !scores[key]?.trim() && questions.some(q => q.key === key))),
            note: clinicalNote.trim(), unified: JSON.parse(JSON.stringify(frame)),
          },
        } as Insert<"checkins">["sleep"],
        dose_entry_id: referenceDose?.id ?? null,
        related_dose_ids: frame.exposures.map(d => d.id),
      };
      if (editingEntry) {
        const { user_id: _owner, ...changes } = payload;
        await mutate(() => updateRow("checkins", editingEntry.id, { ...changes, change_reason: "Correção de check-in e recálculo do contexto clínico" }, editingEntry.updated_at));
        finish(); toast.success("Check-in atualizado; análises recalculadas."); return;
      }
      const saved = await mutate(() => insertRow("checkins", payload));
      try {
        await patientMutate(() => assignCheckin(activeId, saved.id));
      } catch (error) {
        toast.error("Check-in salvo, porém não vinculado ao prontuário: " + (error as Error).message);
        setPending({ patient: activeId, id: saved.id });
        return;
      }
      toast.success(mode === "basal" ? "Check-in basal registrado." : "Check-in registrado.");
      finish();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      saveLock.current = false;
      setBusy(false);
    }
  };

  const sleepFields = <section className="space-y-4 rounded-2xl bg-primary/5 p-4" aria-label={mode === "basal" ? "Sono anterior ao despertar" : "Sono relacionado a este registro"}>
    <div className="flex items-center gap-2 text-sm font-medium"><Moon className="size-4 text-primary" aria-hidden="true"/>{mode === "basal" ? "Sono anterior ao despertar" : afterAdjustment ? "Como ficou o sono desde o ajuste?" : "Sono relacionado a este registro"}</div>
    <div className="grid gap-4 sm:grid-cols-[9rem_1fr]">
      <label className="text-xs font-medium">Horas dormidas
        <div className="mt-1 flex items-center gap-2"><Input aria-label="Horas dormidas" type="number" min="0" max="24" step=".25" inputMode="decimal" className="h-12 rounded-xl bg-background text-lg" placeholder="—" value={hours} onChange={e => patch({ hours: e.target.value })}/><span className="text-sm text-muted-foreground">h</span></div>
      </label>
      <div className="space-y-2"><p className="text-xs font-medium">Como foi o descanso?</p>
        <JournalChoices label="Como foi o descanso?" value={restorative} onChange={value => patch({ restorative: value })}
          options={[{ value: "sim", label: "Reparador" }, { value: "parcial", label: "Parcial" }, { value: "nao", label: "Não reparador" }]}/>
        {restorative !== "nao_avaliado" && <button type="button" className="text-xs text-muted-foreground underline underline-offset-4" onClick={() => patch({ restorative: "nao_avaliado" })}>Limpar avaliação do descanso</button>}
      </div>
    </div>
    <details className="space-y-3">
      <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Horários, despertares e outros detalhes do sono</summary>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label className="text-xs">Deitou-se às<Input type="time" value={bedtime} onChange={e => patch({ bedtime: e.target.value })}/></label>
        <label className="text-xs">Acordou às<Input type="time" value={waking} onChange={e => patch({ waking: e.target.value })}/></label>
        <label className="text-xs">Latência (min)<Input type="number" min="0" step="1" value={latency} onChange={e => patch({ latency: e.target.value })}/></label>
        <label className="text-xs">Despertares<Input type="number" min="0" step="1" value={wakeUps} onChange={e => patch({ wakeUps: e.target.value })}/></label>
        <label className="col-span-2 text-xs">Padrão de sono<select className={selectClass} value={sleepStatus} onChange={e => patch({ sleepStatus: e.target.value })}>
          <option value="nao_informado">Não informado</option><option value="regular">Dormiu habitualmente</option>
          <option value="parcial">Privação parcial</option><option value="total">Privação total</option>
          <option value="fragmentado">Sono fragmentado</option><option value="invertido">Ciclo invertido</option>
        </select></label>
      </div>
      <label className="block text-xs">Observações do sono<Textarea rows={2} value={sleepContext} onChange={e => patch({ sleepContext: e.target.value })}
        placeholder={afterAdjustment ? "O que mudou no descanso, para adormecer ou ao acordar?" : "Pesadelos, sonolência ao acordar, interrupções, ambiente…"}/></label>
    </details>
  </section>;

  return <Dialog open={open} onOpenChange={value => {
    if (saveLock.current || busy || reading) return;
    if (value && !pending) {
      const source = entry ? ws.checkins.find(c => c.id === entry.id) : null;
      if (entry && (!source || !patient || patientId && patientId !== patient.id)) {
        toast.error("Este check-in não pertence ao prontuário ativo.");
        return;
      }
      // Capture both content and revision once; cache refreshes cannot advance the CAS baseline.
      const snapshot = source ? structuredClone(source) : null;
      const openingMode = snapshot?.kind === "basal" ? "basal" : snapshot ? "livre" : initialMode;
      const requestedAt=initialAt??Date.now();
      if(!snapshot&&(!Number.isFinite(requestedAt)||requestedAt>Date.now())){
        toast.error("Escolha um horário de observação até o momento atual.");return;
      }
      const observedAt = snapshot?.at ?? new Date(requestedAt).toISOString();
      setOpeningDoseIds([...relatedDoseIds]);
      if(initialScale)setScale(initialScale);
      setAt(observedAt);
      setDraftPatientId(patient?.id ?? null);
      setEditingEntry(snapshot);
      setMode(openingMode);
      const next = emptyDrafts();
      next.livre.purpose = initialPurpose;
      if (snapshot) next[openingMode] = draftFromCheckin(snapshot);
      else next.livre.doseRef = eligibleCheckinDoses(ws.doses, observedAt).find(d => d.id === relatedDoseIds[0])?.id ?? "";
      setDrafts(next);
    }
    setOpen(value);
  }}>
    <DialogTrigger asChild>{trigger}</DialogTrigger>
    <DialogContent className="flex max-h-[94dvh] w-[calc(100%-1rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl p-0">
      <DialogHeader className="shrink-0 border-b border-border/70 bg-card/50 p-5 pr-12 text-left sm:px-6">
        <div className="mb-1 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.18em] text-primary">{mode === "basal" ? <Sunrise className="size-4" aria-hidden="true"/> : <Waves className="size-4" aria-hidden="true"/>}{editingEntry ? "Ajustar um registro" : "Um momento para se observar"}</div>
        <DialogTitle className="font-serif text-2xl font-medium leading-tight">{editingEntry ? "Editar · " : ""}{mode === "basal" ? "Check-in basal · ao acordar" : afterAdjustment ? "Check-in após ajuste" : "Check-in livre · durante o dia"}</DialogTitle>
        <DialogDescription className="text-xs leading-relaxed">{mode === "basal" ? "Como foi o despertar? Comece pelo que percebeu."
          : afterAdjustment ? "O que mudou no funcionamento, nos sintomas, no sono e nos efeitos percebidos?" : "Como está este momento? Uma resposta já pode ser suficiente."}</DialogDescription>
      </DialogHeader>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
      {pending ? <div role="status" className="rounded-2xl bg-primary/10 p-5 text-sm"><Check className="mb-2 size-6 text-primary" aria-hidden="true"/>O registro já foi salvo. Tente concluir o vínculo ao prontuário.</div>
        : patientChanged ? <p role="alert" className="rounded-2xl border p-4 text-sm">O prontuário ativo mudou. Feche e reabra o check-in para registrar no paciente correto. Este rascunho não foi transferido para outro paciente.</p>
          : entryUnavailable ? <p role="alert" className="rounded-2xl border p-4 text-sm">Este check-in não está disponível no prontuário ativo. Feche e reabra o registro.</p>
          : <fieldset disabled={busy || reading} className="min-w-0 space-y-5">
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" aria-label="Basal / despertar" aria-pressed={mode === "basal"} variant="outline" className={"h-auto min-h-16 justify-start rounded-2xl px-3 py-3 text-left " + (mode === "basal" ? "border-primary/60 bg-primary/10" : "bg-background") } onClick={() => setMode("basal")}>
            <Sunrise className="size-5 shrink-0 text-chart-2" aria-hidden="true"/><span><span className="block text-sm">Ao acordar</span><span className="block text-[10px] font-normal text-muted-foreground">Check-in basal</span></span>
          </Button>
          <Button type="button" aria-label="Livre / durante o dia" aria-pressed={mode === "livre"} variant="outline" className={"h-auto min-h-16 justify-start rounded-2xl px-3 py-3 text-left " + (mode === "livre" ? "border-primary/60 bg-primary/10" : "bg-background") } onClick={() => setMode("livre")}>
            <Waves className="size-5 shrink-0 text-primary" aria-hidden="true"/><span><span className="block text-sm">Durante o dia</span><span className="block text-[10px] font-normal text-muted-foreground">Check-in livre</span></span>
          </Button>
        </div>
        <details className="rounded-xl bg-muted/40 px-3 py-2.5">
          <summary className="cursor-pointer text-xs text-muted-foreground"><Clock3 className="mr-1.5 inline size-3.5" aria-hidden="true"/>{toLocalInput(at).replace("T", " · ")}<span className="ml-2 text-foreground">Alterar horário</span><span className="ml-1">· São Paulo</span></summary>
          <label className="mt-3 block text-xs">Quando ocorreu esta observação?<Input type="datetime-local" className="mt-1" value={toLocalInput(at)} max={toLocalInput(new Date().toISOString())}
            onChange={e => e.target.value && setAt(parseClinicalInput(e.target.value) ?? at)}/></label>
        </details>
        <MoodStatePicker label={mode === "basal" ? "Como você acordou?" : "Como você está agora?"} value={overall} onChange={value => patch({ overall: value })}/>
        {inventory.isLoading && <p role="status" className="text-xs text-muted-foreground">Carregando o contexto dos tratamentos…</p>}
        {inventory.isError && <div role="alert" className="space-y-2 rounded-2xl border p-3 text-xs"><p>Não foi possível carregar os tratamentos para relacionar este registro ao prontuário.</p><Button type="button" variant="outline" onClick={() => void inventory.refetch()}>Tentar carregar tratamentos</Button></div>}
        {editingEntry && <p className="rounded-xl bg-muted/50 p-3 text-xs leading-relaxed text-muted-foreground">A correção atualiza este check-in. O contexto farmacológico será recalculado; a captura original é preservada. Alterações feitas em outra edição serão sinalizadas antes de sobrescrever.</p>}
        {editingEntry && !includeSleep && <p className="text-xs text-muted-foreground">Os dados de sono já salvos serão mantidos nesta correção; este formulário não os edita.</p>}
        {mode === "basal" ? <>
          {includeSleep && sleepFields}
          <section className="space-y-3 rounded-2xl border border-border/70 p-4">
            <div className="flex items-center gap-2 text-sm font-medium"><Pill className="size-4 text-primary" aria-hidden="true"/>Já tomou alguma medicação ao acordar?</div>
            <label className="block text-xs text-muted-foreground">Em relação às medicações ao acordar, este registro foi feito
              <select className={selectClass} value={morningDose} onChange={e => patch({ morningDose: e.target.value })}>
                <option value="">Não informado</option><option>Antes da primeira tomada</option><option>Após uma tomada</option>
                <option value="Sem medicação prevista pela manhã">Sem medicação prevista ao acordar</option><option>Não lembro</option>
              </select>
            </label>
            {medications.length > 0 && <p className="text-xs text-muted-foreground">Tratamentos no período: {medications.map(m => m.medication_name).join(" · ")}</p>}
            <p className="text-[11px] leading-relaxed text-muted-foreground">O basal pode incluir efeitos de doses anteriores. A lista de tratamentos não confirma que uma dose foi tomada.</p>
          </section>
          <label className="block space-y-2 text-sm font-medium">Como foi o despertar? Outros sintomas ou observações
            <Textarea className="min-h-24 rounded-2xl border-border/70 bg-card/40 p-3 font-normal" rows={3} maxLength={4000} value={notes} onChange={e => patch({ notes: e.target.value, readings: [] })} placeholder="Como foi sair da cama? Há algo que você queira guardar deste começo de dia?"/>
          </label>
        </> : <section className="space-y-4" aria-label="Contexto do momento">
          <div className="space-y-2"><p className="text-xs font-semibold text-muted-foreground">O que você quer registrar?</p>
            <JournalChoices label="O que você quer registrar?" value={purpose} onChange={value => patch({ purpose: value })}
              options={FREE_CHECKIN_PURPOSES.map(item => ({ value: item.value, label: item.value === "Rápido" ? "Como estou" : item.value === "Avaliação periódica" ? "Revisar sintomas" : item.value === "Após ajuste" ? "Após ajuste" : item.value }))}/>
            {!FREE_CHECKIN_PURPOSES.some(item => item.value === purpose) && <p className="text-xs text-muted-foreground">Propósito do registro anterior: {purpose}</p>}
          </div>
          {purpose === "Pós-dose" && <label className="block rounded-2xl bg-primary/5 p-4 text-xs">Administração de referência
            <select className={selectClass} value={referenceDose?.id ?? ""} onChange={e => patch({ doseRef: e.target.value })}>
              <option value="">Escolher uma tomada registrada</option>{earlier.map(dose => <option key={dose.id} value={dose.id}>{dose.substance_name} · {toLocalInput(dose.at).replace("T", " ")} · {dose.is_unknown_dose ? "dose desconhecida" : dose.amount + " " + dose.unit}</option>)}
            </select>
            <span className="mt-2 block text-muted-foreground">Vincula um registro existente; não cria outra administração.</span>
            {doseRef && !referenceDose && <span role="alert" className="mt-2 block">A referência anterior está indisponível ou ocorreu depois deste momento. Escolha uma tomada deste prontuário ou altere o objetivo do check-in para retirar a referência.</span>}
          </label>}
          {afterAdjustment && <p className="rounded-xl bg-primary/5 p-3 text-xs leading-relaxed text-muted-foreground">Compare com o período anterior ao ajuste, se conseguir. Uma mudança percebida não identifica sozinha sua causa.</p>}
          <label className="block space-y-2 text-sm font-medium">{purpose === "Acontecimento" ? "O que aconteceu e como você se sentiu?" : afterAdjustment ? "O que mudou nos sintomas desde o ajuste?" : purpose === "Efeito ou incômodo" || purpose === "Pós-dose" ? "O que percebeu, quando começou e quanto interferiu?" : "O que mudou desde antes? (se houve mudança)"}
            <Textarea className="min-h-24 rounded-2xl border-border/70 bg-card/40 p-3 font-normal" rows={3} maxLength={2000} value={change} onChange={e => patch({ change: e.target.value })} placeholder={purpose === "Acontecimento" ? "Conte o acontecimento e como ele repercutiu." : "Melhora, dificuldade, algo novo ou nenhuma mudança percebida. Use suas palavras."}/>
          </label>
          <label className="block space-y-2 text-xs font-medium">{afterAdjustment ? "Qual tarefa concreta ficou mais fácil ou difícil desde o ajuste?" : "O que estava fazendo e como isso foi afetado?"}
            <Input className="h-11 rounded-xl" value={activity} maxLength={1000} onChange={e => patch({ activity: e.target.value })} placeholder="Começar uma tarefa, conversar, trabalhar, descansar…"/>
          </label>
        </section>}

        <label className="block space-y-2 text-xs font-medium">{mode === "basal" ? "Resumo dos efeitos da noite e ao acordar" : afterAdjustment ? "Efeitos ou incômodos novos desde o ajuste" : "Algum efeito que queira resumir em uma frase?"}
          <Textarea className="rounded-2xl border-border/70 bg-card/40 p-3 font-normal" rows={2} maxLength={2000} value={effectSummary} onChange={e => patch({ effectSummary: e.target.value })}
            placeholder={mode === "basal" ? "Benefícios, incômodos ou efeitos que persistiram após a noite." : "Opcional: o que sentiu, quando apareceu e quanto interferiu."}/>
        </label>
        {mode === "livre" && includeSleep && <JournalDetails title="Adicionar informações de sono (opcional)" description={afterAdjustment ? "Confira o descanso e o despertar desde o ajuste." : "Se o sono ajuda a explicar este momento."} icon={<Moon className="size-4"/>} open={afterAdjustment ? true : undefined}>{sleepFields}</JournalDetails>}
        <div className="flex items-center gap-3 pt-1"><span className="h-px flex-1 bg-border"/><span className="text-[10px] font-semibold uppercase tracking-[.15em] text-muted-foreground">Se quiser, vá além</span><span className="h-px flex-1 bg-border"/></div>
        <JournalDetails title={mode === "basal" ? "Panorama ao despertar" : "Sintomas e funcionamento"} description="Pontuações opcionais, sem respostas presumidas." icon={<SlidersHorizontal className="size-4"/>} open={editingEntry ? true : undefined}>
          <JournalScaleToggle value={scale} onChange={setScale}/>
          <p className="text-xs text-muted-foreground">{mode === "basal" ? "Avalie os sintomas uma vez, mesmo quando fazem parte de vários tratamentos." : "Escolha o que observou neste momento. Você pode acrescentar outros itens."}</p>
          <div className="grid gap-3 sm:grid-cols-2">{shown.map(question => <section key={question.key} className="space-y-3 rounded-2xl border border-border/70 bg-background/50 p-3">
            <div><h3 className="text-sm font-medium">{question.label}</h3><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{question.question}</p></div>
            <JournalScoreInput label={question.label} scale={scale} value={scores[question.key] ?? ""} disabled={!!unrated[question.key]} onChange={value => patch({ scores: { ...scores, [question.key]: value } })}/>
            <p className="text-[10px] leading-relaxed text-muted-foreground">0 = {legacyQuestionKeys.has(question.key) ? "menor valor da escala original" : question.direction === "up" ? "capacidade mínima" : "ausente"} · {scale === "10" ? "10" : "100"} = {legacyQuestionKeys.has(question.key) ? "maior valor da escala original" : question.direction === "up" ? "capacidade máxima" : "intensidade máxima"}</p>
            <select className="min-h-9 w-full rounded-lg border border-input bg-background px-2 text-xs" aria-label={"Situação de " + question.label} value={unrated[question.key] ?? ""} onChange={e => patch({ unrated: { ...unrated, [question.key]: e.target.value }, ...(e.target.value ? { scores: { ...scores, [question.key]: "" } } : {}) })}>
              <option value="">Informar pontuação</option><option>Não avaliado</option><option>Não se aplica</option><option>Não sei</option>
            </select>
            {mode === "basal" && <p className="text-[10px] text-muted-foreground">{[...new Set([...question.targets, ...question.monitor, ...question.adverse])].map(id => medications.find(m => m.id === id)?.medication_name).filter(Boolean).join(" · ")}</p>}
          </section>)}</div>
          {(shown.length < questions.length || additional) && <Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal rounded-xl" onClick={() => patch({ additional: !additional })}>{additional ? "Voltar à avaliação breve" : "Revisar todos os sintomas e efeitos (" + questions.length + ")"}</Button>}
        </JournalDetails>
        {mode === "livre" && <JournalDetails title="Seu relato, com suas palavras" description="Um espaço livre para guardar o que importa." icon={<BookOpen className="size-4"/>} open={notes.trim() ? true : undefined}>
          <label className="block space-y-2 text-xs">Algo mais que queira registrar?<Textarea className="rounded-xl" rows={4} maxLength={4000} value={notes} onChange={e => patch({ notes: e.target.value, readings: [] })} placeholder="Não precisa organizar tudo. Comece por onde fizer sentido."/></label>
        </JournalDetails>}
        <JournalDetails title="Contexto e outros detalhes (opcional)" description="O que estava acontecendo ao redor deste momento." icon={<MessageCircle className="size-4"/>}>
          <label className="block space-y-2 text-xs">O que mais pode ter influenciado este momento?<Textarea className="rounded-xl" rows={2} maxLength={2000} value={confounders} onChange={e => patch({ confounders: e.target.value })} placeholder="Estresse, alimentação, cafeína, sono, outras exposições, acontecimentos…"/></label>
          <label className="block space-y-2 text-xs">Observação clínica livre<Textarea className="rounded-xl" rows={2} maxLength={2000} value={clinicalNote} onChange={e => patch({ clinicalNote: e.target.value })}/></label>
        </JournalDetails>
        <JournalDetails title={"Avaliar tratamentos e efeitos percebidos (" + medications.length + ")"} description="Percepções sobre cada tratamento, se quiser detalhar." icon={<Pill className="size-4"/>}>
          <p className="text-xs text-muted-foreground">Descreva sua percepção se quiser. Avaliar um medicamento não registra uma tomada nem confirma a causa de um efeito.</p>
          {inventory.isLoading && <p className="text-xs">Carregando tratamentos…</p>}{inventory.isError && <Button type="button" variant="outline" onClick={() => void inventory.refetch()}>Recarregar tratamentos</Button>}
          {!inventory.isLoading && !inventory.isError && medications.length === 0 && <p className="text-xs text-muted-foreground">Nenhum tratamento ativo cadastrado para esta data.</p>}
          {medications.map(medication => <label key={medication.id} className="block space-y-2 rounded-xl bg-muted/40 p-3 text-xs"><span><strong>{medication.medication_name}</strong> · {[medication.formulation, medication.prescribed_dose].filter(Boolean).join(" · ")}</span>
            <Input className="rounded-xl" aria-label={"Percepção sobre " + medication.medication_name} maxLength={1000} placeholder={mode === "basal" ? "Como percebeu o tratamento na noite ou ao despertar?" : "Benefício, incômodo ou mudança percebida neste momento?"} value={perceived[medication.id] ?? ""} onChange={e => patch({ perceived: { ...perceived, [medication.id]: e.target.value } })}/>
          </label>)}
        </JournalDetails>
        {notes.trim() && <JournalDetails title="Revisar manifestações do relato (opcional)" description="Solicite a leitura apenas se ela for útil." icon={<BookOpen className="size-4"/>}>
          <Button type="button" variant="outline" disabled={reading} onClick={() => void interpret()}>Interpretar manifestações do relato</Button>
          {readings.map((item, index) => <div key={index} className="text-xs">{item.meaning} · “{item.quote}” <Button type="button" size="sm" variant="ghost" onClick={() => patch({ readings: readings.filter((_, i) => i !== index) })}>Remover interpretação</Button></div>)}
        </JournalDetails>}
        {editingEntry && capturedContext != null && <JournalDetails title="Contexto capturado originalmente" description="Confira a informação preservada antes desta correção." icon={<Clock3 className="size-4"/>}>
          {capturedFrame ? <div className="space-y-2 text-xs">
            {capturedFrame.context && <p>{capturedFrame.context.kind === "basal" ? "Basal" : "Livre"} · {capturedFrame.context.purpose} · {toLocalInput(capturedFrame.context.observedAt).replace("T", " ")}</p>}
            {capturedFrame.meds.map(med => <div key={med.id}><p className="font-medium">{med.name} · {med.regimen}</p>{capturedFrame.attributions[med.id] && <p>Percepção registrada: {capturedFrame.attributions[med.id]}</p>}</div>)}
            {capturedFrame.exposures.map(dose => <p key={dose.id}>{dose.name} · {dose.dose} · {toLocalInput(dose.at).replace("T", " ")}<br/>{dose.pk} · {dose.pd}</p>)}
            {capturedFrame.interactions.map((text, index) => <p key={index}>{text}</p>)}{capturedFrame.limitations.map((text, index) => <p className="text-muted-foreground" key={index}>{text}</p>)}
          </div> : <p className="text-xs text-muted-foreground">A captura histórica foi preservada, mas não tem formato compatível com esta visualização.</p>}
          <p className="text-xs text-muted-foreground">Esta captura permite conferir o que estava disponível no registro original; a análise atual usa as informações disponíveis nesta correção.</p>
        </JournalDetails>}
        {summary && <JournalDetails title="Revisar antes de salvar" description="Uma leitura das respostas que você escolheu registrar." icon={<Check className="size-4"/>}>
          <section aria-label="Resumo do check-in"><h3 className="mb-2 text-sm font-semibold">Resumo das suas respostas</h3><p className="whitespace-pre-wrap text-xs leading-relaxed">{summary}</p><p className="mt-2 text-[10px] text-muted-foreground">As pontuações deste resumo usam a escala original 0–100.</p></section>
        </JournalDetails>}
        {openingDoseIds.length > 0 && <p className="text-xs text-muted-foreground">Vínculo com {openingDoseIds.length} administração(ões). Proximidade temporal não prova causalidade.</p>}
      </fieldset>}
      </div>
      <DialogFooter className="shrink-0 flex-row items-center justify-between gap-3 border-t border-border/70 bg-card/70 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
        <Button type="button" variant="ghost" className="rounded-xl" disabled={busy || reading} onClick={() => setOpen(false)}>Cancelar</Button>
        <Button className="min-h-11 rounded-xl px-4" disabled={busy || reading || (!pending && (patientChanged || entryUnavailable)) || inventory.isLoading || inventory.isError} onClick={() => void save()}>
          {pending ? "Concluir vínculo" : busy ? "Salvando…" : editingEntry ? "Salvar correção do check-in" : "Salvar check-in"}<ChevronRight className="size-4 shrink-0" aria-hidden="true"/>
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
