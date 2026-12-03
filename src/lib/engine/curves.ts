// Motor de curvas PK/PD conectado aos registros reais.
// PK: exposição RELATIVA modelada (0–1 normalizada pelo pico do perfil), nunca concentração individual.
// PD: modelo descritivo de fases por efeito (onset → come-up → pico subjetivo → platô → offset),
//     escalado pela intensidade de referência 0–100 cadastrada; não deriva da concentração.
import type { AppData, CurveProfile, DoseLog, Substance } from "@/lib/pharma/types";
import { matchCurveProfile, matchVisualCurveProfile, relativeCurveAt, estimateCurve, quantitativeProfileReason } from "@/lib/pharma/curve-engine";
import { validateCurveProfile } from "@/lib/pharma/pharmacology-validation";
import type { EffectRow, PdProfileRow, Workspace } from "@/lib/db/workspace";
import { communityTimelineSource } from "./effect-window";
import { CLINICAL_ZONE } from "./clinical-workbench";

const MIN = 60_000;
const mid = (a: number | null | undefined, b: number | null | undefined) =>
  a == null && b == null ? null : a == null ? Number(b) : b == null ? Number(a) : (Number(a) + Number(b)) / 2;

export interface PkSeries {
  key: string; label: string; doseIds: string[]; substanceId: string; profile: CurveProfile;
  startMs: number; summed: boolean; modelLabel: string; notes: string[];
  /** Only for a separately labelled, source-validated, dose-proportional PK aggregate. */
  doseAmplitudes?: Record<string,number>;
}
export interface PkUnavailable { doseId: string; substanceName: string; at: string; reason: string }

export function curveUnavailableReason(log: DoseLog, substance: Substance | undefined): string {
  if (!substance) return "Registro não vinculado a uma ficha de substância.";
  if (!(substance.curveProfiles ?? []).length) return "A ficha não possui perfil de curva cadastrado.";
  if (!log.route) return "Via não informada no registro.";
  const p = matchCurveProfile(substance, log);
  if (!p) return "Nenhum perfil único compatível com a via/formulação/liberação registradas.";
  const eligibility = quantitativeProfileReason(p);
  if (eligibility) return eligibility;
  if (!p.source?.trim()) return "Sem fonte científica PK específica desta via e formulação; somente cronologia subjetiva documental, quando disponível.";
  const errs = validateCurveProfile(p);
  if (errs.length) return "Perfil inválido: " + errs.join(" ");
  if (p.tmaxMin == null || p.halfLifeMin == null) return "Perfil sem Tmax e meia-vida documentados.";
  return "";
}

export function buildPkSeries(data: AppData, doseIds: string[], nowMs = Date.now()) {
  const series: PkSeries[] = [];
  const unavailable: PkUnavailable[] = [];
  const groups = new Map<string, { substance: Substance; profile: CurveProfile; logs: DoseLog[] }>();
  const eligibleForAggregate = new Map<string, { substance:Substance; profile:CurveProfile; doses:Array<{log:DoseLog; amplitude:number}> }>();
  for (const id of doseIds) {
    const log = data.logs.find((l) => l.id === id);
    if (!log) continue;
    const substance = data.substances.find((s) => s.id === log.substanceId);
    const reason = curveUnavailableReason(log, substance);
    const est = !reason && substance ? estimateCurve(substance, log, nowMs) : null;
    if (reason || !est || !substance) {
      unavailable.push({ doseId: log.id, substanceName: log.substanceName, at: log.at, reason: reason || "Registro no futuro ou sem estimativa possível." });
      continue;
    }
    // Keep the original administrations individually identifiable. The PK aggregate is an extra layer,
    // only when linear superposition, model source, and each dose's amplitude are documented.
    if(est.profile.superpositionValidated && est.profile.model==="first_order"
      && est.profile.doseScaling==="proportional_in_range"
      && est.profile.modelSource?.trim() && est.doseScaled && est.amplitude>0) {
      const aggregateKey=substance.id+":"+est.profile.id;
      const eligible=eligibleForAggregate.get(aggregateKey) ?? {substance,profile:est.profile,doses:[]};
      eligible.doses.push({log,amplitude:est.amplitude});
      eligibleForAggregate.set(aggregateKey,eligible);
    }
    const canSum = false; // Individuals remain separate even when an aggregate can be supported.
    const key = canSum ? `${substance.id}:${est.profile.id}` : `dose:${log.id}`;
    const g = groups.get(key) ?? { substance, profile: est.profile, logs: [] };
    g.logs.push(log);
    groups.set(key, g);
  }
  for (const [key, g] of groups) {
    const startMs = Math.min(...g.logs.map((l) => Date.parse(l.at)));
    const summed = g.logs.length > 1;
    const notes = [
      g.profile.model === "first_order" ? "Bateman normalizado (primeira ordem)." : "Proxy temporal: subida suave até Tmax e declínio pela meia-vida.",
      summed ? "Superposição aplicada: o perfil declara proporcionalidade validada e fonte do modelo." : "Cada administração é exibida como evento independente (sem soma).",
      ...g.logs.filter(l=>!l.formulation).map(()=>"Formulação de origem não informada: curva de perfil único por via é apenas hipótese ilustrativa; verificar apresentação."),
      g.profile.limitations,
    ].filter(Boolean);
    series.push({
      key, label: `${g.substance.name} · ${g.profile.formulation} · ${g.profile.route} · ${new Date(g.logs[0]?.at ?? startMs).toLocaleTimeString("pt-BR", { timeZone: CLINICAL_ZONE, hour: "2-digit", minute: "2-digit" })}`,
      doseIds: g.logs.map((l) => l.id), substanceId: g.substance.id, profile: g.profile, startMs, summed,
      modelLabel: g.profile.model === "first_order" ? "Primeira ordem" : "Proxy temporal", notes,
    });
  }
  const aggregates:PkSeries[]=[];
  for(const [groupKey,g] of eligibleForAggregate){
    if(g.doses.length<2)continue;
    aggregates.push({
      key:"sum:"+groupKey,label:g.substance.name+" · superposição PK validada",
      doseIds:g.doses.map(x=>x.log.id),substanceId:g.substance.id,profile:g.profile,
      startMs:Math.min(...g.doses.map(x=>Date.parse(x.log.at))),summed:true,
      modelLabel:"Soma de exposições relativas (linearidade documentada)",
      doseAmplitudes:Object.fromEntries(g.doses.map(x=>[x.log.id,x.amplitude])),
      notes:[
        "Soma PK somente sob modelo de primeira ordem, linearidade e faixa de dose documentadas.",
        "Unidades relativas à dose de referência, não concentração medida.",
        "NÃO implica soma linear de efeitos clínicos, nem segurança da combinação.",
      ]
    });
  }
  return { series, aggregates, unavailable };
}

