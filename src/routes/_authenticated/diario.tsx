import { useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Archive, ArrowUpRight, BookOpen, CalendarDays, Moon, Pencil, Search, SlidersHorizontal, Star, Sunrise, Trash2, Waves } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ConfirmButton, LoadingBlock } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { requireAccountPatient } from "@/lib/db/account-patient";
import { deleteRow, updateRow, useMutate, type JournalRow } from "@/lib/db/workspace";
import { object } from "@/lib/engine/treatment-checkin";
import { previousDay } from "@/lib/engine/night-diary";
import { CLINICAL_ZONE, clinicalDate, clinicalDateTime as fmtDateTime, journalDayOffset } from "@/components/journal/journal-time";
import { MoodCheckinDialog } from "@/components/journal/MoodCheckinDialog";
import { JournalEntryDialog, type TimedNote } from "@/components/journal/JournalEntryDialog";
import { CheckinTimelineCard } from "@/components/journal/CheckinTimelineCard";
import { JournalChoices, MOOD_STATES } from "@/components/journal/JournalControls";
import { journalFeed, type JournalFeedFilter, type JournalFeedItem } from "@/components/journal/journal-feed";

export const Route = createFileRoute("/_authenticated/diario")({
  head: () => ({ meta: [{ title: "Diário — Norte Clinical Sync" }, { name: "description", content: "Um espaço para observar o momento, escrever e revisitar seu percurso." }] }),
  component: JournalPage,
});

