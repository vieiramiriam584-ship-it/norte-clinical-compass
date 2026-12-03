import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { requireAccountPatient } from "@/lib/db/account-patient";
import { insertRow, useMutate, type AssessmentRow } from "@/lib/db/workspace";
import { fmtDateTime } from "@/lib/format";
import { object } from "@/lib/engine/treatment-checkin";

export function clinicalReviewHistory(rows: AssessmentRow[], patientId: string, findingKey: string, doseIds: string[], referenceTime: number) {
  const ids = [...new Set(doseIds)].sort().join(",");
  return rows.filter(row => object(row.snapshot).patient_id === patientId && object(row.snapshot).clinical_review_key === findingKey
    && [...new Set(row.dose_entry_ids)].sort().join(",") === ids && Date.parse(row.reference_time ?? "") === referenceTime)
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
}

/** Order-independent object comparison; clinical arrays retain their chronology. */
export function clinicalReviewSignature(value: unknown): string {
  return JSON.stringify(value ?? null, (_key, item: unknown) => item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
}

export function ClinicalFindingReview({ patientId, findingKey, title, doseIds = [], referenceTime, original, assessments }: {
  patientId: string; findingKey: string; title: string; doseIds?: string[]; referenceTime: number; original: unknown; assessments: AssessmentRow[];
}) {
  const mutate = useMutate(), lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const history = clinicalReviewHistory(assessments, patientId, findingKey, doseIds, referenceTime);
  const signature = clinicalReviewSignature(original);
  const latest = history.find(row => clinicalReviewSignature(object(row.snapshot).original) === signature), latestValues = object(latest?.findings);
  const [draft, setDraft] = useState<null | {
    patientId: string; findingKey: string; title: string; doseIds: string[]; time: number; original: unknown;
    interpretation: string; justification: string; source: string; status: string;
  }>(null);
  const begin = () => setDraft({ patientId, findingKey, title, doseIds: [...new Set(doseIds)], time: referenceTime, original: JSON.parse(JSON.stringify(original ?? null)),
    interpretation: latestValues.status === "restored" ? "" : latest?.note ?? "",
    justification: String(latestValues.justification ?? ""), source: String(latestValues.source ?? ""), status: "revisado" });
  const save = async (restore = false) => {
    if (lock.current || !draft || !restore && !draft.interpretation.trim()) return;
    lock.current = true; setBusy(true);
    try {
      if ((await requireAccountPatient()).id !== draft.patientId || patientId !== draft.patientId) throw Error("O prontuário mudou. Reabra a revisão no paciente correto.");
      await mutate(() => insertRow("interaction_assessments", {
        title: "Revisão clínica · " + draft.title, dose_entry_ids: draft.doseIds,
        reference_time: new Date(draft.time).toISOString(), engine_version: "norte-clinical-review-1",
        status: "em_revisao", note: restore ? "Restaurada a leitura automática neste contexto." : draft.interpretation.trim(),
        findings: { version: 1, status: restore ? "restored" : draft.status, justification: draft.justification.trim(), source: draft.source.trim() },
        snapshot: { patient_id: draft.patientId, clinical_review_key: draft.findingKey, original: JSON.parse(JSON.stringify(draft.original ?? null)) },
      }));
      setDraft(null); toast.success("Revisão salva com o contexto e o horário analisados.");
    } catch (error) { toast.error((error as Error).message); }
    finally { lock.current = false; setBusy(false); }
  };
  return <div className="mt-3 border-t border-border pt-2 text-sm">
    {latest && latestValues.status !== "restored" && <div className="mb-2 rounded border-l-2 border-primary bg-muted p-2"><strong>Revisão registrada · {String(latestValues.status ?? "em revisão")}</strong><p className="whitespace-pre-wrap">{latest.note}</p>{typeof latestValues.justification === "string" && latestValues.justification && <p className="text-xs">Justificativa: {latestValues.justification}</p>}{typeof latestValues.source === "string" && latestValues.source && <p className="text-xs">Fonte da revisão: {latestValues.source}</p>}</div>}
    {!latest && history.length > 0 && <p className="mb-2 text-xs text-muted-foreground">Os dados ou critérios deste achado mudaram desde a revisão anterior. Confira a leitura atual; as avaliações anteriores continuam no histórico.</p>}
    {!draft ? <Button size="sm" variant="outline" onClick={begin}>Revisar / editar interpretação</Button> : <form className="space-y-2" onSubmit={e => { e.preventDefault(); void save(); }}>
      <p className="text-xs text-muted-foreground">Revisão de {fmtDateTime(new Date(draft.time).toISOString())}. A leitura calculada permanece no histórico; sua avaliação fica identificada separadamente.</p>
      <fieldset disabled={busy} className="space-y-2"><label className="block text-xs">Conclusão da revisão<select className="mt-1 h-9 w-full rounded border bg-background px-2" value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value })}><option value="revisado">Revisado / contextualizado</option><option value="concordo">Concordo com a hipótese</option><option value="discordo">Discordo da hipótese</option><option value="indeterminado">Relação indeterminada</option></select></label>
      <label className="block text-xs">Interpretação clínica<Textarea required value={draft.interpretation} onChange={e => setDraft({ ...draft, interpretation: e.target.value })} maxLength={8000}/></label>
      <label className="block text-xs">Justificativa e fatores concorrentes<Textarea value={draft.justification} onChange={e => setDraft({ ...draft, justification: e.target.value })} maxLength={8000}/></label>
      <label className="block text-xs">Fonte ou referência da revisão<Input value={draft.source} onChange={e => setDraft({ ...draft, source: e.target.value })} maxLength={2000}/></label>
      <div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy || !draft.interpretation.trim()}>Salvar revisão</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setDraft(null)}>Cancelar</Button>{latest && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void save(true)}>Restaurar leitura automática</Button>}</div></fieldset>
    </form>}
    {history.length > 0 && <details className="mt-2 text-xs"><summary>Histórico de revisões deste contexto ({history.length})</summary>{history.map(row => <p key={row.id} className="my-2 whitespace-pre-wrap">{fmtDateTime(row.created_at)} · {row.note}</p>)}</details>}
  </div>;
}
