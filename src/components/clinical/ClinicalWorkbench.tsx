import { useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, BookOpenCheck, CalendarCheck2, Check, ClipboardList, Download, FileText, FlaskConical, HeartHandshake, Pencil, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useApp } from "@/lib/db/use-app";
import { useMedicationInventory, type PatientMedication } from "@/lib/db/medication-inventory";
import { requireAccountPatient } from "@/lib/db/account-patient";
import { insertRow, updateRow, useMutate, type JournalRow } from "@/lib/db/workspace";
import { download } from "@/lib/format";
import { patientTargets } from "@/lib/engine/treatment-checkin";
import { ADHERENCE_BARRIERS, CLINICAL_ZONE, WORKBENCH_FIELDS, WORKBENCH_KINDS, buildClinicalHandoff, clinicalCoverage, clinicalDate, clinicalDateTime, clinicalInput, clinicalSources, compareClinicalPeriods, newWorkbenchDraft, parseClinicalInput, workbenchItems, workbenchPatch, type ClinicalSource, type WorkbenchDraft, type WorkbenchItem, type WorkbenchKind } from "@/lib/engine/clinical-workbench";

const ICONS = { hypothesis: FlaskConical, decision: ClipboardList, adherence: HeartHandshake };
const DESCRIPTIONS = {
  hypothesis: "O que explica a mudança? Registre evidências, alternativas e a próxima observação útil.",
  decision: "Organize o objetivo, as opções e os critérios para reavaliar uma proposta terapêutica.",
  adherence: "Entenda a dificuldade e combine um apoio possível, com espaço para rever o resultado.",
};
const statusLabel = (item: WorkbenchDraft) => (WORKBENCH_KINDS[item.kind].statuses as Record<string, string>)[item.status] ?? item.status;
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

