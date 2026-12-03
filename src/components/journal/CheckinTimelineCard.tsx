import { Pencil, SlidersHorizontal, Sunrise, Waves } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CheckinRow } from "@/lib/db/workspace";
import { CLINICAL_ZONE, clinicalDateTime as fmtDateTime } from "./journal-time";
import { object, readFrame } from "@/lib/engine/treatment-checkin";
import { CLINICAL_SCORE_FIELDS } from "@/lib/engine/longitudinal-checkins";
import { MoodCheckinDialog } from "./MoodCheckinDialog";
import { MOOD_STATES } from "./JournalControls";

export function CheckinTimelineCard({ entry }: { entry: CheckinRow }) {
  const sleep = object(entry.sleep), clinical = object(sleep.clinical), frame = readFrame(entry.sleep);
  const summary = typeof clinical.summary === "string" ? clinical.summary.trim() : "";
  const purpose = typeof clinical.purpose === "string" && clinical.purpose !== "Basal" ? clinical.purpose : "";
  const mood = MOOD_STATES.find(state => state.value === entry.overall);
  const Icon = entry.kind === "basal" ? Sunrise : purpose === "Após ajuste" ? SlidersHorizontal : Waves;
  const scores = Object.entries(object(entry.scores)).filter((item): item is [string, number] => typeof item[1] === "number" && Number.isFinite(item[1]) && item[1] >= 0 && item[1] <= 100);
  const lead = entry.notes.trim() || (typeof clinical.change === "string" ? clinical.change.trim() : "") || (typeof clinical.effect_summary === "string" ? clinical.effect_summary.trim() : "");
  return <article className="overflow-hidden rounded-2xl border border-border/70 bg-card/70">
    <div className="space-y-3 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-2"><span className={"flex size-9 shrink-0 items-center justify-center rounded-xl " + (entry.kind === "basal" ? "bg-chart-2/10 text-chart-2" : "bg-primary/10 text-primary")}><Icon className="size-4" aria-hidden="true"/></span><div><p className="text-xs font-semibold">{entry.kind === "basal" ? "Ao acordar" : purpose === "Após ajuste" ? "Após ajuste" : "Durante o dia"}</p><p className="text-[10px] text-muted-foreground">{purpose && purpose !== "Rápido" ? purpose + " · " : ""}{new Date(entry.at).toLocaleTimeString("pt-BR", { timeZone: CLINICAL_ZONE, hour: "2-digit", minute: "2-digit" })}</p></div></div><MoodCheckinDialog entry={entry} trigger={<Button size="sm" variant="ghost" className="h-9 shrink-0 rounded-xl px-2 text-xs" aria-label="Editar check-in"><Pencil className="size-3.5"/>Ajustar</Button>}/></div>
      <div className="flex items-center gap-2">{mood && <mood.icon className={"size-6 " + mood.color} strokeWidth={1.5} aria-hidden="true"/>}<h3 className="font-serif text-xl">{mood?.label ?? (entry.overall && entry.overall !== "nao_avaliado" ? entry.overall : "Um momento registrado")}</h3></div>
      {lead && <p className="line-clamp-3 whitespace-pre-wrap text-sm leading-relaxed">{lead}</p>}
      {scores.length > 0 && <div className="flex flex-wrap gap-1.5">{scores.slice(0, 4).map(([key, value]) => <span key={key} className="rounded-full bg-muted/70 px-2.5 py-1 text-[10px]">{frame?.questions.find(question => question.key === key)?.label || CLINICAL_SCORE_FIELDS[key]?.label || key.replace(/_/g, " ")} <span className="font-data">{Number((value / 10).toFixed(4))}/10</span></span>)}{scores.length > 4 && <span className="self-center text-[10px] text-muted-foreground">+{scores.length - 4} itens</span>}</div>}
      {entry.kind === "basal" && sleep.hours != null && <p className="text-xs text-muted-foreground">Sono registrado: {String(sleep.hours)} h{typeof clinical.morning_dose_context === "string" && clinical.morning_dose_context ? " · " + clinical.morning_dose_context : ""}</p>}
    </div>
    <details className="border-t border-border/50 bg-background/20"><summary className="cursor-pointer px-4 py-3 text-xs font-medium text-muted-foreground sm:px-5">Abrir registro completo</summary><div className="space-y-3 px-4 pb-4 sm:px-5">
      <p className="text-[10px] text-muted-foreground">{fmtDateTime(entry.at)} · {entry.kind === "basal" ? "Basal" : "Livre"}{scores.length > 0 ? " · Cartões em 0–10; histórico original em 0–100." : ""}</p>
      {summary ? <p className="whitespace-pre-wrap text-xs leading-relaxed">{summary}</p> : <div className="space-y-2 text-xs">{entry.notes && <p className="whitespace-pre-wrap">{entry.notes}</p>}{scores.map(([key, value]) => <p key={key}>{frame?.questions.find(question => question.key === key)?.label || CLINICAL_SCORE_FIELDS[key]?.label || key}: {value}/100</p>)}{[clinical.activity, clinical.change, clinical.morning_dose_context, clinical.effect_summary, clinical.note].filter(value => typeof value === "string" && value.trim()).map((value, index) => <p className="whitespace-pre-wrap" key={index}>{String(value)}</p>)}</div>}
      {frame && <details className="rounded-xl border border-border/70 p-3 text-xs"><summary className="cursor-pointer font-medium">Tratamentos e exposições no horário do registro</summary><div className="mt-3 space-y-2">{frame.meds.map(medication => <p key={medication.id}><strong>{medication.name}</strong> · {medication.regimen}{frame.attributions[medication.id] ? " · Percepção relatada: " + frame.attributions[medication.id] : ""}</p>)}{!frame.meds.length && <p>Sem tratamento incluído no contexto registrado.</p>}{frame.exposures.map(dose => <p key={dose.id}>{fmtDateTime(dose.at)} · {dose.name} · {dose.dose} · {dose.pk} · {dose.pd}</p>)}{!frame.exposures.length && <p>Sem administração rastreada neste contexto; ausência de registro não confirma ausência de exposição.</p>}</div></details>}
    </div></details>
  </article>;
}
