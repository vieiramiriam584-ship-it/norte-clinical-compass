import { PairReview } from "./PairReview";
import { useMemo, useState } from "react";
import { BookOpen, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useApp } from "@/lib/db/use-app";
import { interpretCoexposure, type CoexposureDose } from "@/lib/engine/coexposure";

const KIND_LABEL = { "metabólica": "Metabólica", "farmacodinâmica": "Farmacodinâmica", "cardíaca": "Cardíaca", limite: "Limite do modelo" } as const;

/** Interpretações documentadas para as exposições registradas antes do instante escolhido. */
export function CoexposurePanel({ referenceTime, doseIds }: { referenceTime: number; doseIds?: string[] }) {
  const { ws, patient } = useApp();
  const [windowHours, setWindowHours] = useState(12);
  const doses: CoexposureDose[] = useMemo(() => {
    const subs = new Map(ws.substances.map((s) => [s.id, s]));
    return ws.doses.filter((d) => !d.archived && (!doseIds || doseIds.includes(d.id))).map((d) => {
      const s = d.substance_id ? subs.get(d.substance_id) : undefined;
      return {
        id: d.id, at: d.at, substanceName: `${d.substance_name} ${s?.name ?? ""} ${s?.generic ?? ""}`,
        classText: s ? `${s.drug_class} ${s.categories.join(" ")} ${s.subclasses.join(" ")}` : "",
        alcohol: Boolean(d.alcohol_beverage_type || d.alcohol_ethanol_grams || d.alcohol_pure_ethanol_ml),
        amount: d.amount, unit: d.unit, route: d.route, isUnknownDose: d.is_unknown_dose, isDoseEstimate: d.is_dose_estimate,
      };
    });
  }, [ws.doses, ws.substances, doseIds?.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = useMemo(() => interpretCoexposure(doses, { referenceTime, windowHours }), [doses, referenceTime, windowHours]);
  const doseById = new Map(ws.doses.map((d) => [d.id, d]));
  const involvedSubs = new Set(items.flatMap((i) => i.doseIds.map((id) => doseById.get(id)?.substance_id).filter(Boolean) as string[]));
  const sourceBib = ws.sources.filter((s) => (s.substance_id && involvedSubs.has(s.substance_id)) || s.source_system === "fracton");

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">Interpretação documentada da coexposição</p>
        <div className="flex items-center gap-1"><span className="eyebrow mr-1">Janela</span>{[6, 12, 24].map((h) => <Button key={h} size="sm" variant={windowHours === h ? "default" : "outline"} onClick={() => setWindowHours(h)}>{h} h</Button>)}</div>
      </div>
      {items.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma exposição registrada nas {windowHours} h anteriores ao cursor.</p> : (
        <ul className="space-y-3">{items.map((it) => (
          <li key={it.key} className="rounded-md border border-border p-3">
            <div className="flex flex-wrap items-center gap-2"><Badge variant="outline" className="text-[10px]">{KIND_LABEL[it.kind]}</Badge><p className="text-sm font-medium">{it.title}</p></div>
            <p className="mt-1 text-sm">{it.statement}</p>
            {patient && <PairReview key={[patient.id,it.key,...it.doseIds].join(":")} findingKey={"coexposure:"+it.key}
              title={it.title} exposures={it.doseIds} original={it} patientId={patient.id} assessments={ws.assessments} time={referenceTime} version="coexposure"/>}
            {it.caveats.length > 0 && <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">{it.caveats.map((c) => <li key={c}>{c}</li>)}</ul>}
            {it.doseIds.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Registros envolvidos: {it.doseIds.map((id) => doseById.get(id)?.substance_name).filter(Boolean).join(", ")}</p>}
            {it.references.length > 0 && <div className="mt-2"><p className="eyebrow mb-0.5 flex items-center gap-1"><BookOpen className="size-3" />Bibliografia autoritativa</p>
              <ul className="space-y-0.5 text-xs">{it.references.map((r) => <li key={r.label}><Badge variant="secondary" className="mr-1 text-[10px]">{r.kind}</Badge>{r.url ? <a className="underline underline-offset-2" href={r.url} target="_blank" rel="noreferrer">{r.label}<ExternalLink className="ml-0.5 inline size-3" /></a> : r.label}</li>)}</ul></div>}
          </li>
        ))}</ul>
      )}
      {items.length > 0 && (
        <div className="mt-3">
          <p className="eyebrow mb-0.5">Bibliografia da fonte</p>
          {sourceBib.length === 0 ? <p className="text-xs text-muted-foreground">Nenhuma fonte cadastrada nas fichas envolvidas ou importada do diário. Fontes da origem ficam separadas da bibliografia acima e não são verificadas automaticamente.</p> : (
            <ul className="space-y-0.5 text-xs">{sourceBib.slice(0, 20).map((s) => <li key={s.id}><Badge variant="outline" className="mr-1 text-[10px]">{s.source_system === "fracton" ? "Fracton" : s.status}</Badge>{s.url ? <a className="underline underline-offset-2" href={s.url} target="_blank" rel="noreferrer">{s.title || s.url}</a> : s.title}{s.year ? ` (${s.year})` : ""}</li>)}</ul>
          )}
        </div>
      )}
    </div>
  );
}
