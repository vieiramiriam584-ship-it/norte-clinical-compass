import type { CheckinRow, DoseRow, Workspace } from "@/lib/db/workspace";
import type { AppData } from "@/lib/pharma/types";
import { buildPdModels } from "./curves";
import { buildExposureTiming } from "./interaction-timing";

export interface ClinicalMomentSelection {
  doses: DoseRow[]; checkins: CheckinRow[]; retainedEarlierIds: string[]; uncertainEarlier: DoseRow[]; reasons: Record<string, string>;
}

/** Time selection only. Exclusion from the visible period never asserts clearance or safety. */
export function clinicalMoment(ws: Workspace, data: AppData, referenceTime: number, lookbackHours: number): ClinicalMomentSelection {
  if (!Number.isFinite(referenceTime) || !Number.isFinite(lookbackHours) || lookbackHours <= 0) {
    return { doses: [], checkins: [], retainedEarlierIds: [], uncertainEarlier: [], reasons: {} };
  }
  const cutoff = referenceTime - lookbackHours * 3_600_000;
  const checkins = ws.checkins.filter(c => Number.isFinite(Date.parse(c.at)) && Date.parse(c.at) <= referenceTime && Date.parse(c.at) >= cutoff)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const explicitlyRelated = new Set(checkins.flatMap(c => [...c.related_dose_ids, ...(c.dose_entry_id ? [c.dose_entry_id] : [])]));
  const past = ws.doses.filter(d => !d.archived && !d.demo && Number.isFinite(Date.parse(d.at)) && Date.parse(d.at) <= referenceTime);
  const logs = new Map(data.logs.filter(l => !l.demo && Number.isFinite(Date.parse(l.at)) && Date.parse(l.at) <= referenceTime).map(l => [l.id, l]));
  const substances = new Map(data.substances.map(s => [s.id, s]));
  const earlier = past.filter(d => Date.parse(d.at) < cutoff);
  const models = buildPdModels(ws, data, earlier.map(d => d.id)).models;
  const modelsByDose = new Map<string, typeof models>();
  for (const model of models) { const entries = modelsByDose.get(model.doseId) ?? []; entries.push(model); modelsByDose.set(model.doseId, entries); }
  const retainedEarlierIds: string[] = [], uncertainEarlier: typeof past = [], reasons: Record<string, string> = {};
  for (const dose of earlier) {
    if (explicitlyRelated.has(dose.id)) {
      retainedEarlierIds.push(dose.id); reasons[dose.id] = "Vínculo explícito em check-in do período."; continue;
    }
    const log = logs.get(dose.id), substance = log && substances.get(log.substanceId ?? "");
    const timing = log && substance ? buildExposureTiming(ws, log, substance, modelsByDose.get(dose.id) ?? [], referenceTime) : null;
    // Only finite ends from validated PK or source-backed, route-compatible PD windows.
    // Onset/peak, isolated study points and graphical tails cannot stand in for an end.
    const pkWindows = timing?.pk.intervals ?? [];
    const effectWindows = [...(timing?.effect.intervals ?? []), ...(timing?.effectResidual.intervals ?? [])];
    const insidePkHorizon = pkWindows.some(window => referenceTime <= window.endMs);
    const insideEffectHorizon = effectWindows.some(window => referenceTime <= window.endMs);
    if (insidePkHorizon || insideEffectHorizon) {
      retainedEarlierIds.push(dose.id);
      reasons[dose.id] = insidePkHorizon ? "Exposição anterior dentro do horizonte computacional do modelo PK; não implica efeito clínico ativo." : "Exposição anterior dentro da cronologia de efeito/resíduos documentada; magnitude individual não inferida.";
    } else if (!pkWindows.length && !effectWindows.length) {
      uncertainEarlier.push(dose);
    }
  }
  const retained = new Set(retainedEarlierIds);
  const doses = past.filter(d => Date.parse(d.at) >= cutoff || retained.has(d.id)).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  // The UI shows the latest uncertain items by taking the end of this ascending list.
  uncertainEarlier.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return { doses, checkins, retainedEarlierIds, uncertainEarlier, reasons };
}
