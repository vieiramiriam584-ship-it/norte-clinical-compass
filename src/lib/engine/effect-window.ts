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
  onsetRange?: [number, number];
  endRange?: [number, number];
  observedAt?: number[];
  otherSources?: { label: string; url: string }[];
}

export function effectWindows(log: DoseLog, sub: Substance, models: PdModel[]): EffectWindow[] {
  // A PK citation on its own does not document the duration of a clinical effect.
  const clinicalSources = new Set((sub.curveProfiles??[]).map(p=>p.effectTimelineSource?.trim()).filter(Boolean));
  const eligible = models.filter(m=>m.source?.trim() && (m.kind==="perfil_pd" || clinicalSources.has(m.source.trim())));
  const documented = eligible.map(m => ({
    label: m.kind==="perfil_pd"?m.effect:"Cronologia geral da apresentação", source: m.source, detail: m.kind === "perfil_pd"
      ? "Fases documentadas para este efeito na ficha." : "Cronologia qualitativa da apresentação registrada.",
    onset: m.onset, peak: m.comeUpEnd, plateauEnd: m.peakEnd, end: m.offsetEnd
  })).filter(w => [w.onset,w.peak,w.plateauEnd,w.end].every(Number.isFinite) && w.onset >= 0 && w.peak >= w.onset && w.plateauEnd >= w.peak && w.end >= w.plateauEnd);
  if (documented.length) return [...new Map(documented.map(w=>[w.label,w])).values()];
  if (!/^(oral|vo|per os)$/i.test(log.route.trim())) return [];
  const name = [sub.name, sub.generic, log.formulation].join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const modified = /\b(xr|xl|er|la|sr|cr|dr|oros)\b|prolongad|estendid|extended|sustained|retard|modificad|concerta/.test(name);
  if (modified) return [];
  if (/\b(metadona|methadone)\b/.test(name)) return [{
    label: "Analgesia · dose única", source: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=8f4cf84e-165c-489d-a668-0f715053f196",
    otherSources: [{label:"UConn · início e pico",url:"https://health.uconn.edu/pain-center/wp-content/uploads/sites/235/2021/08/Oral-and-Facial-Pain-Management-Toolkit_FINAL.pdf"}],
    detail: "Analgesia após dose oral única. Início em 30–60 min, pico em 1–2 h e duração típica de 4–8 h. A depressão respiratória pode atingir seu máximo depois e persistir por mais tempo.",
    onset: 45, onsetRange: [30,60], peak: null, plateauEnd: null, end: null, peakRange: [60,120], endRange:[240,480]
  }];
  if (/clonidin/.test(name) && /\bir\b|imediat|immediat/.test(name)) return [{
    label: "Redução da pressão arterial", source: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=66dc3cf0-d6bd-436c-9a7f-7477575b3260",
    detail: "Comprimido de liberação imediata. Início em 30–60 min e redução máxima em 2–4 h. O término permanece indeterminado.", onset: 45, onsetRange:[30,60], peak: null, plateauEnd: null, end: null, peakRange: [120,240]
  }];
  if (/clonazepam/.test(name)) return [{
    label:"Efeitos centrais · referência oral", source:"https://rosap.ntl.bts.gov/view/dot/78924/dot_78924_DS1.pdf",
    detail:"A síntese da NHTSA descreve início em até 1 h e duração possível de 6–12 h, dependente da dose e da frequência. São referências gerais para efeitos centrais. O horário do pico individual é desconhecido.",
    onset:60, onsetRange:[0,60], peak:null, plateauEnd:null, end:null, endRange:[360,720]
  }];
  if (/metilfenidat|methylphenidat/.test(name) && /\bir\b|imediat|immediat/.test(name)) return [{
    label:"Sintomas de TDAH · liberação imediata",source:"https://adhdlearn.caddra.ca/wp-content/uploads/2022/08/Canadian-ADHD-Practice-Guidelines-4.1-January-6-2021.pdf",
    otherSources:[{label:"NHS · início",url:"https://www.nhs.uk/medicines/methylphenidate-adults/about-methylphenidate-for-adults/"}],
    detail:"Início de referência em 30–60 min e duração típica de 3–4 h para o metilfenidato oral de liberação imediata. A resposta pode variar entre tomadas.",
    onset:45, onsetRange:[30,60], peak:null, plateauEnd:null, end:null, endRange:[180,240]
  }];
  if (/lisdex(amfet|anfet)/.test(name)) return [{
    label:"Desempenho em tarefa · estudo em adultos",source:"https://doi.org/10.1186/1744-9081-6-34",
    detail:"Em adultos com TDAH sob tratamento otimizado, houve diferença de desempenho frente ao placebo nas avaliações entre 2 e 14 h. Os pontos identificam avaliações do estudo. Início, pico, duração individual e resposta a redoses permanecem indeterminados.",
    onset:120, peak:null, plateauEnd:null,end:null, observedAt:[120,240,480,600,720,840]
  }];
  return [];
}

export function lastEffectMinute(w:EffectWindow) {
  return Math.max(w.onset,w.onsetRange?.[1]??0,w.peakRange?.[1]??0,w.peak??0,w.plateauEnd??0,w.end??0,w.endRange?.[1]??0,...(w.observedAt??[]));
}

export function effectPhase(w: EffectWindow, minutes: number) {
  if (minutes < 0) return "antes da tomada";
  if (w.observedAt?.length) {
    if (w.observedAt.some(m => Math.abs(m-minutes)<1)) return "horário avaliado no estudo";
    return minutes<w.observedAt[0] ? "antes da primeira avaliação" : minutes>lastEffectMinute(w)
      ? "após a última avaliação · evolução individual indeterminada" : "entre avaliações do estudo";
  }
  if (w.onsetRange && minutes>=w.onsetRange[0] && minutes<w.onsetRange[1]) return "janela de início";
  if (minutes < (w.onsetRange?.[0]??w.onset)) return "antes do início de referência";
  if (w.peakRange && minutes >= w.peakRange[0] && minutes <= w.peakRange[1]) return "janela provável do pico";
  if (w.endRange) {
    if (minutes>w.endRange[1]) return "após a duração de referência";
    if (minutes>=w.endRange[0]) return "janela de término possível";
    return "dentro da janela de efeito · intensidade indeterminada";
  }
  if (w.peak === null) return w.peakRange && minutes>w.peakRange[1] ? "após o intervalo de pico · término indeterminado" : "após o início · fase posterior indeterminada";
  if (minutes < w.peak) return "subida estimada";
  if (w.plateauEnd !== null && minutes <= w.plateauEnd) return w.plateauEnd>w.peak ? "pico / platô documentado" : "pico estimado";
  if (w.end === null) return "após a janela de pico · término indeterminado";
  return minutes < w.end ? "declínio estimado" : "após o fim central estimado";
}
// Cubic interpolation has zero slope at each junction. Only complete windows
// have a normalized phase height. Range and observation displays have no amplitude.
export function effectHeight(w: EffectWindow, m: number) {
  if (w.peak === null || w.plateauEnd === null || w.end === null || m < w.onset || m > w.end) return null;
  const smooth = (v: number) => v*v*(3-2*v);
  if (m < w.peak) return smooth((m-w.onset)/(w.peak-w.onset));
  if (m <= w.plateauEnd) return 1;
  return 1-smooth((m-w.plateauEnd)/(w.end-w.plateauEnd));
}

