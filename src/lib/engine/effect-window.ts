import type { DoseLog, Substance, CurveProfile } from "@/lib/pharma/types";
import type { PdModel } from "./curves";

export function temporalProxy(p: CurveProfile) {
  return (p.model ?? "temporal_proxy") === "temporal_proxy" && !/psychonautwiki|erowid|tripsit|reddit/i.test(p.source);
}

export interface EffectWindow {
  label: string;
  source: string;
  detail: string;
  onset: number;
  peak: number | null;
  plateauEnd: number | null;
  end: number | null;
  peakRange?: [number, number];
}

export function effectWindows(log: DoseLog, sub: Substance, models: PdModel[]): EffectWindow[] {
  if (models.length) return models.map(m => ({
    label: m.effect, source: m.source, detail: "Cronologia cadastrada na ficha",
    onset: m.onset, peak: m.comeUpEnd, plateauEnd: m.peakEnd, end: m.offsetEnd
  })).filter(w => [w.onset,w.peak,w.plateauEnd,w.end].every(Number.isFinite) && w.onset >= 0 && w.peak >= w.onset && w.plateauEnd >= w.peak && w.end >= w.plateauEnd);
  if (!/^(oral|vo|per os)$/i.test(log.route.trim())) return [];
  const name = [sub.name, sub.generic, log.formulation].join(" ").toLowerCase();
  if (/\b(metadona|methadone)\b/.test(name)) return [{
    label: "Analgesia · referência de dose única", source: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=8f4cf84e-165c-489d-a668-0f715053f196",
    detail: "Início 30–60 min e pico 1–2 h (UConn). Duração 4–8 h (bula). O traçado interpola os pontos centrais. A depressão respiratória pode atingir o máximo mais tarde e persistir por mais tempo.",
    onset: 45, peak: 90, plateauEnd: 90, end: 360, peakRange: [60,120]
  }];
  if (/clonidin/.test(name) && /\bir\b|imediat|immediat/.test(name) && !/\b(xr|er|sr)\b|prolongad|extended/.test(name)) return [{
    label: "Redução da pressão arterial", source: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=66dc3cf0-d6bd-436c-9a7f-7477575b3260",
    detail: "Início 30–60 min. Redução máxima em 2–4 h. A fonte não delimita o fim do efeito.", onset: 45, peak: 180, plateauEnd: null, end: null, peakRange: [120,240]
  }];
  if (/clonazepam/.test(name)) return [{
    label: "Início de ação no pânico", source: "https://www.nhs.uk/medicines/clonazepam/",
    detail: "Início aproximado em 1 h para pânico. Duração do pico e término não definidos nesta referência.", onset: 60, peak: null, plateauEnd: null, end: null
  }];
  return [];
}

export function effectPhase(w: EffectWindow, minutes: number) {
  if (minutes < 0) return "antes da tomada";
  if (minutes < w.onset) return "antes do início de referência";
  if (w.peakRange && minutes >= w.peakRange[0] && minutes <= w.peakRange[1]) return "janela provável do pico";
  if (w.peak === null) return "após o início · fase posterior indeterminada";
  if (minutes < w.peak) return "subida estimada";
  if (w.plateauEnd !== null && minutes <= w.plateauEnd) return "pico / platô";
  if (w.end === null) return "após a janela de pico · término indeterminado";
  return minutes < w.end ? "declínio estimado" : "após o fim central estimado";
}

// Cubic interpolation has zero slope at each junction. Only complete windows
// have a normalized amplitude. Partial windows appear as time markers.
export function effectHeight(w: EffectWindow, m: number) {
  if (w.peak === null || w.plateauEnd === null || w.end === null || m < w.onset || m > w.end) return null;
  const smooth = (v: number) => v*v*(3-2*v);
  if (m < w.peak) return smooth((m-w.onset)/(w.peak-w.onset));
  if (m <= w.plateauEnd) return 1;
  return 1-smooth((m-w.plateauEnd)/(w.end-w.plateauEnd));
}
