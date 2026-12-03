import { useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DoseDialog } from "@/components/doses/DoseDialog";
import { updateRow, type Workspace } from "@/lib/db/workspace";
import { requireAccountPatient } from "@/lib/db/account-patient";
import { medicationStockTotal, useMedicationInventoryMutate, type InventoryLot, type InventoryMovement, type PatientMedication } from "@/lib/db/medication-inventory";
import { analyzeTreatmentExposure, withTreatmentSelection, type TreatmentDay } from "@/lib/engine/treatment-exposure";
import { MedicationOrderEditor } from "./MedicationOrderEditor";
import { MedicationGoals } from "./MedicationGoals";

const number = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const date = (value: string) => new Date(value + "T12:00:00").toLocaleDateString("pt-BR");
const statusLabels: Record<string, string> = { ativo: "Ativo", pausado: "Pausado", encerrado: "Encerrado" };
function dayLabel(day: TreatmentDay, today: boolean) {
  if (day.status === "not_scheduled") return "Uso SOS · sem meta diária";
  if (day.complete === true) return day.findings.length ? "Quantidade e número completos · revisar detalhes" : "Registro completo";
  if (day.expected === null || day.complete === null) return "Comparação de esquema indisponível";
  if (!day.recorded) return today ? "Dia em andamento" : "Sem registros";
  return day.extra ? "Registros além do previsto" : today ? "Registro parcial · dia em andamento" : "Cobertura documental parcial";
}

