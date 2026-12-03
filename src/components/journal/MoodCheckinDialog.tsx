import { useServerFn } from "@tanstack/react-start";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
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
import { fromLocalInput, toLocalInput, localTimeZone } from "@/lib/format";
import {
  checkinNumber, emptyCheckinDraft, draftFromCheckin, FREE_CHECKIN_PURPOSES, hasCheckinResponse,
  checkinQuestionsForEdit, checkinSleepChanges, eligibleCheckinDoses,
  summarizeCheckinForm, visibleCheckinQuestions, type CheckinDraft, type CheckinMode,
} from "./checkin-form";

const selectClass = "mt-1 h-10 w-full rounded border border-input bg-background px-2";
const emptyDrafts = (): Record<CheckinMode, CheckinDraft> => ({
  basal: emptyCheckinDraft(), livre: emptyCheckinDraft(),
});

export function MoodCheckinDialog({
  trigger, relatedDoseIds = [], patientId, includeSleep = true, initialMode = "livre", entry,
}: {
  trigger: ReactNode; relatedDoseIds?: string[]; patientId?: string;
  includeSleep?: boolean; initialMode?: CheckinMode;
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
  const [at, setAt] = useState(new Date().toISOString());
  // Switching the kind must never silently submit answers from the other form.
  const [drafts, setDrafts] = useState(emptyDrafts);
  const [reading, setReading] = useState(false), [busy, setBusy] = useState(false);
  const saveLock = useRef(false);
  const [pending, setPending] = useState<{ patient: string; id: string } | null>(null);
  const draft = drafts[mode];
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
      const linkedDoseIds = [...new Set([...relatedDoseIds, ...(editingEntry?.related_dose_ids ?? [])])]
        .filter(id => earlier.some(d => d.id === id) && (id !== previousReference || id === referenceDose?.id));
      const frame = checkinContext(ws, data, at, medications, questions, activePerceptions, readings,
        referenceDose ? [...new Set([...linkedDoseIds, referenceDose.id])] : linkedDoseIds,
        { kind: mode, purpose: mode === "basal" ? "Basal" : purpose });
      if (editingEntry) frame.limitations.push("Contexto recalculado durante a edição com o cadastro farmacológico e os tratamentos disponíveis; o contexto original foi preservado.");
      const user = await currentUser();
      const previousSleep = editingEntry ? object(editingEntry.sleep) : {}, previousClinical = object(previousSleep.clinical);
      const payload: Insert<"checkins"> = {
        user_id: user.id, at, kind: mode, overall: overall || "nao_avaliado", notes: notes.trim(),
        timezone: editingEntry?.at === at ? editingEntry.timezone : localTimeZone(), certainty: editingEntry?.certainty || "autorrelato",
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

  const sleepFields = <fieldset className="space-y-3 rounded-lg border p-3">
    <legend className="px-1 text-sm font-semibold">{mode === "basal" ? "Sono anterior ao despertar" : "Sono relacionado a este registro"}</legend>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-xs">Horas dormidas<Input type="number" min="0" max="24" step=".25" value={hours} onChange={e => patch({ hours: e.target.value })}/></label>
      <label className="text-xs">Como foi o descanso?<select className={selectClass} value={restorative} onChange={e => patch({ restorative: e.target.value })}>
        <option value="nao_avaliado">Não avaliado</option><option value="sim">Reparador</option>
        <option value="parcial">Parcialmente reparador</option><option value="nao">Não reparador</option>
      </select></label>
    </div>
    <details className="space-y-3">
      <summary className="cursor-pointer text-xs font-medium">Horários, despertares e outros detalhes do sono</summary>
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
        placeholder="Pesadelos, sonolência ao acordar, interrupções, ambiente…"/></label>
    </details>
  </fieldset>;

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
      const observedAt = snapshot?.at ?? new Date().toISOString();
      setAt(observedAt);
      setDraftPatientId(patient?.id ?? null);
      setEditingEntry(snapshot);
      setMode(openingMode);
      const next = emptyDrafts();
      if (snapshot) next[openingMode] = draftFromCheckin(snapshot);
      else next.livre.doseRef = eligibleCheckinDoses(ws.doses, observedAt).find(d => d.id === relatedDoseIds[0])?.id ?? "";
      setDrafts(next);
    }
    setOpen(value);
  }}>
    <DialogTrigger asChild>{trigger}</DialogTrigger>
    <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{editingEntry ? "Editar · " : ""}{mode === "basal" ? "Check-in basal · ao acordar" : "Check-in livre · durante o dia"}</DialogTitle>
        <DialogDescription>{mode === "basal"
          ? "Registre como acordou, seu descanso e o contexto do tratamento."
          : "Um registro breve do momento, do que mudou ou de algo que aconteceu."}</DialogDescription>
      </DialogHeader>
      {pending ? <p role="status">O registro já foi salvo. Tente concluir o vínculo ao prontuário.</p>
        : patientChanged ? <p role="alert">O prontuário ativo mudou. Feche e reabra o check-in para registrar no paciente correto. Este rascunho não foi transferido para outro paciente.</p>
          : entryUnavailable ? <p role="alert">Este check-in não está disponível no prontuário ativo. Feche e reabra o registro.</p>
          : <fieldset disabled={busy || reading} className="min-w-0 space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button type="button" aria-pressed={mode === "basal"} variant={mode === "basal" ? "default" : "outline"} onClick={() => setMode("basal")}>Basal / despertar</Button>
          <Button type="button" aria-pressed={mode === "livre"} variant={mode === "livre" ? "default" : "outline"} onClick={() => setMode("livre")}>Livre / durante o dia</Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Quando ocorreu esta observação?<Input type="datetime-local" className="mt-1" value={toLocalInput(at)}
            max={toLocalInput(new Date().toISOString())}
            onChange={e => e.target.value && setAt(fromLocalInput(e.target.value))}/></label>
          <label className="text-sm">{mode === "basal" ? "Como você acordou?" : "Como você está agora?"}
            <select className={selectClass} value={overall} onChange={e => patch({ overall: e.target.value })}>
              <option value="">Não avaliado</option><option value="bem">Bem</option><option value="regular">Regular</option>
              <option value="mal">Mal</option><option value="muito_mal">Muito mal</option>
            </select>
          </label>
        </div>
        {inventory.isLoading && <p role="status" className="text-xs text-muted-foreground">Carregando o contexto dos tratamentos…</p>}
        {inventory.isError && <div role="alert" className="space-y-2 rounded-lg border p-3 text-xs">
          <p>Não foi possível carregar os tratamentos para relacionar este registro ao prontuário.</p>
          <Button type="button" variant="outline" onClick={() => void inventory.refetch()}>Tentar carregar tratamentos</Button>
        </div>}
        <p className="text-xs text-muted-foreground">Responda o que observou. Um campo em branco continua sem avaliação; zero é uma resposta válida.</p>
        {editingEntry && <p className="rounded border p-2 text-xs text-muted-foreground">A correção atualiza este check-in. O contexto farmacológico será recalculado; a captura original é preservada. Alterações feitas em outra edição serão sinalizadas antes de sobrescrever.</p>}
        {editingEntry && !includeSleep && <p className="text-xs text-muted-foreground">Os dados de sono já salvos serão mantidos nesta correção; este formulário não os edita.</p>}
        {editingEntry && capturedContext != null && <details className="space-y-2 rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">Contexto capturado originalmente</summary>
          {capturedFrame ? <div className="space-y-2 text-xs">
            {capturedFrame.context && <p>{capturedFrame.context.kind === "basal" ? "Basal" : "Livre"} · {capturedFrame.context.purpose} · {toLocalInput(capturedFrame.context.observedAt).replace("T", " ")}</p>}
            {capturedFrame.meds.map(med => <div key={med.id}>
              <p className="font-medium">{med.name} · {med.regimen}</p>
              {capturedFrame.attributions[med.id] && <p>Percepção registrada: {capturedFrame.attributions[med.id]}</p>}
            </div>)}
            {capturedFrame.exposures.map(dose => <p key={dose.id}>{dose.name} · {dose.dose} · {toLocalInput(dose.at).replace("T", " ")}<br/>{dose.pk} · {dose.pd}</p>)}
            {capturedFrame.interactions.map((text, index) => <p key={index}>{text}</p>)}
            {capturedFrame.limitations.map((text, index) => <p className="text-muted-foreground" key={index}>{text}</p>)}
          </div> : <p className="text-xs text-muted-foreground">A captura histórica foi preservada, mas não tem formato compatível com esta visualização.</p>}
          <p className="text-xs text-muted-foreground">Esta captura permite conferir o que estava disponível no registro original; a análise atual usa as informações disponíveis nesta correção.</p>
        </details>}
        {mode === "basal" ? <>
          {includeSleep && sleepFields}
          <div className="space-y-2 rounded-lg bg-muted/40 p-3 text-xs">
            <p className="font-medium">Tratamento no contexto do despertar</p>
            {medications.length > 0
              ? <p>{medications.map(m => m.medication_name).join(" · ")}</p>
              : !inventory.isLoading && !inventory.isError && <p className="text-muted-foreground">Nenhum tratamento ativo cadastrado para esta data.</p>}
            <label className="block">Em relação às medicações ao acordar, este registro foi feito
              <select className={selectClass} value={morningDose} onChange={e => patch({ morningDose: e.target.value })}>
                <option value="">Não informado</option>
                <option>Antes da primeira tomada</option><option>Após uma tomada</option>
                <option value="Sem medicação prevista pela manhã">Sem medicação prevista ao acordar</option><option>Não lembro</option>
              </select>
            </label>
            <p className="text-muted-foreground">O basal pode incluir efeitos de doses anteriores. A lista de tratamentos não confirma que uma dose foi tomada.</p>
          </div>
        </> : <section className="space-y-3 rounded-lg border p-3" aria-label="Contexto do momento">
          <label className="block text-sm">O que você quer registrar?<select className={selectClass} value={purpose} onChange={e => patch({ purpose: e.target.value })}>
            {!FREE_CHECKIN_PURPOSES.some(item => item.value === purpose) && <option value={purpose}>{purpose} (registro anterior)</option>}
            {FREE_CHECKIN_PURPOSES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select></label>
          {purpose === "Pós-dose" && <label className="block text-xs">Administração de referência
            <select className={selectClass} value={referenceDose?.id ?? ""} onChange={e => patch({ doseRef: e.target.value })}>
              <option value="">Escolher uma tomada registrada</option>
              {earlier.map(dose => <option key={dose.id} value={dose.id}>
                {dose.substance_name} · {toLocalInput(dose.at).replace("T", " ")} · {dose.is_unknown_dose ? "dose desconhecida" : dose.amount + " " + dose.unit}
              </option>)}
            </select>
            <span className="mt-1 block text-muted-foreground">Vincula um registro existente; não cria outra administração.</span>
            {doseRef && !referenceDose && <span role="alert" className="mt-1 block">A referência anterior está indisponível ou ocorreu depois deste momento. Escolha uma tomada deste prontuário ou altere o objetivo do check-in para retirar a referência.</span>}
          </label>}
          <label className="block text-xs">O que estava fazendo e como isso foi afetado?
            <Input value={activity} maxLength={1000} onChange={e => patch({ activity: e.target.value })} placeholder="Trabalhando, descansando, tentando começar uma tarefa…"/>
          </label>
          <label className="block text-xs">{purpose === "Acontecimento" ? "O que aconteceu e como você se sentiu?"
            : purpose === "Efeito ou incômodo" || purpose === "Pós-dose" ? "O que percebeu, quando começou e quanto interferiu?"
              : "O que mudou desde antes? (se houve mudança)"}
            <Textarea rows={2} maxLength={2000} value={change} onChange={e => patch({ change: e.target.value })}
              placeholder={purpose === "Acontecimento" ? "Descreva o acontecimento e o impacto percebido." : "Melhora, piora, sintoma novo ou nenhuma mudança percebida."}/>
          </label>
        </section>}

        <fieldset className="space-y-2 rounded-lg border p-3">
          <legend className="px-1 text-sm font-semibold">{mode === "basal" ? "Panorama ao despertar" : "Seu estado neste momento"} · 0–100</legend>
          <p className="text-xs text-muted-foreground">{mode === "basal"
            ? "Avalie os sintomas uma vez, mesmo quando fazem parte de vários tratamentos."
            : "Poucos itens para acompanhar o momento. Abra a avaliação completa se quiser detalhar."}</p>
          {shown.map(question => <div key={question.key} className="flex flex-wrap items-start justify-between gap-3 border-b py-2 text-xs">
            <div className="min-w-0 flex-1">
              <strong>{question.label}</strong>
              <p>{question.question}</p>
              <p className="mt-1 text-muted-foreground">0 = {legacyQuestionKeys.has(question.key) ? "menor valor da escala original" : question.direction === "up" ? "capacidade mínima" : "ausente"} · 100 = {legacyQuestionKeys.has(question.key) ? "maior valor da escala original" : question.direction === "up" ? "capacidade máxima" : "intensidade máxima"}</p>
              {mode === "basal" && <p className="text-muted-foreground">
                {[...new Set([...question.targets, ...question.monitor, ...question.adverse])].map(id => medications.find(m => m.id === id)?.medication_name).filter(Boolean).join(" · ")}
              </p>}
            </div>
            <div className="w-36 space-y-1">
              <select className="w-full rounded border border-input bg-background p-1" aria-label={"Situação de " + question.label}
                value={unrated[question.key] ?? ""} onChange={e => patch({
                  unrated: { ...unrated, [question.key]: e.target.value },
                  ...(e.target.value ? { scores: { ...scores, [question.key]: "" } } : {}),
                })}>
                <option value="">Informar pontuação</option><option>Não avaliado</option><option>Não se aplica</option><option>Não sei</option>
              </select>
              <Input disabled={!!unrated[question.key]} aria-label={question.label} type="number" min="0" max="100" placeholder="—"
                value={scores[question.key] ?? ""} onChange={e => patch({ scores: { ...scores, [question.key]: e.target.value } })}/>
            </div>
          </div>)}
          {(shown.length < questions.length || additional) && <Button type="button" variant="outline" className="h-auto whitespace-normal" onClick={() => patch({ additional: !additional })}>
            {additional ? "Voltar à avaliação breve" : "Revisar todos os sintomas e efeitos (" + questions.length + ")"}
          </Button>}
        </fieldset>

        <label className="block text-sm">{mode === "basal" ? "Resumo dos efeitos da noite e ao acordar" : "Algum efeito que queira resumir em uma frase?"}
          <Textarea rows={mode === "basal" ? 2 : 1} maxLength={2000} value={effectSummary} onChange={e => patch({ effectSummary: e.target.value })}
            placeholder={mode === "basal" ? "Benefícios, incômodos ou efeitos que persistiram após a noite." : "Opcional: descreva o que percebeu neste momento."}/>
        </label>
        <label className="block text-sm">{mode === "basal" ? "Como foi o despertar? Outros sintomas ou observações" : "Algo mais que queira registrar?"}
          <Textarea rows={mode === "basal" ? 3 : 2} maxLength={4000} value={notes}
            onChange={e => patch({ notes: e.target.value, readings: [] })}
            placeholder={mode === "basal" ? "Descreva como acordou e como foi sair da cama." : "Relato livre; deixe em branco se o registro já estiver completo."}/>
        </label>
        {mode === "livre" && includeSleep && <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">Adicionar informações de sono (opcional)</summary>
          <div className="mt-3">{sleepFields}</div>
        </details>}
        <details className="space-y-3 rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">Contexto e outros detalhes (opcional)</summary>
          <label className="block text-xs">O que mais pode ter influenciado este momento?<Textarea rows={2} maxLength={2000}
            value={confounders} onChange={e => patch({ confounders: e.target.value })}
            placeholder="Estresse, alimentação, cafeína, sono, outras exposições, acontecimentos…"/></label>
          <label className="block text-xs">Observação clínica livre<Textarea rows={2} maxLength={2000} value={clinicalNote} onChange={e => patch({ clinicalNote: e.target.value })}/></label>
        </details>
        <details className="space-y-3 rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">Avaliar tratamentos e efeitos percebidos ({medications.length})</summary>
          <p className="text-xs text-muted-foreground">Descreva sua percepção se quiser. Avaliar um medicamento não registra uma tomada nem confirma a causa de um efeito.</p>
          {inventory.isLoading && <p className="text-xs">Carregando tratamentos…</p>}
          {inventory.isError && <Button type="button" variant="outline" onClick={() => void inventory.refetch()}>Recarregar tratamentos</Button>}
          {!inventory.isLoading && !inventory.isError && medications.length === 0 && <p className="text-xs text-muted-foreground">Nenhum tratamento ativo cadastrado para esta data.</p>}
          {medications.map(medication => <label key={medication.id} className="block text-xs">
            <strong>{medication.medication_name}</strong> · {[medication.formulation, medication.prescribed_dose].filter(Boolean).join(" · ")}
            <Input aria-label={"Percepção sobre " + medication.medication_name} maxLength={1000}
              placeholder={mode === "basal" ? "Como percebeu o tratamento na noite ou ao despertar?" : "Benefício, incômodo ou mudança percebida neste momento?"}
              value={perceived[medication.id] ?? ""} onChange={e => patch({ perceived: { ...perceived, [medication.id]: e.target.value } })}/>
          </label>)}
        </details>
        {notes.trim() && <details className="space-y-2 rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">Revisar manifestações do relato (opcional)</summary>
          <Button type="button" variant="outline" disabled={reading} onClick={() => void interpret()}>Interpretar manifestações do relato</Button>
          {readings.map((item, index) => <div key={index} className="text-xs">
            {item.meaning} · “{item.quote}” <Button type="button" size="sm" variant="ghost"
              onClick={() => patch({ readings: readings.filter((_, i) => i !== index) })}>Remover interpretação</Button>
          </div>)}
        </details>}
        {summary && <section className="space-y-2 rounded-lg bg-muted/40 p-3" aria-label="Resumo do check-in">
          <h3 className="text-sm font-semibold">Resumo das suas respostas</h3>
          <p className="whitespace-pre-wrap text-xs">{summary}</p>
        </section>}
        {relatedDoseIds.length > 0 && <p className="text-xs text-muted-foreground">Vínculo com {relatedDoseIds.length} administração(ões). Proximidade temporal não prova causalidade.</p>}
      </fieldset>}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy || reading} onClick={() => setOpen(false)}>Cancelar</Button>
        <Button disabled={busy || reading || (!pending && (patientChanged || entryUnavailable)) || inventory.isLoading || inventory.isError} onClick={() => void save()}>
          {pending ? "Concluir vínculo" : busy ? "Salvando…" : editingEntry ? "Salvar correção do check-in" : "Salvar check-in"}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
