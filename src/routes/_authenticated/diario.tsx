import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Archive, Pencil, Plus, Search, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ConfirmButton, EffectSlider, EmptyState, Field, ListInput, LoadingBlock, PageHeader } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { MoodCheckinDialog } from "@/components/journal/MoodCheckinDialog";
import { deleteRow, insertRow, updateRow, useMutate, type JournalRow } from "@/lib/db/workspace";
import { DATA_NATURES, normalize } from "@/lib/domain";
import { fmtDateTime, fromLocalInput, toLocalInput } from "@/lib/format";
import { object, readFrame } from "@/lib/engine/treatment-checkin";
import { CLINICAL_SCORE_FIELDS } from "@/lib/engine/longitudinal-checkins";

export const Route = createFileRoute("/_authenticated/diario")({
  head: () => ({ meta: [{ title: "Diário — Norte Clinical Sync" }, { name: "description", content: "Diário clínico com notas temporizadas e avaliações 0–100." }] }),
  component: JournalPage,
});

type TimedNote = { at: string; text: string };
const RATING_KEYS = ["Bem-estar", "Ansiedade", "Energia", "Foco", "Tristeza", "Irritabilidade", "Prazer", "Motivação", "Ruminação", "Impulsividade", "Solidão", "Prejuízo nas atividades"];

