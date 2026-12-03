import { useRef, useState } from "react";
import { BedDouble, CalendarDays, Check, ChevronLeft, Clock3, Moon, NotebookPen, Sunrise } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApp } from "@/lib/db/use-app";
import { currentUser, insertRow, updateRow, useMutate } from "@/lib/db/workspace";
import { requireAccountPatient } from "@/lib/db/account-patient";
import { CLINICAL_ZONE, clinicalDate, journalDayOffset, journalNights } from "./journal-time";
import { displayDay, previousDay } from "@/lib/engine/night-diary";
import { JournalChoices, JournalDetails } from "./JournalControls";
import { newSleepDraft, sleepDraftPayload, sleepDraftValue, SLEEP_FIELDS, type SleepDraft } from "./sleep-diary-form";

const restLabels: Record<string, string> = { sim: "Reparador", Sim: "Reparador", parcial: "Parcialmente reparador", Parcialmente: "Parcialmente reparador", nao: "Não reparador", Não: "Não reparador" };
const restAliases: Record<string, string> = { sim: "Sim", parcial: "Parcialmente", nao: "Não" };
const restLabel = (value: unknown) => restLabels[String(value)] ?? "Descanso não avaliado";
const restValue = (value: string) => restAliases[value] ?? value;
const dateKey = (patientId: string, date: string) => patientId + ":" + date;

