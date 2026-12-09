import { PatientAnalysisGate } from "@/components/patients/PatientAnalysisGate";
import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Activity, BookOpen, FlaskConical, HeartPulse, Network, Sparkles, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { EmptyState, KeyValue, LoadingBlock, PageHeader, Section } from "@/components/kit";
import { DoseDialog } from "@/components/doses/DoseDialog";
import { AuditTrail } from "@/components/AuditTrail";
import { useApp } from "@/lib/db/use-app";
import { buildTimeline, KIND_LABEL, type TimelineEvent, type TimelineKind } from "@/lib/engine/timeline";
import { clinicalDate,clinicalDateTime as fmtDateTime,CLINICAL_ZONE } from "@/lib/engine/clinical-workbench";
import { normalize, positionLabel } from "@/lib/domain";

export const Route = createFileRoute("/_authenticated/linha-do-tempo")({
  validateSearch:(s:Record<string,unknown>):{day?:string}=>({day:typeof s.day==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s.day)?s.day:undefined}),
  head: () => ({ meta: [{ title: "Linha do tempo — Norte Clinical Sync" }, { name: "description", content: "Doses, sinais vitais, sintomas, efeitos, diário e interações em uma só linha do tempo." }] }),
  component: ()=><PatientAnalysisGate area="Linha do tempo"><TimelinePage/></PatientAnalysisGate>,
});

const ICON: Record<TimelineKind, typeof Activity> = { dose: FlaskConical, vital: HeartPulse, symptom: Stethoscope, journal: BookOpen, effect: Sparkles, assessment: Network, orthostatic: Activity, checkin:BookOpen };
const TONE: Record<TimelineKind, string> = { dose: "bg-pk text-primary-foreground", vital: "bg-vital-bp text-primary-foreground", symptom: "bg-sev-moderate text-primary-foreground", journal: "bg-secondary text-secondary-foreground", effect: "bg-pd text-primary-foreground", assessment: "bg-sev-severe text-primary-foreground", orthostatic: "bg-muted text-foreground",checkin:"bg-secondary text-secondary-foreground" };

