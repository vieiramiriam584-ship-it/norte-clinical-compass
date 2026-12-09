// Linha do tempo clínica unificada (doses, sinais vitais, sintomas, diário, efeitos, avaliações).
import type { Workspace } from "@/lib/db/workspace";
import { observedCheckinText } from "./checkin-narrative";
import { positionLabel, severityLabel } from "@/lib/domain";

export type TimelineKind = "dose" | "vital" | "symptom" | "journal" | "effect" | "assessment" | "orthostatic" | "checkin";
export interface TimelineEvent {
  id: string; kind: TimelineKind; at: string; title: string; detail: string; substanceId?: string | null; flags: string[];
}

export const KIND_LABEL: Record<TimelineKind, string> = {
  dose: "Exposição", vital: "Sinais vitais", symptom: "Sintoma", journal: "Diário", effect: "Efeito observado",
  assessment: "Interação avaliada", orthostatic: "Série ortostática", checkin:"Check-in",
};

export function buildTimeline(ws: Workspace): TimelineEvent[] {
  const ev: TimelineEvent[] = [];
  for (const d of ws.doses) {
    if (d.archived || d.demo) continue;
    ev.push({
      id: d.id, kind: "dose", at: d.at, substanceId: d.substance_id,
      title: d.substance_name,
      detail: [d.is_unknown_dose ? "quantidade desconhecida" : d.amount ? `${d.amount} ${d.unit}` : "", d.formulation, d.route].filter(Boolean).join(" · "),
      flags: [d.is_dose_estimate ? "estimada" : "", d.hidden_in_timeline ? "oculta" : "", !d.substance_id ? "sem ficha" : ""].filter(Boolean),
    });
  }
  for (const v of ws.vitals) {
    if(v.demo)continue;
    ev.push({
      id: v.id, kind: "vital", at: v.at, title: "Sinais vitais",
      detail: [v.sys != null ? `PA ${v.sys}/${v.dia}` : "", v.hr != null ? `FC ${v.hr}` : "", v.rr != null ? `FR ${v.rr}` : "", v.spo2 != null ? `SpO₂ ${v.spo2}%` : "", v.temperature != null ? `${v.temperature} °C` : "", v.glucose != null ? `Glic ${v.glucose}` : "", positionLabel(v.position)].filter(Boolean).join(" · "),
      flags: [v.orthostatic_id ? "ortostática" : ""].filter(Boolean),
    });
  }
  for (const s of ws.symptoms) {
    ev.push({ id: s.id, kind: "symptom", at: s.at, title: s.negated ? `Sem ${s.symptom}` : s.symptom, detail: [s.intensity != null ? `${s.intensity}/100` : "", s.data_nature, s.certainty !== "confirmado" ? s.certainty : ""].filter(Boolean).join(" · "), flags: s.negated ? ["negado"] : [] });
  }
  for (const j of ws.journal) {
    if (j.archived) continue;
    ev.push({ id: j.id, kind: "journal", at: j.at, title: j.title || "Entrada do diário", detail: j.body.slice(0, 180), flags: j.is_favorite ? ["favorita"] : [] });
  }
  for (const c of ws.checkins) {
    const sleep=c.sleep&&typeof c.sleep==="object"&&!Array.isArray(c.sleep)?c.sleep:{};
    const scores=c.scores&&typeof c.scores==="object"&&!Array.isArray(c.scores)?Object.entries(c.scores).filter(([,v])=>typeof v==="number"&&Number.isFinite(v)).map(([k,v])=>k+": "+v+"/100"):[];
    ev.push({id:c.id,kind:"checkin",at:c.at,title:sleep.diary==="night"?"Diário do sono":c.kind==="basal"?"Check-in ao despertar":"Check-in livre",detail:[observedCheckinText(c),scores.join(" · ")].filter(Boolean).join(" · "),flags:["relatado"]});
  }
  for (const e of ws.effects) {
    if (!e.dose_entry_id) continue;
    const dose = ws.doses.find((d) => d.id === e.dose_entry_id);
    if (!dose || dose.archived || dose.demo) continue;
    ev.push({ id: e.id, kind: "effect", at: dose.at, title: `${e.effect_name} ${e.intensity}/100`, detail: `${dose.substance_name} · ${e.information_type === "relato_usuario" ? "relatado" : "observado"}`, substanceId: dose.substance_id, flags: [] });
  }
  for (const a of ws.assessments) {
    ev.push({ id: a.id, kind: "assessment", at: a.reference_time ?? a.assessed_at, title: a.title || "Avaliação de interação", detail: `${severityLabel(a.max_severity)} · ${a.status}`, flags: [] });
  }
  return ev.filter(e=>Number.isFinite(Date.parse(e.at))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
