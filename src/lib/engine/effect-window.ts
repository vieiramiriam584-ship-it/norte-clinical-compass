import type { DoseLog, Substance, CurveProfile } from "@/lib/pharma/types";
import { matchVisualCurveProfile } from "@/lib/pharma/curve-engine";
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
  /** Curva exclusivamente gráfica, opcional e NÃO clínica, ancorada nas imagens do usuário. */
  schematic?: { points: ReadonlyArray<readonly [number,number]>; provenance: "exemplo_visual" | "perfil_cadastrado"; explanation: string };
}

function baseEffectWindows(log: DoseLog, sub: Substance, models: PdModel[]): EffectWindow[] {
  // A PK citation on its own does not document the duration of a clinical effect.
  const clinicalSources = new Set((sub.curveProfiles??[]).map(p=>p.effectTimelineSource?.trim()).filter(Boolean));
  const eligible = models.filter(m=>m.source?.trim() && (m.kind==="perfil_pd" || clinicalSources.has(m.source.trim())));
  const documented = eligible.map(m => ({
    label: m.kind==="perfil_pd"?m.effect:"Cronologia geral da apresentação", source: m.source, detail: m.kind === "perfil_pd"
      ? "Fases documentadas para este efeito na ficha." : "Cronologia qualitativa da apresentação registrada.",
    onset: m.onset, peak: m.comeUpEnd, plateauEnd: m.peakEnd, end: m.offsetEnd
  })).filter(w => [w.onset,w.peak,w.plateauEnd,w.end].every(Number.isFinite) && w.onset >= 0 && w.peak >= w.onset && w.plateauEnd >= w.peak && w.end >= w.plateauEnd);
  if (documented.length) {
    // Keep the evidence-backed effect models primary, and offer the purely visual drawing
    // separately for the supported oral fallback profiles. Never replace real timelines.
    const documentedUnique=[...new Map(documented.map(w=>[w.label,w])).values()];
    const illustrations=baseEffectWindows(log,sub,[]).filter(w=>Boolean(w.schematic));
    return [...documentedUnique,...illustrations];
  }
  if (!/^(oral|vo|per os)$/i.test(log.route.trim())) return [];
  const name = [sub.name, sub.generic, log.formulation].join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const modified = /\b(xr|xl|er|la|sr|cr|dr|oros)\b|prolongad|estendid|extended|sustained|retard|modificad|concerta/.test(name);
  if (modified) return [];
  if (/\b(metadona|methadone)\b/.test(name)) return [{
    label: "Analgesia · dose única", source: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=8f4cf84e-165c-489d-a668-0f715053f196",
    otherSources: [{label:"UConn · início e pico",url:"https://health.uconn.edu/pain-center/wp-content/uploads/sites/235/2021/08/Oral-and-Facial-Pain-Management-Toolkit_FINAL.pdf"}],
    detail: "Analgesia após dose oral única. Início em 30–60 min, pico em 1–2 h e duração típica de 4–8 h. A depressão respiratória pode atingir seu máximo depois e persistir por mais tempo.",
    onset: 45, onsetRange: [30,60], peak: null, plateauEnd: null, end: null, peakRange: [60,120], endRange:[240,480]
  }, {
    label: "Curva visual demonstrativa · metadona",
    source: "Desenho didático baseado na imagem de referência do projeto; sem validação PK/PD.",
    detail: "Ápice gráfico escolhido em 3 h 45 min após a dose, seguido por declínio gradual até a borda do desenho. A altura NÃO estima concentração, analgesia, supressão de abstinência, proteção contra overdose nem duração real de uma dose isolada de 10 mg. No tratamento de manutenção, o objetivo é prevenir abstinência ao longo de 24 h após estabilização e avaliação clínica.",
    onset: 0, peak: null, plateauEnd: null, end: null,
    otherSources: [{label:"SAMHSA TIP 63 · manutenção",url:"https://www.ncbi.nlm.nih.gov/books/NBK574918/"}],
    schematic: { provenance:"exemplo_visual",
      explanation:"Metadona VO: subida gradual, topo arredondado e longa cauda apenas visual. A última ordenada não significa eficácia residual comprovada.",
      points:[[0,0],[40,0.14],[100,0.47],[160,0.75],[225,1],[390,0.99],[570,0.95],[900,0.88],[1260,0.79],[1620,0.71],[2160,0.63]]
    }
  }];
  if (/clonidin/.test(name) && /\bir\b|imediat|immediat/.test(name)) return [{
    label: "Redução da pressão arterial", source: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=66dc3cf0-d6bd-436c-9a7f-7477575b3260",
    detail: "Comprimido de liberação imediata. Início em 30–60 min e redução máxima em 2–4 h. O término permanece indeterminado.", onset: 45, onsetRange:[30,60], peak: null, plateauEnd: null, end: null, peakRange: [120,240]
  }];
  if (/clonazepam/.test(name)) return [{
    label:"Efeitos centrais · referência oral", source:"https://rosap.ntl.bts.gov/view/dot/78924/dot_78924_DS1.pdf",
    detail:"A síntese da NHTSA descreve início em até 1 h e duração possível de 6–12 h, dependente da dose e da frequência. São referências gerais para efeitos centrais. O horário do pico individual é desconhecido.",
    onset:60, onsetRange:[0,60], peak:null, plateauEnd:null, end:null, endRange:[360,720]
  }, {
    label:"Curva visual demonstrativa · clonazepam",
    source:"Desenho didático baseado na imagem de referência do projeto; sem validação PK/PD.",
    detail:"Ápice gráfico escolhido em 2 h 45 min após a dose. A cauda não é duração medida de sedação ou ansiólise. Tmax plasmático de referência (1–4 h) e meia-vida de eliminação (30–40 h) NÃO definem esta linha de efeito clínico.",
    onset:0, peak:null, plateauEnd:null, end:null,
    otherSources:[{label:"Bula clonazepam · PK",url:"https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=2fe0d214-9c4d-4a0c-9024-c2076c092c1a"}],
    schematic:{ provenance:"exemplo_visual",
      explanation:"Clonazepam VO: subida arredondada e declínio suave apenas para comparação visual. A última ordenada não significa sedação residual comprovada.",
      points:[[0,0],[20,0.08],[50,0.4],[100,0.78],[165,1],[270,0.95],[540,0.87],[900,0.73],[1260,0.61],[1620,0.52],[2160,0.45]]
    }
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

/**
 * Read the SAME saved per-formulation temporal ranges used by the PK editor.
 * No hardcoded drug-specific curve is needed when onset/come-up/peak/offset
 * are available. Only the visual shape is modeled; clinical evidence is separate.
 */
export function configuredEffectWindow(profile:CurveProfile):EffectWindow|null {
  const middle=(a:number|null|undefined,b:number|null|undefined):number|null=>
    a==null||b==null?null:(a+b)/2;
  const onset=middle(profile.effectOnsetMin,profile.effectOnsetMax);
  const comeup=middle(profile.comeUpDurationMin,profile.comeUpDurationMax);
  const peak=middle(profile.peakDurationMin,profile.peakDurationMax);
  const offset=middle(profile.offsetDurationMin,profile.offsetDurationMax);
  const plateau=middle(profile.plateauDurationMin,profile.plateauDurationMax)??0;
  if ([onset,comeup,peak,offset].some(v=>v===null)||onset!<0||comeup!<=0||peak!<=0||offset!<=0) return null;
  const peakStart=onset!+comeup!,peakEnd=peakStart+peak!+plateau,end=peakEnd+offset!;
  const anchors:Array<readonly [number,number]>=[[0,0]];
  if(onset!>0)anchors.push([onset!,0]);
  anchors.push([peakStart,1],[peakEnd,1],[end,0]);
  if(anchors.some((p,i)=>i>0&&p[0]<=anchors[i-1]![0]))return null;
  const source=profile.effectTimelineSource?.trim()||"Fases cadastradas na ficha; fonte PD não informada";
  return {
    label:"Curva de fases cadastradas · "+(profile.label||profile.formulation||profile.route),
    source,detail:"Onset, come-up, duração do pico, platô opcional e offset calculados diretamente dos valores min/máx da ficha (ponto médio). A altura é APENAS um índice visual normalizado, não PK, ocupação, intensidade individual ou garantia de efeito. Os efeitos residuais e a duração terapêutica são indicadores distintos.",
    onset:onset!,peak:peakStart,plateauEnd:peakEnd,end,
    schematic:{provenance:"perfil_cadastrado",
      explanation:"Traçado configurado na própria ficha, não derivado de Cmax nem t½. A forma só representa os tempos das fases declaradas.",
      points:anchors
    }
  };
}

export function effectWindows(log:DoseLog,sub:Substance,models:PdModel[]):EffectWindow[] {
  const documented=baseEffectWindows(log,sub,models);
  const profile=matchVisualCurveProfile(sub,log);
  const saved=profile?configuredEffectWindow(profile):null;
  // Preserve all original clinical endpoints. When a profile is filled,
  // its schematic takes priority over any hardcoded reference drawing.
  const first=profile?[...documented.filter(w=>!w.schematic),...(saved?[saved]:[]),...documented.filter(w=>w.schematic)]:documented;
  return first;
}

export function lastEffectMinute(w:EffectWindow) {
  return Math.max(w.onset,w.onsetRange?.[1]??0,w.peakRange?.[1]??0,w.peak??0,w.plateauEnd??0,w.end??0,w.endRange?.[1]??0,w.schematic?.points.at(-1)?.[0]??0,...(w.observedAt??[]));
}

export function effectPhase(w: EffectWindow, minutes: number) {
  if (minutes < 0) return "antes da tomada";
  if (w.schematic) {
    const max=w.schematic.points.at(-1)?.[0]??0;
    const peak=w.schematic.points.reduce((best,p)=>p[1]>best[1]?p:best,w.schematic.points[0]!)[0];
    if (minutes>max) return "fora do desenho visual · efeito clínico indeterminado";
    if (minutes<peak) return "subida ilustrativa · sem estimativa individual";
    return minutes===peak?"ápice ilustrativo · não Tmax":"declínio ilustrativo · sem previsão de abstinência";
  }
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

