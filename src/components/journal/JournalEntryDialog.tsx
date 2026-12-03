import { useRef, useState, type ReactNode } from "react";
import { BookOpen, Check, Clock3, MapPin, Plus, SlidersHorizontal, Tag, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useApp } from "@/lib/db/use-app";
import { requireAccountPatient } from "@/lib/db/account-patient";
import { currentUser, insertRow, updateRow, useMutate, type JournalRow } from "@/lib/db/workspace";
import { DATA_NATURES } from "@/lib/domain";
import { journalInput as toLocalInput, parseClinicalInput } from "./journal-time";
import { object } from "@/lib/engine/treatment-checkin";
import { JournalDetails, JournalScaleToggle, JournalScoreInput, type JournalScale } from "./JournalControls";

export type TimedNote = { at: string; text: string; [key: string]: unknown };
const RATING_KEYS = ["Bem-estar", "Ansiedade", "Energia", "Foco", "Tristeza", "Irritabilidade", "Prazer", "Motivação", "Ruminação", "Impulsividade", "Solidão", "Prejuízo nas atividades"];

export function JournalEntryDialog({ entry, trigger }: { entry?: JournalRow; trigger: ReactNode }) {
  const { patient, ws } = useApp(), mutate = useMutate();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  const [owner, setOwner] = useState<string | null>(null);
  const [original, setOriginal] = useState<JournalRow | null>(null);
  const [draft, setDraft] = useState<Partial<JournalRow>>({});
  const [reason, setReason] = useState("");
  const [tags, setTags] = useState("");
  const [scale, setScale] = useState<JournalScale>("10");
  const [selectedRatings, setSelectedRatings] = useState<string[]>([]);
  const [ratingEdits, setRatingEdits] = useState<Record<string, string>>({});
  const lock = useRef(false);
  const ratings = object(draft.ratings);
  const notes = (Array.isArray(draft.timed_notes) ? draft.timed_notes : []) as TimedNote[];
  const changedPatient = Boolean(open && (!owner || owner !== patient?.id));
  const unavailable = Boolean(open && original && !ws.journal.some(row => row.id === original.id));
  const patch = (changes: Partial<JournalRow>) => setDraft(previous => ({ ...previous, ...changes }));

  async function save() {
    if (lock.current || !owner || changedPatient || unavailable) return;
    if (!draft.title?.trim() && !draft.body?.trim()) { toast.error("Escreva um título ou texto."); return; }
    if (!draft.at || !Number.isFinite(Date.parse(draft.at))) { toast.error("Confira a data e o horário do relato."); return; }
    const nextRatings = { ...ratings };
    for (const [key, raw] of Object.entries(ratingEdits)) {
      if (!raw.trim()) { delete nextRatings[key]; continue; }
      const number = Number(raw.replace(",", "."));
      if (!Number.isFinite(number) || number < 0 || number > 100) { toast.error("Confira as pontuações informadas."); return; }
      nextRatings[key] = number;
    }
    if (notes.some(note => !note || !Number.isFinite(Date.parse(note.at)))) { toast.error("Confira o horário das notas temporizadas."); return; }
    lock.current = true; setBusy(true);
    try {
      const active = await requireAccountPatient();
      if (active.id !== owner || active.id !== patient?.id) throw new Error("O prontuário ativo mudou. Reabra o relato no paciente correto.");
      const payload: Partial<JournalRow> = { ...draft, ratings: nextRatings as JournalRow["ratings"], tags: tags.split(/[;\n]/).map(value => value.trim()).filter(Boolean) };
      for (const key of ["id", "user_id", "created_at", "updated_at"] as const) delete payload[key];
      if (original) {
        if (!ws.journal.some(row => row.id === original.id)) throw new Error("Este relato não pertence ao prontuário ativo.");
        await mutate(() => updateRow("journal_entries", original.id, { ...payload, change_reason: reason.trim() || null }, original.updated_at));
      } else {
        const user = await currentUser();
        await mutate(() => insertRow("journal_entries", { ...payload, user_id: user.id, source_system: "mood_diary", legacy_payload: { patient_id: owner } }));
      }
      setOpen(false); toast.success("Relato guardado no diário.");
    } catch (error) { toast.error((error as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={next => {
    if (lock.current) return;
    if (next) {
      const row = entry ? ws.journal.find(item => item.id === entry.id) : null;
      if (!patient || entry && !row) { toast.error("Este relato não está disponível no prontuário ativo."); return; }
      const snapshot = row ? structuredClone(row) : null;
      const fresh = snapshot ?? { at: new Date().toISOString(), title: "", body: "", tags: [], ratings: {}, timed_notes: [], data_nature: "relatado", location: "" };
      setOwner(patient.id); setOriginal(snapshot); setDraft(fresh); setReason(""); setTags(fresh.tags.join("; ")); setRatingEdits({});
      setSelectedRatings(Object.entries(object(fresh.ratings)).filter(([, value]) => typeof value === "number" && Number.isFinite(value)).map(([key]) => key));
    }
    setOpen(next);
  }}>
    <DialogTrigger asChild>{trigger}</DialogTrigger>
    <DialogContent className="flex max-h-[94dvh] w-[calc(100%-1rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl p-0">
      <DialogHeader className="shrink-0 border-b border-border/70 bg-card/50 p-5 pr-12 text-left"><p className="mb-1 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.17em] text-primary"><BookOpen className="size-4" aria-hidden="true"/>Seu espaço de escrita</p><DialogTitle className="font-serif text-2xl font-medium">{original ? "Revisitar este relato" : "O que merece ficar registrado?"}</DialogTitle><DialogDescription className="text-xs">Você pode escrever pouco, escrever bastante ou voltar para ajustar depois.</DialogDescription></DialogHeader>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
        {changedPatient || unavailable ? <p role="alert" className="rounded-2xl border p-4 text-sm">O prontuário ativo mudou ou este relato não está mais disponível. Feche e reabra no paciente correto; seu rascunho não foi transferido.</p> : <fieldset disabled={busy} className="space-y-5">
          <label className="block space-y-3 text-sm font-medium">Relato livre · como foi seu dia?<Textarea className="min-h-44 rounded-2xl border-border/60 bg-card/40 p-4 text-base leading-relaxed" rows={7} value={draft.body ?? ""} onChange={event => patch({ body: event.target.value })} placeholder="Um acontecimento, uma conversa, uma sensação ou algo que ainda está tentando entender…"/></label>
          <JournalDetails title="Título e horário" description={draft.title?.trim() || "Título opcional e horário de São Paulo."} icon={<Clock3 className="size-4"/>}>
            <label className="block space-y-2 text-xs">Título<Input className="rounded-xl" value={draft.title ?? ""} onChange={event => patch({ title: event.target.value })} placeholder="Uma frase para encontrar este relato depois"/></label>
            <label className="block space-y-2 text-xs">Data e horário<Input className="rounded-xl" type="datetime-local" value={toLocalInput(draft.at)} onChange={event => event.target.value && patch({ at: parseClinicalInput(event.target.value) ?? draft.at })}/></label>
          </JournalDetails>
          <JournalDetails title="Como você se sentiu" description="Acrescente uma avaliação somente se fizer sentido." icon={<SlidersHorizontal className="size-4"/>}>
            <JournalScaleToggle value={scale} onChange={setScale}/>
            <div className="grid gap-3 sm:grid-cols-2">{selectedRatings.map(key => <div key={key} className="space-y-3 rounded-2xl border border-border/70 p-3"><div className="flex items-start justify-between gap-2"><p className="text-sm font-medium">{key}</p><Button type="button" size="icon" variant="ghost" className="size-7" aria-label={"Remover avaliação de " + key} onClick={() => { setSelectedRatings(previous => previous.filter(item => item !== key)); setRatingEdits(previous => ({ ...previous, [key]: "" })); }}><Trash2 className="size-3.5"/></Button></div>
              <JournalScoreInput label={key} scale={scale} value={ratingEdits[key] ?? (typeof ratings[key] === "number" ? String(ratings[key]) : "")} onChange={value => setRatingEdits(previous => ({ ...previous, [key]: value }))}/><p className="text-[10px] text-muted-foreground">0 = mínimo do item · {scale} = máximo do item</p>
            </div>)}</div>
            <div className="flex flex-wrap gap-2">{RATING_KEYS.filter(key => !selectedRatings.includes(key)).map(key => <button type="button" className="min-h-10 rounded-full border border-dashed border-border px-3 py-2 text-xs text-muted-foreground hover:border-primary hover:text-foreground" key={key} onClick={() => setSelectedRatings(previous => [...previous, key])}>+ {key}</button>)}</div>
          </JournalDetails>
          <JournalDetails title="Momentos dentro do dia" description="Notas curtas com seus próprios horários." icon={<Clock3 className="size-4"/>}>
            {notes.map((note, index) => <div key={index} className="space-y-2 rounded-xl bg-muted/40 p-3"><div className="flex items-center gap-2"><label className="min-w-0 flex-1 text-xs">Horário da nota {index + 1}<Input className="mt-1 rounded-xl" type="datetime-local" value={toLocalInput(note.at)} onChange={event => event.target.value && patch({ timed_notes: notes.map((item, at) => at === index ? { ...item, at: parseClinicalInput(event.target.value) ?? item.at } : item) as JournalRow["timed_notes"] })}/></label><Button type="button" size="icon" variant="ghost" aria-label={"Remover nota " + (index + 1)} onClick={() => patch({ timed_notes: notes.filter((_, at) => at !== index) as JournalRow["timed_notes"] })}><Trash2 className="size-4"/></Button></div><label className="block text-xs">Texto da nota {index + 1}<Textarea className="mt-1 rounded-xl" rows={2} value={note.text} onChange={event => patch({ timed_notes: notes.map((item, at) => at === index ? { ...item, text: event.target.value } : item) as JournalRow["timed_notes"] })}/></label></div>)}
            <Button type="button" variant="outline" className="rounded-xl" onClick={() => patch({ timed_notes: [...notes, { at: new Date().toISOString(), text: "" }] as JournalRow["timed_notes"] })}><Plus className="size-4"/>Adicionar momento</Button>
          </JournalDetails>
          <JournalDetails title="Organizar este relato" description="Local, marcadores e natureza da informação." icon={<Tag className="size-4"/>}>
            <label className="block space-y-2 text-xs"><span className="flex items-center gap-1"><MapPin className="size-3" aria-hidden="true"/>Local</span><Input className="rounded-xl" value={draft.location ?? ""} onChange={event => patch({ location: event.target.value })}/></label>
            <label className="block space-y-2 text-xs">Tags<Input className="rounded-xl" value={tags} onChange={event => setTags(event.target.value)} placeholder="Separe por ponto e vírgula"/></label>
            <label className="block space-y-2 text-xs">Natureza<select className="min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm" value={draft.data_nature ?? "relatado"} onChange={event => patch({ data_nature: event.target.value })}>{DATA_NATURES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          </JournalDetails>
          {original && <label className="block space-y-2 text-xs">Motivo da alteração<Input className="rounded-xl" value={reason} onChange={event => setReason(event.target.value)} placeholder="Opcional: o que você corrigiu?"/></label>}
        </fieldset>}
      </div>
      <DialogFooter className="shrink-0 flex-row items-center justify-between gap-3 border-t border-border/70 bg-card/70 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3"><Button type="button" variant="ghost" className="rounded-xl" disabled={busy} onClick={() => setOpen(false)}>Cancelar</Button><Button className="min-h-11 rounded-xl" disabled={busy || changedPatient || unavailable} onClick={() => void save()}>{busy ? "Guardando…" : original ? "Salvar correção do relato" : "Guardar relato"}<Check className="size-4" aria-hidden="true"/></Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