export function pkValueAt(s: PkSeries, data: AppData, tMs: number, variant: "central" | "low" | "high" = "central") {
  let v = 0;
  for (const id of s.doseIds) {
    const log = data.logs.find((l) => l.id === id);
    if (!log) continue;
    const elapsed = (tMs - Date.parse(log.at)) / MIN;
    if (elapsed < 0) continue;
    const amplitude=s.summed ? (s.doseAmplitudes?.[id] ?? 0) : 1;
    if(amplitude>0)v += relativeCurveAt(s.profile, elapsed, amplitude, variant);
  }
  return v;
}

// ---------- PD ----------
export interface PdModel {
  key: string; doseId: string; substanceId: string; substanceName: string; effect: string; category: string; formulationId?:string|null;
  intensity: number; startMs: number;
  onset: number; comeUpEnd: number; peakEnd: number; offsetEnd: number; residualEnd: number | null; // minutos
  kind: "perfil_pd" | "modelo_de_fases"; source: string; notes: string[];
}
export interface PdUnavailable { doseId: string; effect: string; substanceName: string; reason: string }

type PhaseTiming = Pick<PdModel, "onset" | "comeUpEnd" | "peakEnd" | "offsetEnd" | "residualEnd">;
function validPhases(phases: PhaseTiming): boolean {
  const ordered = [phases.onset, phases.comeUpEnd, phases.peakEnd, phases.offsetEnd];
  return ordered.every((value, i) => Number.isFinite(value) && value >= 0 && (i === 0 || value >= ordered[i - 1]!))
    && phases.offsetEnd > phases.onset
    && (phases.residualEnd == null || (Number.isFinite(phases.residualEnd) && phases.residualEnd >= phases.offsetEnd));
}

function phasesFromCurve(p: CurveProfile) {
  const onset = mid(p.effectOnsetMin, p.effectOnsetMax);
  const comeUp = mid(p.comeUpDurationMin, p.comeUpDurationMax);
  const peak = mid(p.peakDurationMin, p.peakDurationMax);
  // An optional distinct plateau extends the high-intensity phase, not plasma Cmax.
  const plateau = mid(p.plateauDurationMin, p.plateauDurationMax) ?? 0;
  const offset = mid(p.offsetDurationMin, p.offsetDurationMax);
  const after = mid(p.afterEffectsMin, p.afterEffectsMax);
  if (onset == null || comeUp == null || peak == null || offset == null) return null;
  const phases = { onset, comeUpEnd: onset + comeUp, peakEnd: onset + comeUp + peak + plateau, offsetEnd: onset + comeUp + peak + plateau + offset, residualEnd: after == null ? null : onset + comeUp + peak + plateau + offset + after };
  return validPhases(phases) ? phases : null;
}