function JournalDialog({ entry, trigger }: { entry?: JournalRow; trigger: ReactNode }) {
  const {patient}=useApp();
  const mutate = useMutate();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState<Partial<JournalRow>>({});
  const [reason, setReason] = useState("");
  useEffect(() => { if (open) { setV(entry ? { ...entry } : { at: new Date().toISOString(), title: "", body: "", tags: [], ratings: {}, timed_notes: [], data_nature: "relatado", location: "" }); setReason(""); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const notes = (Array.isArray(v.timed_notes) ? v.timed_notes : []) as TimedNote[];
  const ratings = (v.ratings && typeof v.ratings === "object" && !Array.isArray(v.ratings) ? v.ratings : {}) as Record<string, number>;
  const save = async () => {
    if (!String(v.title ?? "").trim() && !String(v.body ?? "").trim()) { toast.error("Escreva um título ou texto."); return; }
    const p: Partial<JournalRow> = { ...v };
    for (const k of ["id", "user_id", "created_at", "updated_at"] as const) delete p[k];
    if(!patient){toast.error("Selecione o paciente para registrar o relato.");return;}
    if(!entry){p.source_system="mood_diary";p.legacy_payload={patient_id:patient.id};}
    if (entry) p.change_reason = reason || null;
    try { await mutate(() => (entry ? updateRow("journal_entries", entry.id, p) : insertRow("journal_entries", p as never))); toast.success("Entrada salva."); setOpen(false); } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle className="font-serif text-xl">{entry ? "Editar entrada" : "Nova entrada do diário"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Título"><Input value={v.title ?? ""} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
          <Field label="Data e horário"><Input type="datetime-local" value={toLocalInput(v.at)} onChange={(e) => e.target.value && setV({ ...v, at: fromLocalInput(e.target.value) })} /></Field>
          <Field label="Relato livre · como foi seu dia?" className="sm:col-span-2"><Textarea rows={6} value={v.body ?? ""} onChange={(e) => setV({ ...v, body: e.target.value })} /></Field>
          <Field label="Local"><Input value={v.location ?? ""} onChange={(e) => setV({ ...v, location: e.target.value })} /></Field>
          <Field label="Natureza"><select className="h-9 w-full rounded-md border border-input bg-card px-2 text-sm" value={v.data_nature ?? "relatado"} onChange={(e) => setV({ ...v, data_nature: e.target.value })}>{DATA_NATURES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select></Field>
          <Field label="Tags" className="sm:col-span-2"><ListInput value={v.tags ?? []} onChange={(t) => setV({ ...v, tags: t })} /></Field>
        </div>
        <div>
          <p className="eyebrow mb-2">Autoavaliação opcional · 0 = mínimo, 100 = máximo de cada item</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {[...new Set([...RATING_KEYS, ...Object.keys(ratings)])].map((k) => (
              ratings[k] === undefined
                ? <button key={k} type="button" className="rounded-md border border-dashed border-border p-2 text-left text-sm text-muted-foreground hover:border-primary" onClick={() => setV({ ...v, ratings: { ...ratings, [k]: 50 } })}>+ {k}</button>
                : <EffectSlider key={k} name={k} value={ratings[k]!} onChange={(n) => setV({ ...v, ratings: { ...ratings, [k]: n } })} onRemove={() => { const r = { ...ratings }; delete r[k]; setV({ ...v, ratings: r }); }} />
            ))}
          </div>
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between"><p className="eyebrow">Notas temporizadas</p><Button size="sm" variant="outline" onClick={() => setV({ ...v, timed_notes: [...notes, { at: new Date().toISOString(), text: "" }] })}><Plus />Nota</Button></div>
          {notes.map((n, i) => (
            <div key={i} className="mb-2 flex gap-2">
              <Input type="datetime-local" className="w-52" value={toLocalInput(n.at)} onChange={(e) => e.target.value && setV({ ...v, timed_notes: notes.map((x, j) => (j === i ? { ...x, at: fromLocalInput(e.target.value) } : x)) })} />
              <Input value={n.text} onChange={(e) => setV({ ...v, timed_notes: notes.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
              <Button size="icon" variant="ghost" onClick={() => setV({ ...v, timed_notes: notes.filter((_, j) => j !== i) })}><Trash2 /></Button>
            </div>
          ))}
        </div>
        {entry && <Field label="Motivo da alteração"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button><Button onClick={save}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function JournalPage() {
  const { ws, isLoading } = useApp();
  const moodChecks=ws.checkins.filter(c=>!(c.sleep && typeof c.sleep==='object' && !Array.isArray(c.sleep) && c.sleep.diary==='night'));
  const mutate = useMutate();
  const [q, setQ] = useState("");
  const [fav, setFav] = useState(false);
  const [archived, setArchived] = useState(false);
  const list = useMemo(() => {
    const nq = normalize(q);
    return ws.journal.filter((j) => j.archived === archived && (!fav || j.is_favorite) && (!nq || normalize([j.title, j.body, j.location, ...j.tags].join(" ")).includes(nq))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }, [ws.journal, q, fav, archived]);
  if (isLoading) return <LoadingBlock />;
  return (
    <div>
      <PageHeader eyebrow="Registro narrativo" title="Diário do humor" description="Escreva livremente e avalie como se sentiu e como isso afetou suas atividades."
        actions={<div className="flex flex-wrap gap-2"><MoodCheckinDialog initialMode="basal" trigger={<Button variant="secondary">+ Check-in basal</Button>}/><MoodCheckinDialog initialMode="livre" trigger={<Button variant="outline">+ Check-in livre</Button>}/><JournalDialog trigger={<Button><Plus />Nova entrada</Button>} /></div>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-64 flex-1"><Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" /><Input className="pl-8" placeholder="Buscar no diário" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Button variant={fav ? "secondary" : "ghost"} onClick={() => setFav(!fav)}><Star />Favoritas</Button>
        <Button variant={archived ? "secondary" : "ghost"} onClick={() => setArchived(!archived)}><Archive />{archived ? "Arquivadas" : "Ativas"}</Button>
      </div>
      <section className="mb-5 rounded-lg border border-border p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 className="font-serif text-lg font-semibold">Check-ins de humor</h2><span className="text-xs text-muted-foreground">{moodChecks.length} check-ins registrados</span></div>
        {!moodChecks.length?<p className="text-sm text-muted-foreground">Nenhum check-in. Registre um basal ao acordar e quantos check-ins livres desejar, sem sessão.</p>:
          <div className="grid gap-2 md:grid-cols-2">{[...moodChecks].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,20).map(c=>{
            const scores=(c.scores&&typeof c.scores==="object"&&!Array.isArray(c.scores))?c.scores as Record<string,unknown>:{};
            const sleep=(c.sleep&&typeof c.sleep==="object"&&!Array.isArray(c.sleep))?c.sleep as Record<string,unknown>:{};
            const clinical=object(sleep.clinical),frame=readFrame(c.sleep);
            const summary=typeof clinical.summary==="string"?clinical.summary.trim():"";
            const stateLabel:Record<string,string>={bem:"Bem",regular:"Regular",mal:"Mal",muito_mal:"Muito mal",nao_avaliado:"Estado não informado"};
            const promptLabel:Record<string,string>={estado_atual:"Estado atual",mudanca:"Mudança percebida",efeito:"Efeito ou incômodo",evento:"Acontecimento"};
            const purpose=typeof clinical.purpose==="string"&&clinical.purpose!=="Basal"?clinical.purpose:"";
            return <article key={c.id} className="rounded border border-border p-3 text-sm">
              <p className="font-data text-xs text-muted-foreground">{fmtDateTime(c.at)} · {c.kind}</p>
              <p className="mt-1 font-semibold">{c.kind==="basal"?"Basal ao despertar":c.kind==="livre"?"Check-in livre":"Check-in legado"} · {stateLabel[c.overall]||c.overall||"Estado não informado"}</p>
              <MoodCheckinDialog entry={c} trigger={<Button size="sm" variant="outline" className="mt-2">Editar check-in</Button>}/>
              {(purpose||typeof clinical.free_prompt==="string")&&<p className="text-xs text-muted-foreground">{[purpose,promptLabel[String(clinical.free_prompt??"")]].filter(Boolean).join(" · ")}</p>}
              {summary?<p className="mt-2 whitespace-pre-wrap text-xs">{summary}</p>:<>
                <p className="text-xs text-muted-foreground">{Object.entries(scores).filter(([,v])=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=100).map(([k,v])=>(frame?.questions.find(q=>q.key===k)?.label||CLINICAL_SCORE_FIELDS[k]?.label||k.replace(/_/g," "))+": "+String(v)+"/100").join(" · ")}</p>
                {c.kind==="basal"&&typeof clinical.morning_dose_context==="string"&&clinical.morning_dose_context&&<p className="text-xs">{clinical.morning_dose_context}</p>}
                {typeof clinical.note==="string"&&clinical.note.trim()&&<p className="mt-1 text-xs">Observação clínica · {clinical.note}</p>}
                {typeof clinical.effect_summary==="string"&&clinical.effect_summary.trim()&&<p className="mt-1 text-xs">Resumo dos efeitos · {clinical.effect_summary}</p>}
                {c.notes&&<p className="mt-1 whitespace-pre-wrap text-xs">{c.notes}</p>}
              </>}
              {frame&&<details className="mt-2 text-xs"><summary>Tratamentos e exposições no horário do registro</summary>
                {frame.meds.map(m=><p key={m.id} className="mt-1"><strong>{m.name}</strong> · {m.regimen}{frame.attributions[m.id]?" · Percepção relatada: "+frame.attributions[m.id]:""}</p>)}
                {!frame.meds.length&&<p>Sem tratamento incluído no contexto registrado.</p>}
                {frame.exposures.map(d=><p key={d.id} className="mt-1">{fmtDateTime(d.at)} · {d.name} · {d.dose} · {d.pk} · {d.pd}</p>)}
                {!frame.exposures.length&&<p>Sem administração rastreada neste contexto; ausência de registro não confirma ausência de exposição.</p>}
              </details>}
            </article>;
          })}</div>}
      </section>
      {list.length === 0 ? <EmptyState title={ws.journal.length ? "Nenhuma entrada com esses filtros." : "O diário está vazio."} /> : (
        <div className="space-y-3">
          {list.map((j) => {
            const notes = (Array.isArray(j.timed_notes) ? j.timed_notes : []) as TimedNote[];
            const ratings = (j.ratings && typeof j.ratings === "object" && !Array.isArray(j.ratings) ? j.ratings : {}) as Record<string, number>;
            return (
              <article key={j.id} className="card-lab p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div><p className="font-data text-xs text-muted-foreground">{fmtDateTime(j.at)}{j.location ? ` · ${j.location}` : ""}</p><h3 className="font-serif text-lg font-semibold">{j.title || "Sem título"}</h3></div>
                  <div className="flex gap-1">
                    <Button size="icon" variant="ghost" aria-label="Favorita" onClick={() => mutate(() => updateRow("journal_entries", j.id, { is_favorite: !j.is_favorite })).catch((e) => toast.error(e.message))}><Star className={j.is_favorite ? "fill-current text-sev-attention" : ""} /></Button>
                    <JournalDialog entry={j} trigger={<Button size="icon" variant="ghost" aria-label="Editar"><Pencil /></Button>} />
                    <Button size="icon" variant="ghost" aria-label="Arquivar" onClick={() => mutate(() => updateRow("journal_entries", j.id, { archived: !j.archived })).catch((e) => toast.error(e.message))}><Archive /></Button>
                    <ConfirmButton variant="ghost" size="icon" title="Excluir entrada?" onConfirm={async () => { try { await mutate(() => deleteRow("journal_entries", j.id)); } catch (e) { toast.error((e as Error).message); } }}><Trash2 /></ConfirmButton>
                  </div>
                </div>
                {j.body && <p className="mt-2 whitespace-pre-wrap text-sm">{j.body}</p>}
                {notes.length > 0 && <ul className="mt-2 space-y-0.5 border-l-2 border-primary/40 pl-3 text-sm">{notes.map((n, i) => <li key={i}><span className="font-data text-xs text-muted-foreground">{new Date(n.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span> {n.text}</li>)}</ul>}
                <div className="mt-2 flex flex-wrap gap-1">{Object.entries(ratings).map(([k, n]) => <Badge key={k} variant="secondary" className="font-data">{k} {n}</Badge>)}{j.tags.map((t) => <Badge key={t} variant="outline">{t}</Badge>)}<Badge variant="outline" className="text-[10px]">{j.data_nature}</Badge></div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