function JournalPage() {
  const { ws, patient, isLoading } = useApp(), mutate = useMutate();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<JournalFeedFilter["kind"]>("all");
  const [favorites, setFavorites] = useState(false), [archived, setArchived] = useState(false);
  const [limit, setLimit] = useState(20);
  const locks = useRef(new Set<string>());
  const feed = useMemo(() => journalFeed(ws.journal, ws.checkins, { query, kind, favorites, archived }), [ws.journal, ws.checkins, query, kind, favorites, archived]);
  const checks = ws.checkins.filter(row => object(row.sleep).diary !== "night").sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const today = clinicalDate(Date.now());
  const week = Array.from({ length: 7 }, (_, index) => journalDayOffset(today, index - 6));
  const groups = new Map<string, JournalFeedItem[]>();
  for (const item of feed.slice(0, limit)) { const day = clinicalDate(item.at); groups.set(day, [...groups.get(day) ?? [], item]); }
  const dayLabel = (day: string) => day === today ? "Hoje" : day === previousDay(today) ? "Ontem" : new Date(day + "T12:00:00Z").toLocaleDateString("pt-BR", { timeZone: "UTC", day: "numeric", month: "long", ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" as const } : {}) });
  async function changeEntry(row: JournalRow, changes: Partial<JournalRow> | "delete") {
    if (!patient || locks.current.has(row.id)) return;
    locks.current.add(row.id);
    try {
      if ((await requireAccountPatient()).id !== patient.id) throw new Error("O prontuário ativo mudou. Reabra o diário correto.");
      if (!ws.journal.some(item => item.id === row.id)) throw new Error("Este relato não pertence ao prontuário ativo.");
      if (changes === "delete") await mutate(() => deleteRow("journal_entries", row.id));
      else await mutate(() => updateRow("journal_entries", row.id, changes, row.updated_at));
    } catch (error) { toast.error((error as Error).message); }
    finally { locks.current.delete(row.id); }
  }
  if (isLoading) return <LoadingBlock/>;
  return <div className="mx-auto max-w-5xl space-y-7 pb-8">
    <header className="relative overflow-hidden rounded-3xl border border-border/70 bg-gradient-to-br from-primary/10 via-card/70 to-chart-5/5 p-5 sm:p-7">
      <div aria-hidden="true" className="pointer-events-none absolute -right-14 -top-14 size-44 rounded-full border-[28px] border-primary/5"/>
      <div className="relative flex flex-wrap items-start justify-between gap-4"><div className="max-w-xl"><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-primary">Um espaço para se observar</p><h1 className="mt-2 font-serif text-3xl font-medium tracking-tight sm:text-4xl">Seu diário de humor</h1><p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">Guarde um momento, uma mudança ou uma história. Você escolhe o quanto quer registrar.</p></div><Button asChild variant="ghost" size="sm" className="rounded-full bg-background/40 text-xs"><Link to="/diario-sono"><Moon className="size-3.5"/>Diário do sono<ArrowUpRight className="size-3"/></Link></Button></div>
      <div className="relative mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        <MoodCheckinDialog initialMode="basal" trigger={<Button type="button" variant="outline" className="h-auto min-h-24 justify-start gap-3 rounded-2xl border-border/60 bg-background/70 p-3.5 text-left whitespace-normal hover:bg-primary/5"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-chart-2/10 text-chart-2"><Sunrise className="size-5"/></span><span><span className="block text-sm font-semibold">Ao acordar</span><span className="mt-1 block text-[11px] font-normal leading-relaxed text-muted-foreground">Sono e começo do dia</span></span></Button>}/>
        <MoodCheckinDialog initialMode="livre" trigger={<Button type="button" variant="outline" className="h-auto min-h-24 justify-start gap-3 rounded-2xl border-border/60 bg-background/70 p-3.5 text-left whitespace-normal hover:bg-primary/5"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Waves className="size-5"/></span><span><span className="block text-sm font-semibold">Neste momento</span><span className="mt-1 block text-[11px] font-normal leading-relaxed text-muted-foreground">Um check-in livre</span></span></Button>}/>
        <MoodCheckinDialog initialMode="livre" initialPurpose="Após ajuste" trigger={<Button type="button" variant="outline" className="col-span-2 h-auto min-h-20 justify-start gap-3 rounded-2xl border-border/60 bg-background/70 p-3.5 text-left whitespace-normal hover:bg-primary/5 sm:col-span-1 sm:min-h-24"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-chart-5/10 text-chart-5"><SlidersHorizontal className="size-5"/></span><span><span className="block text-sm font-semibold">Após um ajuste</span><span className="mt-1 block text-[11px] font-normal leading-relaxed text-muted-foreground">O que mudou no tratamento</span></span></Button>}/>
      </div>
      <div className="relative mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-[11px] text-muted-foreground">Uma observação já é um começo. Os detalhes são opcionais.</p><JournalEntryDialog trigger={<Button className="min-h-11 rounded-xl"><BookOpen className="size-4"/>Escrever um relato</Button>}/></div>
    </header>

    <section className="rounded-3xl border border-border/60 bg-card/30 p-4 sm:px-6" aria-label="Últimos sete dias de humor">
      <div className="mb-4 flex items-center justify-between gap-2"><h2 className="font-serif text-lg">Os últimos dias, do seu jeito</h2><span className="text-[10px] text-muted-foreground">Último estado informado</span></div>
      <div className="grid grid-cols-7 gap-1.5">{week.map(day => { const dayChecks = checks.filter(row => clinicalDate(row.at) === day); const last = dayChecks.find(row => MOOD_STATES.some(state => state.value === row.overall)); const mood = MOOD_STATES.find(state => state.value === last?.overall); return <div key={day} className={"flex min-w-0 flex-col items-center gap-2 rounded-2xl px-1 py-3 " + (day === today ? "bg-primary/5 ring-1 ring-primary/25" : "bg-background/50")}>
        <span className="text-[10px] text-muted-foreground">{new Date(day + "T12:00:00Z").toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "short" }).replace(".", "")}</span>{mood ? <mood.icon className={"size-6 " + mood.color} strokeWidth={1.5} aria-label={mood.label}/> : <span className="flex size-6 items-center justify-center text-muted-foreground" aria-label="Sem estado informado">—</span>}<span className="text-[10px] text-muted-foreground">{day.slice(8)}</span><span className="text-[9px] text-muted-foreground">{dayChecks.length ? dayChecks.length + " reg." : ""}</span>
      </div>; })}</div><p className="mt-3 text-[10px] leading-relaxed text-muted-foreground">Cada ícone vem de uma escolha registrada. Um dia sem informação continua sem avaliação.</p>
    </section>

    <section aria-label="Histórico do diário" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-muted-foreground">Seu percurso</p><h2 className="mt-1 font-serif text-2xl">Revisitar os momentos</h2></div><span className="text-xs text-muted-foreground">{feed.length} registro(s) · São Paulo</span></div>
      <div className="space-y-3 rounded-2xl border border-border/60 bg-card/30 p-3"><div className="relative"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" aria-hidden="true"/><Input aria-label="Buscar no diário" className="h-10 rounded-xl border-border/70 bg-background pl-9" placeholder="Encontre uma palavra, um tema, um momento…" value={query} onChange={event => setQuery(event.target.value)}/></div>
        <div className="flex flex-wrap items-center justify-between gap-2"><JournalChoices label="Tipo de registro" value={kind} onChange={next => { setKind(next as JournalFeedFilter["kind"]); if (next === "checkin") { setFavorites(false); setArchived(false); } }} options={[{ value: "all", label: "Todos" }, { value: "checkin", label: "Check-ins" }, { value: "narrative", label: "Relatos" }]}/><div className="flex gap-1"><Button variant="ghost" size="sm" className={"min-h-10 rounded-full text-xs " + (favorites ? "bg-chart-2/10 text-chart-2" : "text-muted-foreground")} aria-pressed={favorites} onClick={() => { setFavorites(!favorites); setKind("all"); }}><Star className="size-3.5"/>Favoritos</Button><Button variant="ghost" size="sm" className={"min-h-10 rounded-full text-xs " + (archived ? "bg-muted text-foreground" : "text-muted-foreground")} aria-pressed={archived} onClick={() => { setArchived(!archived); setKind("all"); }}><Archive className="size-3.5"/>{archived ? "Arquivados" : "Arquivo"}</Button></div></div>
      </div>
      {feed.length === 0 ? <div className="rounded-3xl border border-dashed border-border p-8 text-center"><BookOpen className="mx-auto mb-3 size-8 text-primary" strokeWidth={1.5} aria-hidden="true"/><h3 className="font-serif text-2xl">{query || favorites || archived ? "Nenhum momento com esses filtros" : "Seu diário começa com um momento"}</h3><p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">{query || favorites || archived ? "Mude a busca ou os filtros para revisitar outros registros." : "Não precisa ter o dia inteiro organizado. Um check-in breve ou algumas palavras já podem fazer parte do seu percurso."}</p></div>
        : <div className="space-y-7">{[...groups].map(([day, items]) => <section key={day} aria-label={"Registros de " + dayLabel(day)}><div className="mb-3 flex items-center gap-2"><CalendarDays className="size-3.5 text-primary" aria-hidden="true"/><h3 className="text-xs font-semibold">{dayLabel(day)}</h3><span className="h-px flex-1 bg-border/60"/></div><div className="space-y-3 border-l border-border/70 pl-3 sm:pl-5">{items.map(item => item.kind === "checkin" ? <CheckinTimelineCard key={item.key} entry={item.row}/> : (() => {
          const row = item.row; const notes = (Array.isArray(row.timed_notes) ? row.timed_notes : []) as TimedNote[]; const ratings = Object.entries(object(row.ratings)).filter((pair): pair is [string, number] => typeof pair[1] === "number" && Number.isFinite(pair[1]));
          return <article key={item.key} className="overflow-hidden rounded-2xl border border-border/70 bg-card/70"><div className="space-y-3 p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-2"><div className="flex items-center gap-2"><span className="flex size-9 items-center justify-center rounded-xl bg-chart-5/10 text-chart-5"><BookOpen className="size-4" aria-hidden="true"/></span><div><p className="text-xs font-semibold">Relato livre</p><p className="text-[10px] text-muted-foreground">{new Date(row.at).toLocaleTimeString("pt-BR", { timeZone: CLINICAL_ZONE, hour: "2-digit", minute: "2-digit" })}{row.location ? " · " + row.location : ""}</p></div></div><div className="flex gap-0.5"><Button size="icon" variant="ghost" className="size-10 rounded-xl" aria-label={row.is_favorite ? "Remover dos favoritos" : "Marcar como favorito"} onClick={() => void changeEntry(row, { is_favorite: !row.is_favorite })}><Star className={"size-4 " + (row.is_favorite ? "fill-current text-chart-2" : "text-muted-foreground")}/></Button><JournalEntryDialog entry={row} trigger={<Button size="icon" variant="ghost" className="size-10 rounded-xl" aria-label="Editar relato"><Pencil className="size-4"/></Button>}/><Button size="icon" variant="ghost" className="size-10 rounded-xl" aria-label={row.archived ? "Restaurar relato" : "Arquivar relato"} onClick={() => void changeEntry(row, { archived: !row.archived })}><Archive className="size-4 text-muted-foreground"/></Button></div></div><h3 className="font-serif text-xl">{row.title || "Um relato do dia"}</h3>{row.body && <p className="line-clamp-4 whitespace-pre-wrap text-sm leading-relaxed">{row.body}</p>}<div className="flex flex-wrap gap-1.5">{ratings.slice(0, 4).map(([key, number]) => <span key={key} className="rounded-full bg-muted/70 px-2.5 py-1 text-[10px]">{key} <span className="font-data">{Number((number / 10).toFixed(4))}/10</span></span>)}{row.tags.map(tag => <Badge key={tag} variant="outline" className="rounded-full text-[10px]">{tag}</Badge>)}</div></div>
            <details className="border-t border-border/50 bg-background/20"><summary className="cursor-pointer px-4 py-3 text-xs font-medium text-muted-foreground sm:px-5">Ler e revisar o relato completo</summary><div className="space-y-3 px-4 pb-4 sm:px-5"><p className="text-[10px] text-muted-foreground">{fmtDateTime(row.at)} · {row.data_nature}{ratings.length ? " · Cartões em 0–10; histórico original em 0–100." : ""}</p>{row.body && <p className="whitespace-pre-wrap text-sm leading-relaxed">{row.body}</p>}{notes.length > 0 && <ul className="space-y-2 border-l-2 border-primary/30 pl-3 text-xs">{notes.map((note, index) => <li key={index}><span className="font-data text-muted-foreground">{fmtDateTime(note.at)}</span><p className="mt-1 whitespace-pre-wrap">{note.text}</p></li>)}</ul>}{ratings.length > 0 && <div className="flex flex-wrap gap-1.5">{ratings.map(([key, number]) => <Badge key={key} variant="secondary" className="rounded-full text-[10px]">{key}: {number}/100</Badge>)}</div>}<div className="flex justify-end"><ConfirmButton variant="ghost" size="sm" title="Excluir este relato?" description="O texto e as avaliações desta entrada serão excluídos." onConfirm={() => changeEntry(row, "delete")}><Trash2 className="size-3.5"/>Excluir relato</ConfirmButton></div></div></details>
          </article>;
        })())}</div></section>)}</div>}
      {feed.length > limit && <Button variant="outline" className="min-h-11 w-full rounded-xl" onClick={() => setLimit(previous => previous + 20)}>Revisitar momentos anteriores</Button>}
    </section>
  </div>;
}