export function buildPdModels(ws: Workspace, data: AppData, doseIds: string[], effectFilter?: string[]) {
  const models: PdModel[] = [];
  const unavailable: PdUnavailable[] = [];
  for (const id of doseIds) {
    const log = data.logs.find((l) => l.id === id);
    if (!log) continue;
    const substance = data.substances.find((s) => s.id === log.substanceId);
    if (!substance) { unavailable.push({ doseId: id, effect: "—", substanceName: log.substanceName, reason: "Registro não vinculado a uma ficha." }); continue; }
    const refEffects: EffectRow[] = ws.effects.filter((e) => e.substance_id === substance.id && !e.dose_entry_id && e.information_type === "referencia");
    // PD phases have their own route/formulation identity. A compatible documentary
    // profile may describe timing even when it cannot supply quantitative PK.
    const profile = matchVisualCurveProfile(substance, log);
    // Legacy PD rows without a curve FK do not identify a route. They are only
    // temporally unambiguous when this substance has one compatible profile.
    const globalTimingIsScoped = Boolean(profile && substance.curveProfiles?.length === 1);
    const pdProfiles: PdProfileRow[] = ws.pdProfiles.filter(p=>p.substance_id===substance.id&&(!p.curve_profile_id||p.curve_profile_id===profile?.id));
    const names = new Set([...refEffects.map((e) => e.effect_name), ...pdProfiles.map((p) => p.effect_name)]);
    const beforeModelCount=models.length;
    for (const effect of names) {
      if (effectFilter?.length && !effectFilter.includes(effect)) continue;
      const pd = (profile && pdProfiles.find(p=>p.effect_name===effect&&p.curve_profile_id===profile.id))
        ?? pdProfiles.find(p=>p.effect_name===effect&&!p.curve_profile_id);
      const ref = refEffects.find((e) => e.effect_name === effect);
      if (pd && !pd.curve_profile_id && !globalTimingIsScoped) {
        unavailable.push({ doseId: id, effect, substanceName: substance.name, reason: profile
          ? "As fases e a intensidade PD gerais não identificam uma via/apresentação. Vincule o efeito ao perfil correspondente."
          : "Sem perfil compatível com via/formulação para obter as fases." });
        continue;
      }
      const intensity = pd?.peak_intensity ?? ref?.intensity;
      if (!intensity) { unavailable.push({ doseId: id, effect, substanceName: substance.name, reason: pd?.peak_intensity===0 ? "Potencial da apresentação registrado como 0/100." : "Intensidade de referência não documentada ou sem magnitude positiva." }); continue; }
      let phases: ReturnType<typeof phasesFromCurve> = null;
      let kind: PdModel["kind"] = "modelo_de_fases";
      let source = "";
      const scopedPdTiming = Boolean(profile && pd && (pd.curve_profile_id === profile.id || (!pd.curve_profile_id && globalTimingIsScoped)));
      if (scopedPdTiming && pd && pd.onset_min != null && pd.peak_start_min != null && pd.peak_end_min != null && pd.offset_end_min != null) {
        phases = { onset: Number(pd.onset_min), comeUpEnd: Number(pd.peak_start_min), peakEnd: Number(pd.peak_end_min), offsetEnd: Number(pd.offset_end_min), residualEnd: pd.residual_end_min == null ? null : Number(pd.residual_end_min) };
        kind = "perfil_pd"; source = pd.source_text;
      } else if (profile?.effectTimelineSource?.trim()) {
        phases = phasesFromCurve(profile);
        source = profile.effectTimelineSource;
      }
      if (!phases) {
        unavailable.push({ doseId: id, effect, substanceName: substance.name, reason: !profile
          ? "Sem perfil compatível com via/formulação para obter as fases."
          : pd && !pd.curve_profile_id && !globalTimingIsScoped
            ? "As fases PD gerais não identificam uma via/apresentação. Vincule o efeito ao perfil correspondente ou complete as fases desse perfil."
            : "Perfil sem fases subjetivas (início, subida, pico, declínio) documentadas." });
        continue;
      }
      if (!validPhases(phases)) {
        unavailable.push({ doseId: id, effect, substanceName: substance.name, reason: "Fases PD inválidas ou fora de ordem; revise os tempos do perfil." });
        continue;
      }
      if (communityTimelineSource(source)) {
        unavailable.push({ doseId: id, effect, substanceName: substance.name, reason: "Cronologia comunitária disponível somente como referência visual nas curvas; não estima este efeito clínico." });
        continue;
      }
      models.push({
        key: `pd:${id}:${effect}`, doseId: id, substanceId: substance.id, substanceName: substance.name, effect, category: pd?.category || ref?.category || "", formulationId:log.formulationId,
        intensity, startMs: Date.parse(log.at), ...phases, kind, source,
        notes: [
          kind === "perfil_pd" ? "Fases PD específicas do efeito." : "Fases subjetivas do perfil aplicadas ao efeito (mesma cronologia para todos os efeitos da ficha).",
          "Intensidade = referência 0–100 da ficha; não é resposta individual nem probabilidade.",
          pd?.tolerance_note ? `Tolerância: ${pd.tolerance_note}` : "",
          pd?.hysteresis_note ? `Atraso PD: ${pd.hysteresis_note}` : "",
        ].filter(Boolean),
      });
    }
    // Even without a 0–100 rating for an individual effect, a source-backed phase
    // profile can display its TIME SHAPE. It is qualitative; its 100 means only
    // the top of the normalized timeline and is not an observed effect magnitude.
    const displayProfile=profile;
    if(models.length===beforeModelCount && !effectFilter?.length && displayProfile?.effectTimelineSource?.trim() && !communityTimelineSource(displayProfile.effectTimelineSource)) {
      const phases=phasesFromCurve(displayProfile);
      if(phases)models.push({
        key:"phase:"+id,doseId:id,substanceId:substance.id,substanceName:substance.name,
        effect:"Cronologia subjetiva geral (qualitativa)",category:"cronologia",formulationId:log.formulationId,
        intensity:100,startMs:Date.parse(log.at),...phases,kind:"modelo_de_fases",
        source:displayProfile.effectTimelineSource,
        notes:[
          "Formato temporal normalizado de onset → subida → pico/platô → declínio.",
          "100% indica apenas a fase máxima do traçado, não eficácia, euforia, concentração, segurança ou magnitude clínica.",
          "A fonte da cronologia descreve uma população ou relatos; não é estimativa individual.",
        ]
      });
    }
  }
  return { models, unavailable };
}