function TimelinePage() {
  const { ws, isLoading } = useApp();
  const all = useMemo(() => buildTimeline(ws), [ws]);
  const [kinds, setKinds] = useState<TimelineKind[]>([]);
  const search=Route.useSearch();
  const [from, setFrom] = useState(search.day??"");
  const [to, setTo] = useState(search.day??"");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<TimelineEvent | null>(null);
  const events = all
    .filter((e) => !kinds.length || kinds.includes(e.kind))
    .filter((e) => !from || clinicalDate(e.at) >= from)
    .filter((e) => !to || clinicalDate(e.at) <= to)
    .filter((e) => !q || normalize(`${e.title} ${e.detail}`).includes(normalize(q)));
  const byDay = useMemo(() => {
    const m = new Map<string, TimelineEvent[]>();
    for (const e of events) { const k = new Date(e.at).toLocaleDateString("pt-BR", { timeZone:CLINICAL_ZONE,weekday: "long", day: "2-digit", month: "long", year: "numeric" }); m.set(k, [...(m.get(k) ?? []), e]); }
    return [...m.entries()];
  }, [events]);

  if (isLoading) return <LoadingBlock />;
  return (
    <div>
      <PageHeader eyebrow="Visão longitudinal" title="Linha do tempo clínica" description={`Todos os registros em ordem cronológica, no fuso ${CLINICAL_ZONE}. Clique em um evento para ver detalhes e corrigir.`} />
      <div className="mb-4 flex flex-wrap gap-1.5">
        {(Object.keys(KIND_LABEL) as TimelineKind[]).map((k) => (
          <button key={k} onClick={() => setKinds(kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k])} className={`rounded-full border px-2.5 py-1 text-xs ${kinds.includes(k) ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{KIND_LABEL[k]} <span className="font-data">{all.filter((e) => e.kind === k).length}</span></button>
        ))}
      </div>
      <div className="mb-4 grid gap-2 sm:grid-cols-3"><Input placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} /><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="De" /><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Até" /></div>
      {events.length === 0 ? <EmptyState title="Nenhum evento." /> : byDay.map(([day, evs]) => (
        <section key={day} className="mb-6">
          <p className="eyebrow sticky top-0 z-10 mb-2 bg-background/90 py-1 capitalize backdrop-blur">{day}</p>
          <ol className="relative ml-3 border-l border-border">
            {evs.map((e) => { const Icon = ICON[e.kind]; return (
              <li key={`${e.kind}${e.id}`} className="mb-2 ml-5">
                <span className={`absolute -left-3 flex size-6 items-center justify-center rounded-full ${TONE[e.kind]}`}><Icon className="size-3.5" /></span>
                <button onClick={() => setSel(e)} className="w-full rounded-md border border-transparent px-2 py-1.5 text-left hover:border-border hover:bg-card">
                  <p className="text-sm"><span className="font-data mr-2 text-xs text-muted-foreground">{new Date(e.at).toLocaleTimeString("pt-BR", { timeZone:CLINICAL_ZONE,hour: "2-digit", minute: "2-digit" })}</span><span className="font-medium">{e.title}</span> <span className="text-xs text-muted-foreground">· {KIND_LABEL[e.kind]}</span></p>
                  {e.detail && <p className="truncate text-xs text-muted-foreground">{e.detail}</p>}
                  {e.flags.length > 0 && <div className="mt-0.5 flex gap-1">{e.flags.map((f) => <Badge key={f} variant="outline" className="text-[10px]">{f}</Badge>)}</div>}
                </button>
              </li>
            ); })}
          </ol>
        </section>
      ))}
      <Sheet open={!!sel} onOpenChange={(o) => !o && setSel(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">{sel && <EventDetail e={sel} />}</SheetContent>
      </Sheet>
    </div>
  );
}

function EventDetail({ e }: { e: TimelineEvent }) {
  const { ws } = useApp();
  const near = ws.vitals.concat().filter((v) => Math.abs(Date.parse(v.at) - Date.parse(e.at)) <= 6 * 3600_000 && v.id !== e.id).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const dose = e.kind === "dose" ? ws.doses.find((d) => d.id === e.id) : null;
  const vital = e.kind === "vital" ? ws.vitals.find((v) => v.id === e.id) : null;
  const link: Record<TimelineKind, string> = { dose: "/exposicoes", vital: "/sinais-vitais", symptom: "/linha-do-tempo", journal: "/diario", effect: "/exposicoes", assessment: "/interacoes", orthostatic: "/sinais-vitais",checkin:"/diario" };
  return (
    <>
      <SheetHeader><SheetTitle className="font-serif text-2xl">{e.title}</SheetTitle></SheetHeader>
      <div className="space-y-4 px-4 pb-8">
        <KeyValue items={[["Tipo", KIND_LABEL[e.kind]], ["Horário", fmtDateTime(e.at)], ["Detalhes", e.detail || "—"], ...(vital ? [["Posição", positionLabel(vital.position)] as [string, string], ["Notas", vital.notes || "—"] as [string, string]] : []), ...(dose ? [["Notas", dose.notes || "—"] as [string, string], ["Sintomas", dose.symptoms || "—"] as [string, string]] : [])]} />
        <div className="flex flex-wrap gap-2">
          {dose && <DoseDialog ws={ws} dose={dose} trigger={<Button size="sm">Editar / corrigir</Button>} />}
          <Button size="sm" variant="outline" asChild><Link to={link[e.kind]}>Abrir módulo</Link></Button>
          <Button size="sm" variant="outline" asChild><Link to="/interpretacao-clinica" search={{at:e.at}}>Interpretar este instante</Link></Button>
          <Button size="sm" variant="outline" asChild><Link to="/curvas" search={{at:e.at}}>Ver curvas neste instante</Link></Button>
          {e.substanceId && <Button size="sm" variant="outline" asChild><Link to="/substancias/$id" params={{ id: e.substanceId }}>Ficha</Link></Button>}
        </div>
        {near.length > 0 && <Section title="Sinais vitais ±6 h" description="Proximidade temporal, sem inferência causal.">
          <ul className="space-y-1 text-sm font-data">{near.map((v) => <li key={v.id}>{fmtDateTime(v.at)} · {[v.sys != null && `PA ${v.sys}/${v.dia}`, v.hr != null && `FC ${v.hr}`, v.spo2 != null && `SpO₂ ${v.spo2}%`].filter(Boolean).join(" · ")} · {positionLabel(v.position)}</li>)}</ul>
        </Section>}
        <Section title="Histórico"><AuditTrail recordId={e.id} /></Section>
      </div>
    </>
  );
}