export function SleepDiaryWorkspace() {
  const { ws, patient, refetch } = useApp(), mutate = useMutate();
  const nights = journalNights(ws.checkins);
  const [date, setDate] = useState(() => clinicalDate(Date.now()));
  const [drafts, setDrafts] = useState<Record<string, SleepDraft>>({});
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const saveLock = useRef(false);
  const key = dateKey(patient?.id ?? "", date);
  const current = nights.find(night => night.day === date);
  const draft = drafts[key];
  const displayed = draft ?? newSleepDraft(patient?.id ?? "", date, current?.row ?? null);
  const value = (field: string) => sleepDraftValue(displayed, field);
  const dirty = Boolean(draft && Object.keys(draft.values).length);
  const editing = displayed.source && displayed.sleep.diary === "night";
  const currentRevision = displayed.source ? ws.checkins.find(row => row.id === displayed.source?.id)?.updated_at : undefined;
  const stale = Boolean(dirty && displayed.source && currentRevision !== displayed.source.updated_at);
  const parallelNight = Boolean(dirty && displayed.sleep.diary !== "night" && current?.s.diary === "night");
  const week = Array.from({ length: 7 }, (_, index) => journalDayOffset(clinicalDate(Date.now()), index - 6));
  const change = (field: string, input: string) => {
    if (!patient || saveLock.current) return;
    const id = patient.id;
    setDrafts(previous => { const prior = previous[key] ?? newSleepDraft(id, date, current?.row ?? null); return { ...previous, [key]: { ...prior, values: { ...prior.values, [field]: input } } }; });
  };
  const choose = (next: string) => { if (next && !saveLock.current) setDate(next); };
  async function save() {
    if (!patient || !draft || saveLock.current) return;
    saveLock.current = true; setBusy(true);
    try {
      const active = await requireAccountPatient();
      if (active.id !== draft.patientId || active.id !== patient.id) throw new Error("O paciente ativo mudou. Reabra o diário do prontuário correto.");
      const parsed = sleepDraftPayload(draft);
      const payload = { at: parsed.at, sleep: JSON.parse(JSON.stringify({ ...parsed.sleep, observed_time_known: parsed.timeKnown })), timezone: draft.source?.at === parsed.at ? draft.source.timezone : CLINICAL_ZONE };
      if (draft.sleep.diary === "night" && draft.source) {
        if (!ws.checkins.some(row => row.id === draft.source?.id)) throw new Error("Esta noite não está disponível no prontuário ativo.");
        await mutate(() => updateRow("checkins", draft.source!.id, { ...payload, change_reason: "Correção do registro de sono" }, draft.source!.updated_at));
      } else {
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(draft.patientId + "|sleep|" + draft.date)));
        const hash = Array.from(digest.slice(0, 16), byte => byte.toString(16).padStart(2, "0")).join("");
        const id = [hash.slice(0, 8), hash.slice(8, 12), "4" + hash.slice(13, 16), "8" + hash.slice(17, 20), hash.slice(20)].join("-");
        const user = await currentUser();
        await mutate(() => insertRow("checkins", { ...payload, id, user_id: user.id, kind: "livre", certainty: "autorrelato", overall: "nao_avaliado", notes: "" }));
      }
      setDrafts(previous => { const next = { ...previous }; delete next[key]; return next; });
      toast.success("Noite registrada.");
    } catch (error) { toast.error((error as Error).message); }
    finally { saveLock.current = false; setBusy(false); }
  }
  return <div className="space-y-6">
    <section className="rounded-3xl border border-border/70 bg-card/50 p-4 sm:p-6" aria-label="Últimos sete dias de sono">
      <div className="mb-4 flex items-center justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-primary">No seu tempo</p><h2 className="mt-1 font-serif text-xl">Cada noite conta uma parte</h2></div><Moon className="size-7 text-chart-5" strokeWidth={1.5} aria-hidden="true"/></div>
      <div className="grid grid-cols-7 gap-1.5">{week.map(day => { const night = nights.find(n => n.day === day); const pending = patient && drafts[dateKey(patient.id, day)]; return <button key={day} type="button" aria-label={"Ver noite de " + displayDay(day)} aria-pressed={date === day} disabled={busy} onClick={() => choose(day)} className={"flex min-h-24 min-w-0 flex-col items-center justify-between gap-2 rounded-2xl border px-1 py-3 text-center transition-colors " + (date === day ? "border-primary/60 bg-primary/10" : "border-transparent bg-background/60 hover:border-border")}>
        <span className="text-[10px] text-muted-foreground">{new Date(day + "T12:00:00Z").toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "short" }).replace(".", "")}</span>
        <span className={"font-data text-sm " + (night ? "text-foreground" : "text-muted-foreground")}>{night?.s.hours == null ? "—" : String(night.s.hours) + "h"}</span>
        <span className="flex items-center gap-1 text-[10px] text-muted-foreground">{day.slice(8)}{pending ? <span className="size-1.5 rounded-full bg-chart-2" aria-label="Rascunho"/> : night ? <Check className="size-2.5 text-primary" aria-hidden="true"/> : null}</span>
      </button>; })}</div>
      <p className="mt-3 text-[11px] text-muted-foreground">Traço = duração não registrada. As lacunas ficam abertas, sem presumir como você dormiu.</p>
    </section>

    <section className="overflow-hidden rounded-3xl border border-border/70 bg-card/40" aria-label="Registrar uma noite">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 p-4 sm:px-6">
        <div><p className="text-[10px] font-semibold uppercase tracking-[.15em] text-muted-foreground">{editing ? "Revisitar uma noite" : "Sua noite"}</p><h2 className="mt-1 font-serif text-2xl">{displayDay(previousDay(date))} <span className="text-muted-foreground">→</span> {displayDay(date)}</h2></div>
        <label className="text-xs text-muted-foreground"><span className="mb-1 flex items-center gap-1"><CalendarDays className="size-3" aria-hidden="true"/>Data do despertar</span><Input type="date" className="h-10 w-40 rounded-xl" value={date} max={clinicalDate(Date.now())} disabled={busy} onChange={event => choose(event.target.value)}/></label>
      </div>
      <form onSubmit={event => { event.preventDefault(); void save(); }}>
        <fieldset disabled={busy} className="space-y-6 p-4 sm:p-6">
          {dirty && <p className="text-xs text-muted-foreground">Rascunho desta noite em aberto. Você pode visitar outra data e voltar sem perder o que escreveu nesta tela.</p>}
          {(stale || parallelNight) && <p role="status" className="rounded-xl border border-chart-2/40 bg-chart-2/5 p-3 text-xs">O registro mudou desde que você começou. Seu rascunho foi mantido; confira a versão mais recente antes de substituir informações.</p>}
          {dirty && <details className="rounded-xl border border-border/70 p-3 text-xs">
            <summary className="cursor-pointer font-medium">Revisar rascunho e versão atual</summary>
            <div className="mt-3 space-y-3"><p className="text-muted-foreground">Buscar a versão atual não altera seu rascunho. Para começar de novo, use a ação explícita de descarte.</p>
              {current ? <div aria-label="Versão atual da noite" className="space-y-1 rounded-lg bg-muted/40 p-3"><p className="font-medium">Registro disponível para esta data</p>{SLEEP_FIELDS.filter(field => current.s[field] != null && current.s[field] !== "").map(field => <p key={field}>{({ bedDate: "Data de deitar", bedtime: "Deitou-se às", waking: "Acordou às", hours: "Horas dormidas", goalHours: "Duração desejada", awakenings: "Despertares", latencyMinutes: "Latência em minutos", terror: "Terror noturno relatado", restorative: "Descanso", status: "Padrão", context: "Relato" } as Record<string, string>)[field]}: {String(current.s[field])}</p>)}</div> : <p className="text-muted-foreground">Nenhuma noite disponível no histórico carregado para esta data.</p>}
              <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={refreshing} onClick={async () => { setRefreshing(true); try { await refetch(); } catch (error) { toast.error((error as Error).message); } finally { setRefreshing(false); } }}>{refreshing ? "Buscando…" : "Buscar versão atual"}</Button><Button type="button" size="sm" variant="ghost" onClick={() => setDrafts(previous => { const next = { ...previous }; delete next[key]; return next; })}>Descartar rascunho e reabrir esta noite</Button></div>
            </div>
          </details>}
          {!editing && current && <p className="rounded-xl bg-primary/5 p-3 text-xs text-muted-foreground">Os dados abaixo vieram do check-in basal desta data. O registro original será mantido.</p>}
          <div><h3 className="font-serif text-2xl">Como foi descansar?</h3><p className="mb-3 mt-1 text-xs text-muted-foreground">Uma impressão já basta para começar. Pode deixar sem avaliação.</p>
            <JournalChoices label="Sentiu o sono reparador?" value={restValue(value("restorative"))} onChange={next => change("restorative", next)} options={[{ value: "Sim", label: "Reparador" }, { value: "Parcialmente", label: "Em parte" }, { value: "Não", label: "Não reparador" }]}/>
            {value("restorative") && <button type="button" className="mt-2 text-xs text-muted-foreground underline underline-offset-4" onClick={() => change("restorative", "")}>Limpar avaliação do descanso</button>}
          </div>
          <div className="grid gap-4 rounded-2xl bg-chart-5/5 p-4 sm:grid-cols-[10rem_1fr]">
            <label className="text-xs font-medium">Horas efetivamente dormidas<div className="mt-2 flex items-center gap-2"><Input aria-label="Horas efetivamente dormidas" className="h-14 rounded-xl bg-background text-2xl" type="number" inputMode="decimal" min="0" max="24" step=".01" placeholder="—" value={value("hours")} onChange={event => change("hours", event.target.value)}/><span className="text-sm text-muted-foreground">h</span></div></label>
            <label className="text-xs font-medium">Como foi a noite?<Textarea className="mt-2 min-h-20 rounded-xl bg-background" rows={3} value={value("context")} onChange={event => change("context", event.target.value)} placeholder="O que marcou a noite ou como você se sentiu ao acordar…"/></label>
          </div>
          <JournalDetails title="Horários e despertares" description="Acrescente o que lembra. Horários de São Paulo." icon={<Clock3 className="size-4"/>}>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-xs">Data em que se deitou<Input type="date" className="mt-1 rounded-xl" value={value("bedDate") || previousDay(date)} max={date} onChange={event => change("bedDate", event.target.value)}/></label>
              <label className="text-xs">Duração habitual desejada (h)<Input type="number" min="0" max="24" step=".01" className="mt-1 rounded-xl" value={value("goalHours")} onChange={event => change("goalHours", event.target.value)}/></label>
              {([["bedtime", "Deitou-se às", BedDouble], ["waking", "Acordou às", Sunrise]] as const).map(([field, label, Icon]) => <label key={field} className="text-xs"><span className="flex items-center gap-1.5"><Icon className="size-3.5 text-muted-foreground" aria-hidden="true"/>{label}</span><Input type="time" className="mt-1 rounded-xl" value={value(field)} onChange={event => change(field, event.target.value)}/></label>)}
              <label className="text-xs">Despertares estimados<Input type="number" min="0" step="1" className="mt-1 rounded-xl" value={value("awakenings")} onChange={event => change("awakenings", event.target.value)}/></label>
              <label className="text-xs">Minutos até adormecer<Input type="number" min="0" step="1" className="mt-1 rounded-xl" value={value("latencyMinutes")} onChange={event => change("latencyMinutes", event.target.value)}/></label>
            </div>
            <p className="text-[11px] text-muted-foreground">O tempo entre deitar e acordar não vira automaticamente tempo dormido. Zero é uma observação válida; vazio significa não informado.</p>
          </JournalDetails>
          <JournalDetails title="Padrão da noite e outras experiências" description="Fragmentação, privação, inversão do horário ou episódios percebidos." icon={<NotebookPen className="size-4"/>}>
            <div className="space-y-3"><p className="text-xs font-medium">Padrão percebido</p><JournalChoices label="Padrão percebido" value={value("status")} onChange={next => change("status", next)} options={[{ value: "regular", label: "Habitual" }, { value: "fragmentado", label: "Fragmentado" }, { value: "parcial", label: "Privação parcial" }, { value: "total", label: "Privação total" }, { value: "invertido", label: "Ciclo invertido" }]}/>{value("status") && <button type="button" className="text-xs text-muted-foreground underline" onClick={() => change("status", "")}>Limpar padrão</button>}</div>
            <div className="space-y-3"><p className="text-xs font-medium">Episódio percebido como terror noturno?</p><JournalChoices label="Episódio percebido como terror noturno?" value={value("terror")} onChange={next => change("terror", next)} options={[{ value: "Sim", label: "Sim" }, { value: "Não", label: "Não" }, { value: "Incerto", label: "Incerto" }]}/>{value("terror") && <button type="button" className="text-xs text-muted-foreground underline" onClick={() => change("terror", "")}>Limpar resposta</button>}</div>
          </JournalDetails>
        </fieldset>
        <div className="flex items-center justify-between gap-3 border-t border-border/60 bg-card/60 p-4 sm:px-6"><p className="max-w-52 text-[11px] leading-relaxed text-muted-foreground">Preencha só o que observou. Os detalhes podem ficar para depois.</p><Button className="min-h-11 rounded-xl" type="submit" disabled={busy || !dirty || !patient}>{busy ? "Salvando…" : editing ? "Atualizar noite" : "Salvar noite"}<Check className="size-4" aria-hidden="true"/></Button></div>
      </form>
    </section>
    <section aria-label="Noites registradas"><div className="mb-3 flex items-center justify-between"><h2 className="font-serif text-xl">Revisitar suas noites</h2><span className="text-xs text-muted-foreground">{nights.length} registro(s)</span></div>
      {nights.length ? <div className="grid gap-3 sm:grid-cols-2">{nights.map(night => <button key={night.day} type="button" disabled={busy} aria-label={"Editar noite de " + displayDay(night.day)} onClick={() => choose(night.day)} className={"rounded-2xl border p-4 text-left transition-colors hover:border-primary/50 " + (date === night.day ? "border-primary/50 bg-primary/5" : "border-border/70 bg-card/40")}>
        <div className="flex items-center justify-between gap-3"><p className="text-xs text-muted-foreground">{displayDay(night.day)}</p><Moon className="size-4 text-chart-5" aria-hidden="true"/></div>
        <p className="mt-3 font-serif text-2xl">{night.s.hours == null ? "Duração não informada" : String(night.s.hours) + " horas"}</p><p className="mt-1 text-xs text-muted-foreground">{restLabel(night.s.restorative)} · {night.s.awakenings == null ? "despertares não informados" : String(night.s.awakenings) + " despertar(es)"}</p>
        {typeof night.s.context === "string" && night.s.context.trim() && <p className="mt-3 line-clamp-2 text-xs leading-relaxed">{night.s.context}</p>}<span className="mt-3 inline-flex items-center gap-1 text-[10px] font-medium text-primary">Abrir e ajustar <ChevronLeft className="size-3 rotate-180" aria-hidden="true"/></span>
      </button>)}</div> : <div className="rounded-2xl border border-dashed border-border p-8 text-center"><Moon className="mx-auto mb-3 size-7 text-chart-5" strokeWidth={1.5} aria-hidden="true"/><h3 className="font-serif text-xl">A primeira noite começa aqui</h3><p className="mt-2 text-sm text-muted-foreground">Registre uma impressão do descanso. Seu histórico vai ganhando contexto com o tempo.</p></div>}
    </section>
  </div>;
}