export function pdValueAt(m: PdModel, tMs: number): number {
  const t = (tMs - m.startMs) / MIN;
  if (t < m.onset) return 0;
  if (t < m.comeUpEnd) { const x = (t - m.onset) / Math.max(1e-6, m.comeUpEnd - m.onset); return m.intensity * (x * x * (3 - 2 * x)); }
  if (t <= m.peakEnd) return m.intensity;
  if (t <= m.offsetEnd) { const x = (t - m.peakEnd) / Math.max(1e-6, m.offsetEnd - m.peakEnd); return m.intensity * (1 - x * x * (3 - 2 * x)); }
  return 0;
}

export interface PhaseMarkers {
  doseId: string; label: string; administeredMs: number;
  onsetMs: number | null; comeUpEndMs: number | null; plasmaPeakStartMs: number | null; plasmaPeakEndMs: number | null;
  subjectivePeakStartMs: number | null; subjectivePeakEndMs: number | null; offsetEndMs: number | null; afterEffectsEndMs: number | null; tailEndMs: number | null;
}

/** Fases temporais separadas: pico plasmático (Tmax) ≠ pico subjetivo. */
export function phaseMarkers(data: AppData, doseId: string): PhaseMarkers | null {
  const log = data.logs.find((l) => l.id === doseId);
  if (!log) return null;
  const s = data.substances.find((x) => x.id === log.substanceId);
  const p = s ? matchCurveProfile(s, log) : null;
  const at = Date.parse(log.at);
  const m = (v: number | null) => (v == null ? null : at + v * MIN);
  const ph = p ? phasesFromCurve(p) : null;
  const onset = p ? mid(p.effectOnsetMin, p.effectOnsetMax) : null;
  return {
    doseId, label: `${log.substanceName} ${log.amount} ${log.unit}`.trim(), administeredMs: at,
    onsetMs: m(onset), comeUpEndMs: m(ph?.comeUpEnd ?? null),
    plasmaPeakStartMs: m(p?.tmaxMin ?? null), plasmaPeakEndMs: m(p?.tmaxMax ?? null),
    subjectivePeakStartMs: m(ph?.comeUpEnd ?? null), subjectivePeakEndMs: m(ph?.peakEnd ?? null),
    offsetEndMs: m(ph?.offsetEnd ?? null), afterEffectsEndMs: m(ph?.residualEnd ?? null),
    tailEndMs: p && p.tmaxMax != null && p.halfLifeMax != null ? m(p.tmaxMax + p.halfLifeMax * 4) : null,
  };
}

export function sampleTimes(startMs: number, endMs: number, points = 240): number[] {
  // Short-onset effects may evolve within minutes. Preserve second-level sampling
  // for narrow windows without inflating the point count on multiday charts.
  const step = Math.max(5_000, (endMs - startMs) / Math.max(1,points));
  const out: number[] = [];
  for (let t = startMs; t <= endMs; t += step) out.push(Math.round(t));
  return out;
}