function WorkbenchEditor({ initial, original, patientId, medications, sources, targetOptions, onClose, onSaved }: {
  initial: WorkbenchDraft; original?: JournalRow; patientId: string; medications: PatientMedication[]; sources: ClinicalSource[];
  targetOptions: { key: string; label: string }[]; onClose: () => void; onSaved: () => void;
}) {
  const [draft, setDraft] = useState(() => copy(initial));
  const [when, setWhen] = useState(() => clinicalInput(initial.at));
  const [sourceSearch, setSourceSearch] = useState("");
  const [busy, setBusy] = useState(false), lock = useRef(false);
  const mutate = useMutate();
  const change = (key: string, value: string) => setDraft(prev => ({ ...prev, fields: { ...prev.fields, [key]: value } }));
  const resolvedAt = when === clinicalInput(initial.at) ? initial.at : parseClinicalInput(when);
  const eligible = sources.filter(source => Date.parse(source.at) <= (Date.parse(resolvedAt ?? "") || 0) && (source.label + " " + source.text).toLocaleLowerCase("pt-BR").includes(sourceSearch.toLocaleLowerCase("pt-BR")));
  const save = async () => {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try {
      if ((await requireAccountPatient()).id !== patientId) throw Error("O prontuário mudou. Reabra o acompanhamento no paciente correto.");
      const at = resolvedAt;
      if (!at) throw Error("Confira a data e o horário da avaliação.");
      if (draft.medicationId && !medications.some(m => m.id === draft.medicationId && m.patient_id === patientId)) throw Error("O tratamento vinculado precisa ser conferido.");
      const patch = workbenchPatch({ ...draft, at }, patientId, sources, original);
      await mutate(() => original ? updateRow("journal_entries", original.id, patch as never, original.updated_at) : insertRow("journal_entries", patch as never));
      toast.success(original ? "Acompanhamento atualizado. Histórico de alterações preservado." : "Acompanhamento salvo no prontuário.");
      onSaved();
    } catch (error) { toast.error((error as Error).message); }
    finally { lock.current = false; setBusy(false); }
  };
  const Icon = ICONS[draft.kind];
  return <section className="rounded-2xl border border-primary/35 bg-card p-4 shadow-sm sm:p-6" aria-label="Editar acompanhamento clínico">
    <div className="mb-5 flex items-start justify-between gap-3"><div className="flex gap-3"><span className="rounded-xl bg-primary/10 p-2.5 text-primary"><Icon className="size-5"/></span><div><p className="text-xs font-medium uppercase tracking-wider text-primary">{original ? "Revisar" : "Novo acompanhamento"}</p><h3 className="text-lg font-semibold">{WORKBENCH_KINDS[draft.kind].label}</h3></div></div><Button type="button" variant="ghost" size="icon" disabled={busy} onClick={onClose} aria-label="Fechar edição"><X className="size-4"/></Button></div>
    <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <fieldset disabled={busy} className="space-y-4">
        <label className="block text-sm font-medium">Título<Input required value={draft.title} maxLength={240} onChange={e => setDraft({ ...draft, title: e.target.value })} placeholder={draft.kind === "hypothesis" ? "Qual mudança estamos investigando?" : draft.kind === "adherence" ? "Qual apoio queremos combinar?" : "Qual decisão precisamos tomar?"}/></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs">Data da avaliação · São Paulo<Input required type="datetime-local" value={when} onChange={e => setWhen(e.target.value)}/></label>
          <label className="block text-xs">Situação<select className="mt-1 h-10 w-full rounded-md border bg-background px-2 text-sm" value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value })}>{Object.entries(WORKBENCH_KINDS[draft.kind].statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        </div>
        {draft.kind === "decision" && <p className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">Este registro organiza a discussão. Uma proposta acordada continua separada do esquema vigente e das administrações. A implementação é registrada no tratamento e nas exposições.</p>}
        {draft.kind === "adherence" && <div className="space-y-3"><p className="text-sm font-medium">O que dificultou o cuidado?</p><div className="flex flex-wrap gap-2">{ADHERENCE_BARRIERS.map(barrier => <button key={barrier.key} type="button" aria-pressed={draft.barriers.includes(barrier.key)} className={"rounded-full border px-3 py-2 text-xs transition-colors " + (draft.barriers.includes(barrier.key) ? "border-primary bg-primary/10 text-primary" : "bg-background hover:bg-muted")} onClick={() => setDraft(prev => ({ ...prev, barriers: prev.barriers.includes(barrier.key) ? prev.barriers.filter(key => key !== barrier.key) : [...prev.barriers, barrier.key] }))}>{barrier.label}</button>)}</div>
          {!!draft.barriers.length && <div className="rounded-lg bg-muted/40 p-3"><p className="mb-2 text-xs font-medium">Ideias para discutir e adaptar</p>{ADHERENCE_BARRIERS.filter(b => draft.barriers.includes(b.key)).map(b => <div key={b.key} className="mb-2 flex items-start gap-2 text-xs"><p className="flex-1">{b.suggestion}</p><Button type="button" size="sm" variant="ghost" onClick={() => change("action", [draft.fields.action, b.suggestion].filter(Boolean).join("\n"))}>Usar no rascunho</Button></div>)}<p className="text-[11px] text-muted-foreground">Sugestões organizacionais para revisão conjunta; selecione somente o que fizer sentido.</p></div>}
        </div>}
        <div className="grid gap-4 sm:grid-cols-2">{WORKBENCH_FIELDS[draft.kind].map((field, index) => <label key={field.key} className={"block space-y-1 text-sm " + (index === 0 || field.key === "conclusion" ? "sm:col-span-2" : "")}><span className="font-medium">{field.label}</span><Textarea aria-label={field.label} rows={2} maxLength={8000} value={draft.fields[field.key] ?? ""} onChange={e => change(field.key, e.target.value)}/>{field.hint && <span className="block text-xs text-muted-foreground">{field.hint}</span>}</label>)}</div>
        <details className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium">Vincular registros de origem ({draft.sources.length})</summary><p className="my-2 text-xs text-muted-foreground">As fontes ficam preservadas como estavam nesta revisão. Somente registros do prontuário, até a data avaliada.</p>
          {draft.sources.length > 0 && <div className="mb-3 flex flex-wrap gap-2">{draft.sources.map(source => <span key={source.key} className="inline-flex items-center gap-1 rounded-full border bg-muted px-2 py-1 text-xs">{source.label} · {clinicalDateTime(source.at)}<button type="button" aria-label={"Remover fonte " + source.label} onClick={() => setDraft(prev => ({ ...prev, sources: prev.sources.filter(s => s.key !== source.key) }))}><X className="size-3"/></button></span>)}</div>}
          <Input placeholder="Buscar uma dose, observação ou nota" aria-label="Buscar fonte clínica" value={sourceSearch} onChange={e => setSourceSearch(e.target.value)}/>
          <div className="mt-2 max-h-64 overflow-y-auto">{eligible.slice(0, 50).map(source => <label key={source.key} className="flex cursor-pointer items-start gap-2 border-b py-2 text-xs"><input type="checkbox" className="mt-1" checked={draft.sources.some(s => s.key === source.key)} onChange={e => setDraft(prev => ({ ...prev, sources: e.target.checked ? [...prev.sources, copy(source)] : prev.sources.filter(s => s.key !== source.key) }))}/><span><strong>{source.label}</strong> · {clinicalDateTime(source.at)}<span className="mt-1 block whitespace-pre-wrap text-muted-foreground">{source.text.slice(0, 350)}</span></span></label>)}{!eligible.length && <p className="py-3 text-xs text-muted-foreground">Nenhum registro neste filtro.</p>}</div>{eligible.length > 50 && <p className="mt-2 text-xs text-muted-foreground">Mostrando 50 resultados; refine a busca para localizar os demais.</p>}
        </details>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs">Tratamento relacionado<select className="mt-1 h-10 w-full rounded-md border bg-background px-2 text-sm" value={draft.medicationId} onChange={e => setDraft({ ...draft, medicationId: e.target.value })}><option value="">Sem vínculo específico</option>{medications.map(m => <option key={m.id} value={m.id}>{m.medication_name} · {m.status}</option>)}</select></label>
          <label className="text-xs">Sintoma ou função alvo<select className="mt-1 h-10 w-full rounded-md border bg-background px-2 text-sm" value={draft.target} onChange={e => setDraft({ ...draft, target: e.target.value })}><option value="">Sem alvo selecionado</option>{draft.target && !targetOptions.some(t => t.key === draft.target) && <option value={draft.target}>{draft.target} · vínculo histórico</option>}{targetOptions.map(target => <option key={target.key} value={target.key}>{target.label}</option>)}</select></label>
          <label className="text-xs">Origem<select className="mt-1 h-10 w-full rounded-md border bg-background px-2 text-sm" value={draft.origin} onChange={e => setDraft({ ...draft, origin: e.target.value })}>{["Avaliação profissional", "Relato do paciente", "Relato de terceiro", "Documento", "Hipótese do sistema revisada"].map(v => <option key={v}>{v}</option>)}</select></label>
          <label className="text-xs">Data combinada para revisão<Input type="date" value={draft.reviewDate} onChange={e => setDraft({ ...draft, reviewDate: e.target.value })}/><span className="mt-1 block text-[11px] text-muted-foreground">Aparece nas pendências ao abrir o painel.</span></label>
        </div>
        <div className="flex flex-wrap gap-2"><Button disabled={busy || !draft.title.trim()}><Check className="size-4"/>{busy ? "Salvando…" : "Salvar acompanhamento"}</Button><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button></div>
      </fieldset>
    </form>
  </section>;
}

function WorkbenchCard({ item, onEdit }: { item: WorkbenchItem; onEdit: () => void }) {
  const Icon = ICONS[item.kind];
  return <article className="rounded-xl border bg-card p-4">
    <div className="flex items-start justify-between gap-3"><div><div className="mb-2 flex flex-wrap items-center gap-2"><Icon className="size-4 text-primary"/><Badge variant="outline">{statusLabel(item)}</Badge></div><h3 className="font-semibold">{item.title}</h3><p className="mt-1 text-xs text-muted-foreground">{clinicalDateTime(item.at)} · {item.origin}</p></div><Button size="sm" variant="ghost" onClick={onEdit}><Pencil className="size-3"/>Editar</Button></div>
    {item.reviewDate && <p className="mt-3 flex items-center gap-2 text-xs"><CalendarCheck2 className="size-3.5"/>Rever em {item.reviewDate.split("-").reverse().join("/")}</p>}
    {!!item.barriers.length && <div className="mt-3 flex flex-wrap gap-1">{item.barriers.map(key => <Badge variant="secondary" key={key}>{ADHERENCE_BARRIERS.find(b => b.key === key)?.label ?? key}</Badge>)}</div>}
    <div className="mt-3 space-y-3">{WORKBENCH_FIELDS[item.kind].filter(f => item.fields[f.key]).map((field, index) => index < 2 ? <div key={field.key}><p className="text-xs font-medium text-muted-foreground">{field.label}</p><p className="whitespace-pre-wrap text-sm">{item.fields[field.key]}</p></div> : null)}</div>
    <details className="mt-3 border-t pt-3 text-sm"><summary className="cursor-pointer text-xs font-medium">Ver raciocínio e fontes ({item.sources.length})</summary><div className="mt-3 space-y-3">{WORKBENCH_FIELDS[item.kind].filter(f => item.fields[f.key]).slice(2).map(field => <div key={field.key}><strong className="text-xs">{field.label}</strong><p className="whitespace-pre-wrap text-sm">{item.fields[field.key]}</p></div>)}{item.sources.map(source => <div key={source.key} className="rounded-lg bg-muted/50 p-2 text-xs"><strong>{source.label} · {clinicalDateTime(source.at)}</strong><p className="whitespace-pre-wrap">{source.text}</p><p className="mt-1 text-muted-foreground">Fonte preservada nesta revisão · {source.key}</p></div>)}</div><p className="mt-3 text-xs text-muted-foreground">Última edição: {clinicalDateTime(item.row.updated_at)}. Alterações preservadas na auditoria do prontuário.</p></details>
  </article>;
}

type WorkbenchProps = { referenceTime: number; onAnalyzeTime?: (at: string) => void };
export function ClinicalWorkbench(props: WorkbenchProps) {
  const { patient } = useApp();
  return patient ? <ClinicalWorkbenchContent key={patient.id} {...props}/> : null;
}
function ClinicalWorkbenchContent({ referenceTime, onAnalyzeTime }: WorkbenchProps) {
  const { ws, patient } = useApp();
  const inventory = useMedicationInventory(patient?.id ?? "");
  const [days, setDays] = useState(7), [tab, setTab] = useState("overview");
  const [editing, setEditing] = useState<{ initial: WorkbenchDraft; original?: JournalRow; patientId: string } | null>(null);
  const [report, setReport] = useState<{ text: string; data: unknown; patientId: string; generatedAt: number } | null>(null);
  const medications = inventory.data?.medications ?? [];
  const coverage = useMemo(() => clinicalCoverage(ws, referenceTime, days), [ws, referenceTime, days]);
  const sources = useMemo(() => clinicalSources(ws, referenceTime), [ws, referenceTime]);
  const records = useMemo(() => workbenchItems(ws.chartEntries ?? [], patient?.id ?? "", referenceTime), [ws.chartEntries, patient?.id, referenceTime]);
  const comparisons = useMemo(() => compareClinicalPeriods(ws.checkins, referenceTime, days), [ws.checkins, referenceTime, days]);
  const [comparisonKind, setComparisonKind] = useState("basal");
  if (!patient) return null;
  const targets = patientTargets(ws, patient.id);
  const open = (kind: WorkbenchKind) => { setEditing({ initial: newWorkbenchDraft(kind, Math.min(referenceTime, Date.now())), patientId: patient.id }); setTab(kind); };
  const edit = (item: WorkbenchItem) => { const { row, ...initial } = item; setEditing({ initial: copy(initial), original: copy(row), patientId: patient.id }); setTab(item.kind); };
  const due = records.filter(r => r.reviewDate && r.reviewDate <= clinicalDate(referenceTime) && !["completed", "discarded"].includes(r.status));
  const pending = records.filter(r => !["completed", "discarded"].includes(r.status));
  const makeReport = () => { const generated = buildClinicalHandoff(ws, patient, medications, referenceTime, days); setReport({ text: generated.markdown, data: generated.report, patientId: patient.id, generatedAt: Date.now() }); };
  return <div className="space-y-4">
    <section className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-primary/10 via-card to-card p-5 sm:p-6">
      <div className="relative flex flex-wrap items-start justify-between gap-4"><div className="max-w-2xl"><p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary"><BookOpenCheck className="size-4"/>Mesa clínica</p><h2 className="text-2xl font-semibold tracking-tight">O que mudou — e o que precisamos entender?</h2><p className="mt-2 text-sm text-muted-foreground">Junte observações, raciocínio e próximos passos. Cada hipótese e decisão mantém suas fontes; o tratamento e as doses continuam em seus registros próprios.</p></div><label className="text-xs text-muted-foreground">Período de acompanhamento<select className="mt-1 block h-9 rounded-lg border bg-background px-3 text-sm text-foreground" value={days} onChange={e => setDays(Number(e.target.value))}>{[3, 7, 14, 30].map(n => <option key={n} value={n}>{n} dias</option>)}</select></label></div>
      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">{[[coverage.checks.length, "registros do diário", `${coverage.basal} basais · ${coverage.free} livres · ${coverage.nights} noites`], [coverage.doses.length, "doses registradas", `${coverage.doseDays} dias com informação`], [coverage.sleep, "registros de sono", "com duração informada"], [pending.length, "acompanhamentos abertos", `${due.length} com revisão prevista até a referência`]].map(([value, label, detail]) => <div key={label} className="rounded-xl border border-border/60 bg-background/65 p-3"><p className="text-2xl font-semibold tabular-nums">{value}</p><p className="text-xs font-medium">{label}</p><p className="mt-1 text-[11px] text-muted-foreground">{detail}</p></div>)}</div>
      <p className="mt-3 text-[11px] text-muted-foreground">Até {clinicalDateTime(referenceTime)} · {CLINICAL_ZONE}. A presença de registros informa cobertura documental, não mede adesão por si só.</p>
    </section>
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList className="flex h-auto flex-wrap justify-start gap-1"><TabsTrigger value="overview">Acompanhar</TabsTrigger><TabsTrigger value="hypothesis">Hipóteses</TabsTrigger><TabsTrigger value="decision">Decisões</TabsTrigger><TabsTrigger value="adherence">Adesão</TabsTrigger><TabsTrigger value="report">Resumo para consulta</TabsTrigger></TabsList>
      {editing && <div className="mt-4"><WorkbenchEditor key={(editing.original?.id ?? "new") + editing.initial.kind + editing.patientId} initial={editing.initial} original={editing.original} patientId={editing.patientId} medications={medications} sources={sources} targetOptions={targets} onClose={() => setEditing(null)} onSaved={() => setEditing(null)}/></div>}
      <TabsContent value="overview" className="space-y-4">
        <div className="grid gap-3 lg:grid-cols-3">{(Object.keys(WORKBENCH_KINDS) as WorkbenchKind[]).map(kind => { const Icon = ICONS[kind]; return <button type="button" key={kind} disabled={!!editing} onClick={() => open(kind)} className="group rounded-xl border bg-card p-4 text-left transition-colors hover:border-primary/50 hover:bg-primary/5 disabled:opacity-50"><Icon className="mb-3 size-5 text-primary"/><h3 className="font-semibold">{WORKBENCH_KINDS[kind].label}</h3><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{DESCRIPTIONS[kind]}</p><span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary">Começar <ArrowRight className="size-3.5"/></span></button>; })}</div>
        {due.length > 0 && <section className="rounded-xl border bg-card p-4"><h3 className="mb-3 flex items-center gap-2 font-semibold"><CalendarCheck2 className="size-4 text-primary"/>Revisões combinadas</h3>{due.map(item => <div key={item.row.id} className="flex items-center justify-between gap-3 border-t py-3"><div className="text-sm"><strong>{item.title}</strong><p className="text-xs text-muted-foreground">{WORKBENCH_KINDS[item.kind].label} · {item.reviewDate.split("-").reverse().join("/")}</p></div><Button size="sm" variant="outline" disabled={!!editing} onClick={() => edit(item)}>Reavaliar</Button></div>)}</section>}
        <section className="rounded-xl border bg-card p-4"><h3 className="font-semibold">Cobertura do diário</h3><div className="mt-3 flex flex-wrap gap-1.5">{coverage.calendar.map(day => <div key={day.day} title={`${day.day}: ${day.doses ? "há doses registradas" : "sem registro de dose"}; ${day.checkin ? "há check-in" : "sem check-in"}`} className="flex min-w-10 flex-col items-center rounded-lg border p-2 text-xs"><span className="text-muted-foreground">{day.day.slice(8)}</span><div className="mt-2 flex gap-1"><span className={"size-2 rounded-full " + (day.doses ? "bg-primary" : "border border-muted-foreground/40")}/><span className={"size-2 rounded-full " + (day.checkin ? "bg-amber-500" : "border border-muted-foreground/40")}/></div></div>)}</div><p className="mt-3 text-xs text-muted-foreground">● Verde: dose registrada · ● Âmbar: check-in. Datas sem ponto permanecem sem informação. A janela móvel pode conter dias parciais nas extremidades.</p><div className="mt-3 flex flex-wrap gap-2"><Button variant="outline" size="sm" asChild><Link to="/inteligencia">Registrar por texto</Link></Button><Button variant="outline" size="sm" asChild><Link to="/diario">Abrir diário</Link></Button><Button variant="outline" size="sm" asChild><Link to="/pacientes">Conferir esquema e estoque</Link></Button></div></section>
        <section className="rounded-xl border bg-card p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">Como os domínios evoluíram?</h3><p className="mt-1 text-xs text-muted-foreground">Últimos {days} dias comparados aos {days} anteriores. Medianas, com número de respostas e contexto preservados.</p></div><div className="flex flex-wrap gap-1">{[["basal", "Ao despertar"], ["livre", "Registros livres"], ["night", "Diário do sono"]].map(([kind, label]) => <Button key={kind} size="sm" variant={comparisonKind === kind ? "default" : "outline"} onClick={() => setComparisonKind(kind)}>{label}</Button>)}</div></div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">{comparisons.filter(c => c.kind === comparisonKind).map(c => <article key={c.kind + c.key} className="rounded-lg bg-muted/35 p-3"><div className="flex justify-between gap-2 text-sm"><strong>{c.label}</strong><span className="text-xs text-muted-foreground">n={c.beforeCount}/{c.afterCount}</span></div><p className="my-2 text-lg font-semibold tabular-nums">{c.before ?? "—"} <span className="text-muted-foreground">→</span> {c.after ?? "—"} <span className="text-xs font-normal text-muted-foreground">{c.unit}</span></p>{c.delta !== null && <p className="text-xs">Diferença {c.delta > 0 ? "+" : ""}{c.delta.toLocaleString("pt-BR")} {c.unit === "h" ? "h" : "pontos"}{c.direction ? " · mais alto = " + (c.direction === "up" ? "maior capacidade / atributo favorável" : "maior intensidade do sintoma") : ""}</p>}<p className="mt-2 text-xs text-muted-foreground">{c.reason}</p></article>)}</div>
          {!comparisons.some(c => c.kind === comparisonKind) && <p className="py-5 text-sm text-muted-foreground">Ainda não há indicadores preenchidos nesse tipo de registro e período. Nenhuma nota foi estimada.</p>}
        </section>
        {coverage.incompleteDoses > 0 && <section className="rounded-xl border bg-card p-4"><h3 className="text-sm font-semibold">{coverage.incompleteDoses} exposição(ões) com dados a conferir</h3><p className="mt-1 text-xs text-muted-foreground">Quantidade, via ou apresentação incompletas limitam a interpretação temporal. Confira no registro original.</p><Button className="mt-3" size="sm" variant="outline" asChild><Link to="/exposicoes">Revisar exposições</Link></Button></section>}
        {!!coverage.checks.length && onAnalyzeTime && <section className="rounded-xl border bg-card p-4"><h3 className="mb-3 text-sm font-semibold">Voltar ao contexto de uma observação</h3>{[...coverage.checks].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3).map(c => <button key={c.id} className="flex w-full items-center justify-between gap-3 border-t py-3 text-left text-xs" onClick={() => onAnalyzeTime(c.at)}><span><strong>{c.sleep && typeof c.sleep === "object" && !Array.isArray(c.sleep) && c.sleep.diary === "night" ? "Sono" : c.kind === "basal" ? "Basal" : "Livre"} · {clinicalDateTime(c.at)}</strong><span className="mt-1 block text-muted-foreground">Ler exposições e interações naquele horário</span></span><ArrowRight className="size-4 text-primary"/></button>)}</section>}
      </TabsContent>
      {(Object.keys(WORKBENCH_KINDS) as WorkbenchKind[]).map(kind => <TabsContent key={kind} value={kind} className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-3 py-2"><p className="max-w-xl text-sm text-muted-foreground">{DESCRIPTIONS[kind]}</p><Button size="sm" disabled={!!editing} onClick={() => open(kind)}><Plus className="size-4"/>Adicionar</Button></div>{records.filter(r => r.kind === kind).map(item => <WorkbenchCard key={item.row.id} item={item} onEdit={() => { if (!editing) edit(item); }}/>) }{!records.some(r => r.kind === kind) && !editing && <div className="rounded-xl border border-dashed p-8 text-center"><p className="text-sm text-muted-foreground">Seu primeiro acompanhamento ficará aqui, com espaço para revisão e novas evidências.</p><Button className="mt-4" variant="outline" onClick={() => open(kind)}>Criar {WORKBENCH_KINDS[kind].label.toLowerCase()}</Button></div>}{kind === "adherence" && <p className="text-xs text-muted-foreground">Apoio individualizado às dificuldades e preferências relatadas. <a className="underline" href="https://www.nice.org.uk/guidance/cg76/chapter/Recommendations" target="_blank" rel="noreferrer">Referência: NICE CG76, apoio à adesão.</a></p>}</TabsContent>)}
      <TabsContent value="report" className="space-y-4"><section className="rounded-xl border bg-card p-5"><FileText className="mb-3 size-6 text-primary"/><h3 className="text-lg font-semibold">Resumo para a próxima consulta</h3><p className="mt-2 max-w-2xl text-sm text-muted-foreground">Reúne o cadastro atual do tratamento, administrações registradas, sintomas, sono, hipóteses e decisões. O arquivo estruturado também preserva administrações anteriores para reconstruir exposição residual.</p><p className="mt-2 text-xs text-muted-foreground">Período selecionado: {days} dias até {clinicalDateTime(referenceTime)}. Confira as fontes e acrescente sua interpretação antes de compartilhar.</p><Button className="mt-4" disabled={inventory.isLoading || !!inventory.error} onClick={makeReport}><FileText className="size-4"/>{report ? "Gerar nova versão" : "Gerar resumo"}</Button>{inventory.error && <p role="alert" className="mt-2 text-xs">Conferir o tratamento: {String(inventory.error)}</p>}</section>
        {report && report.patientId === patient.id && <section className="rounded-xl border bg-card p-4"><label className="block text-sm font-medium">Texto para revisão<Textarea className="mt-2 min-h-96 font-mono text-xs" value={report.text} onChange={e => setReport({ ...report, text: e.target.value })}/></label><div className="mt-3 flex flex-wrap gap-2"><Button variant="outline" onClick={() => download("resumo-clinico-" + clinicalDate(report.generatedAt) + ".md", report.text, "text/markdown;charset=utf-8")}><Download className="size-4"/>Baixar resumo</Button><Button variant="outline" onClick={() => download("passagem-clinica-" + clinicalDate(report.generatedAt) + ".json", JSON.stringify(report.data, null, 2), "application/json")}><Download className="size-4"/>Exportar dados e parâmetros</Button></div><p className="mt-3 text-xs text-muted-foreground">Versão gerada em {clinicalDateTime(report.generatedAt)}. Edições neste texto não alteram o prontuário nem o JSON. Os arquivos são baixados no dispositivo; o aplicativo não envia o resumo a terceiros.</p></section>}
      </TabsContent>
    </Tabs>
  </div>;
}