export function TreatmentMedicationCard({
  medication: m, medications, patientId, ws, diagnoses, lots, movements, editing, anotherEditing,
  onEdit, closeEditor, onAddLot, onGoalsEditingChange,
}: {
  medication: PatientMedication; medications: PatientMedication[]; patientId: string; ws: Workspace; diagnoses: string[];
  lots: InventoryLot[]; movements: InventoryMovement[]; editing: boolean; anotherEditing: boolean;
  onEdit: () => void; closeEditor: () => void; onAddLot: () => void; onGoalsEditingChange?: (editing: boolean) => void;
}) {
  const run = useMedicationInventoryMutate(patientId);
  const [savingStatus, setSavingStatus] = useState(false);
  const [editingGoals, setEditingGoals] = useState(false);
  const statusLock = useRef(false);
  const analysis = useMemo(() => analyzeTreatmentExposure(m, ws.doses, medications, {
    patientId, formulations: ws.formulations, now: new Date(), days: 14,
  }), [m, ws.doses, medications, patientId, ws.formulations]);
  const r = m.regimen ?? {};
  const today = analysis.days[0];
  const canCompare = analysis.days.some(day => day.complete !== null);
  const isSos = r.scheduleType === "as_needed";
  const plannedTimes = Array.isArray(r.scheduledTimes) && r.scheduledTimes.length ? r.scheduledTimes.join(", ") : r.time;
  const balances = medicationStockTotal(m.id, lots, movements);
  const relevantMatches = analysis.matches.filter(match => match.medicationId === m.id
    || (match.status !== "matched" && match.status !== "excluded" && match.candidateIds.includes(m.id)));
  const recent = relevantMatches.map(match => ({ match, dose: ws.doses.find(dose => dose.id === match.doseId) }))
    .filter((item): item is { match: typeof relevantMatches[number]; dose: Workspace["doses"][number] } => Boolean(item.dose))
    .sort((a, b) => Date.parse(b.dose.at) - Date.parse(a.dose.at));
  const timeForFinding = (ids: string[]) => Math.max(0, ...ids.map(id => Date.parse(ws.doses.find(dose => dose.id === id)?.at ?? "") || 0));
  const findings = [...analysis.findings].sort((a, b) => timeForFinding(b.doseIds) - timeForFinding(a.doseIds));
  const ambiguities = recent.filter(item => item.match.status === "ambiguous" || item.match.status === "unmatched");
  const formCandidates = ws.formulations.filter(form => form.substance_id === m.substance_id && form.label === m.formulation && form.route === m.route);
  const formulationId = r.formulationId ?? (formCandidates.length === 1 ? formCandidates[0].id : null);

  async function changeStatus(status: string) {
    if (statusLock.current || !["ativo", "pausado", "encerrado"].includes(status)) return;
    statusLock.current = true; setSavingStatus(true);
    try {
      const active = await requireAccountPatient();
      if (active.id !== patientId || m.patient_id !== patientId) throw new Error("O prontuário mudou. Reabra o tratamento.");
      await run(() => updateRow("patient_medications", m.id, { status }, m.updated_at));
      toast.success("Status do tratamento atualizado.");
    } catch (error) { toast.error((error as Error).message); }
    finally { statusLock.current = false; setSavingStatus(false); }
  }

  return <article className="space-y-3 rounded-xl border border-border bg-card p-4" aria-label={"Tratamento: " + m.medication_name}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h4 className="text-lg font-semibold">{m.medication_name}</h4>
        <p className="text-xs text-muted-foreground">{m.formulation || "Apresentação não informada"} · {m.route || "Via não informada"}</p>
        {m.substance_id && <Link to="/substancias/$id" params={{ id: m.substance_id }} className="mt-1 inline-block text-xs underline">Abrir ficha de farmacologia</Link>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{statusLabels[m.status] ?? m.status}</Badge>
        <Button type="button" size="sm" variant="outline" disabled={anotherEditing || editing || editingGoals} onClick={onEdit}>Editar tratamento</Button>
        <label className="text-xs">Status
          <select aria-label={"Status do tratamento para " + m.medication_name} value={m.status} disabled={savingStatus || editing || editingGoals}
            className="ml-2 h-8 rounded border border-input bg-background px-2" onChange={e => void changeStatus(e.target.value)}>
            <option value="ativo">Ativo</option><option value="pausado">Pausado</option><option value="encerrado">Encerrado</option>
          </select>
        </label>
      </div>
    </div>

    {editing ? <MedicationOrderEditor key={m.id} medication={m} patientId={patientId} ws={ws} diagnoses={diagnoses} close={closeEditor}/> : <>
      <section className="grid gap-3 rounded-lg bg-muted/40 p-3 sm:grid-cols-2" aria-label="Esquema planejado">
        <div><p className="text-xs text-muted-foreground">Dose e frequência planejadas</p>
          <p className="text-sm font-medium">{r.variableDose ? "Dose variável · conferir posologia" : r.amount ? r.amount + " " + (r.unit || "(unidade não informada)") + " por tomada" : "Dose por tomada não estruturada"}</p>
          {r.variableDose && r.amount && <p className="text-xs text-muted-foreground">Referência documentada: {r.amount} {r.unit}; não aplicada a todas as tomadas</p>}
          <p className="text-xs">{isSos ? "Se necessário (SOS)" : r.dailyFrequency ? r.dailyFrequency + " tomada(s)/dia confirmada(s)" : "Frequência fixa não informada"}</p>
          {!isSos && plannedTimes && <p className="text-xs">Horários: {plannedTimes}</p>}
          {r.minIntervalHours && <p className="text-xs">Intervalo mínimo documentado: {r.minIntervalHours} h</p>}
          {r.strength && <p className="text-xs text-muted-foreground">{r.strength} {r.unit} por unidade da apresentação</p>}
        </div>
        <div><p className="text-xs text-muted-foreground">Vigência documentada</p>
          <p className="text-sm">{m.start_date ? "Desde " + date(m.start_date) : "Início não informado"} · {r.continuous ? "sem término previsto" : m.end_date ? "até " + date(m.end_date) : "término não informado"}</p>
          {m.prescribed_dose && <p className="mt-1 text-xs">Posologia: {m.prescribed_dose}</p>}
          {m.frequency && <p className="text-xs">{m.frequency}</p>}
          {m.prescriber && <p className="text-xs text-muted-foreground">Fonte: {m.prescriber}</p>}
        </div>
      </section>
      <MedicationGoals m={m} ws={ws} diagnoses={diagnoses} disabled={anotherEditing} onEditingChange={value => { setEditingGoals(value); onGoalsEditingChange?.(value); }}/>
    </>}

    {today && <section className="space-y-3" aria-label="Planejado e registrado">
      <div className="grid gap-2 sm:grid-cols-3">
        <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Hoje · previsto no esquema</p>
          <strong className="text-lg">{isSos ? "SOS" : today.expected === null ? "Não comparável" : today.expected + " tomada(s)"}</strong>
          {today.expectedAmountTotal !== null && <p className="text-xs">{number(today.expectedAmountTotal)} {today.unit} no dia</p>}
        </div>
        <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Hoje · efetivamente registrado</p>
          <strong className="text-lg">{today.recorded} registro(s)</strong>
          <p className="text-xs">{today.recorded === 0 ? "Sem quantidade registrada"
            : today.unknownAmounts === today.recorded ? "Total não estimável com as quantidades informadas"
              : number(today.amountTotal) + " " + (today.unit || "(unidade a conferir)") + (today.unknownAmounts ? " em quantidades conhecidas" : " documentados")}
            {today.unknownAmounts > 0 ? " · " + today.unknownAmounts + " quantidade(s) não comparável(is)" : ""}</p>
        </div>
        <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Conferência de hoje</p>
          <p className="text-sm font-medium">{dayLabel(today, true)}</p>
          {today.extra > 0 && <p className="text-xs">{today.extra} registro(s) além do número diário previsto</p>}
        </div>
      </div>
      <div className="grid gap-2 rounded-lg bg-muted/30 p-3 sm:grid-cols-2">
        <div><p className="text-xs text-muted-foreground">Dias consecutivos com registro completo do esquema</p>
          <strong className="text-sm">{canCompare ? analysis.streak.daysInRow + " dia(s)" : "Não estimável com o cadastro atual"}</strong>
          {canCompare && <p className="text-xs text-muted-foreground">{analysis.streak.todayComplete ? "Inclui hoje." : "Hoje ainda não completa a sequência; contagem até ontem."} Quantidade, via, apresentação e número de tomadas; horários e intervalos são conferidos à parte.</p>}
        </div>
        <div><p className="text-xs text-muted-foreground">Dias consecutivos com algum registro</p>
          <strong className="text-sm">{analysis.streak.recordedDaysInRow} dia(s)</strong>
          <p className="text-xs text-muted-foreground">Indica presença de registros. Não comprova cumprimento integral do esquema.</p>
        </div>
      </div>
    </section>}

    {ambiguities.length > 0 && <p className="rounded-lg border p-3 text-xs">{ambiguities.length} exposição(ões) relacionada(s) à substância precisam de vínculo ou vigência conferidos. Esses registros não foram atribuídos automaticamente a este tratamento.</p>}
    {findings.length > 0 && <details className="rounded-lg border p-3">
      <summary className="cursor-pointer text-sm font-medium">Diferenças e dados a conferir ({findings.length})</summary>
      <div className="mt-3 space-y-3">{findings.slice(0, 12).map((finding, index) => <div key={finding.code + ":" + index} className="border-b pb-2 text-xs">
        <p className="font-medium">{finding.label}</p><p className="text-muted-foreground">{finding.detail}</p>
        <div className="mt-1 flex flex-wrap gap-2">{finding.doseIds.slice(0, 2).map(id => {
          const dose = ws.doses.find(row => row.id === id);
          return dose ? <DoseDialog key={id} ws={ws} dose={dose} presetPatientId={patientId}
            trigger={<Button type="button" size="sm" variant="outline">Conferir registro · {new Date(dose.at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</Button>}/> : null;
        })}</div>
      </div>)}</div>
      {findings.length > 12 && <p className="mt-2 text-xs text-muted-foreground">Mostrando as 12 observações mais recentes. Consulte o histórico abaixo para os demais registros.</p>}
    </details>}

    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer text-sm font-medium">Calendário documental · últimos 14 dias</summary>
      <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[600px] text-left text-xs">
        <thead><tr className="border-b"><th className="p-2">Dia</th><th className="p-2">Previsto</th><th className="p-2">Registrado</th><th className="p-2">Comparáveis ao esquema</th><th className="p-2">Leitura</th></tr></thead>
        <tbody>{analysis.days.map((day, index) => <tr key={day.day} className="border-b">
          <td className="p-2">{date(day.day)}{index === 0 ? " · hoje" : ""}</td>
          <td className="p-2">{day.expected === null ? "—" : day.expected}</td>
          <td className="p-2">{day.recorded}</td><td className="p-2">{day.comparable}</td>
          <td className="p-2">{dayLabel(day, index === 0)}</td>
        </tr>)}</tbody>
      </table></div>
      <p className="mt-2 text-xs text-muted-foreground">Lacunas significam ausência de registro, não omissão confirmada. O dia atual ainda pode estar em andamento. A comparação usa o esquema atualmente cadastrado; revisões históricas podem exigir conferência.</p>
    </details>

    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer text-sm font-medium">Últimos registros e correções ({recent.length})</summary>
      <div className="mt-3 space-y-2">{recent.length === 0 ? <p className="text-xs text-muted-foreground">Nenhuma exposição relacionada registrada.</p>
        : recent.slice(0, 10).map(({ dose, match }) => <div key={dose.id} className="flex flex-wrap items-start justify-between gap-2 rounded border p-2 text-xs">
          <div><p className="font-medium">{new Date(dose.at).toLocaleString("pt-BR")} · {dose.is_unknown_dose ? "quantidade desconhecida" : dose.amount + " " + dose.unit}</p>
            <p>{dose.formulation || "Apresentação não informada"} · {dose.route || "Via não informada"}</p>
            <p className="text-muted-foreground">{match.status === "matched" ? match.source === "automatic" ? "Tratamento reconhecido automaticamente" : "Vínculo revisado manualmente" : "Vínculo a conferir"}</p>
            {match.findings.length > 0 && <p className="text-muted-foreground">{[...new Set(match.findings.map(f => f.label))].join(" · ")}</p>}
          </div>
          <DoseDialog ws={ws} dose={dose} presetPatientId={patientId} trigger={<Button type="button" variant="outline" size="sm">Editar exposição</Button>}/>
        </div>)}</div>
      <p className="mt-2 text-xs text-muted-foreground">Corrija dose, horário, via, apresentação e vínculo no próprio registro. Ajuste o planejado em Editar tratamento.</p>
    </details>
    {m.status === "ativo" && <DoseDialog ws={ws} presetPatientId={patientId} preset={{
      substance_id: m.substance_id, substance_name: m.medication_name, amount: r.variableDose ? "" : r.amount ?? "", unit: r.unit ?? "",
      route: m.route, formulation: m.formulation, formulation_id: formulationId,
      meal_context: JSON.parse(JSON.stringify(withTreatmentSelection(null, { version: 1, patientId, mode: "manual", medicationId: m.id, note: "Registro iniciado a partir deste tratamento." }))),
    }} trigger={<Button type="button" variant="outline" size="sm">Registrar tomada deste tratamento</Button>}/>}
    {m.indication && <p className="text-sm">Finalidade clínica: {m.indication}</p>}
    {m.notes && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{m.notes}</p>}
    {r.tolerance && <details className="text-xs"><summary className="cursor-pointer">Tolerância registrada: {r.tolerance}</summary>
      <div className="mt-1">{r.reviews?.map((review, index) => <p key={review.at + ":" + index}>{new Date(review.at).toLocaleDateString("pt-BR")} · {review.level}</p>)}</div>
    </details>}
    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer text-sm font-medium">Estoque e lotes ({balances.length})</summary>
      <div className="mt-3 space-y-2">{balances.length === 0 ? <p className="text-xs text-muted-foreground">Estoque ainda não registrado.</p>
        : balances.map(({ lot, balance }) => <div key={lot.id} className="flex flex-wrap justify-between gap-2 rounded border p-2 text-xs">
          <span>{lot.lot_code || "Lote sem código"}{lot.expiry_date ? " · vence " + date(lot.expiry_date) : ""}</span>
          <strong>{number(balance)} {lot.unit}</strong>
          {lot.expiry_date && lot.expiry_date < new Date().toLocaleDateString("sv-SE") && <Badge variant="destructive">Vencido</Badge>}
          {balance <= Number(lot.low_stock_threshold) && <Badge variant="outline">Estoque baixo</Badge>}
        </div>)}</div>
      <Button type="button" className="mt-3" size="sm" variant="outline" onClick={onAddLot}>Adicionar lote</Button>
      <p className="mt-2 text-xs text-muted-foreground">Saldo de estoque e exposição registrada são informações independentes.</p>
    </details>
  </article>;
}
