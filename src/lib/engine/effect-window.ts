import type { DoseLog, Substance, CurveProfile } from "@/lib/pharma/types";
import { matchVisualCurveProfile } from "@/lib/pharma/curve-engine";
import { canonicalExposureRoute } from "@/lib/pharma/dose-selection";
import { METHYLPHENIDATE_NASAL_REFERENCE, methylphenidateNasalReferenceEligibility } from "@/lib/pharma/methylphenidate-nasal-reference";
import { CLONIDINE_LABEL, CLONIDINE_STUDY, conventionalOralClonidine } from "@/lib/pharma/clonidine-reference";
import type { PdModel } from "./curves";

export function temporalProxy(p: CurveProfile) {
  return (p.model ?? "temporal_proxy") === "temporal_proxy" && !/psychonautwiki|erowid|tripsit|reddit/i.test(p.source);
}

/** Community timelines may guide a labelled visual reference, never a clinical effect calculation. */
export function communityTimelineSource(source: string | null | undefined): boolean {
  return /psychonautwiki|erowid|tripsit|reddit|refer[eê]ncia comunit[aá]ria/i.test(source ?? "");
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
  pressureStudy?: true;
  otherSources?: { label: string; url: string }[];
  evidence?: "community";
  /** Graphic phase shape; provenance distinguishes configured, community, and example timings. */
  schematic?: { points: ReadonlyArray<readonly [number,number]>; provenance: "exemplo_visual" | "perfil_cadastrado" | "referencia_comunitaria"; explanation: string };
}

function documentedEffects(sub: Substance, models: PdModel[]): EffectWindow[] {
  // A PK citation on its own does not document the duration of a clinical effect.
  const clinicalSources = new Set((sub.curveProfiles??[]).map(p=>p.effectTimelineSource?.trim()).filter(Boolean));
  const eligible = models.filter(m=>m.source?.trim() && !communityTimelineSource(m.source) && (m.kind==="perfil_pd" || clinicalSources.has(m.source.trim())));
  const documented = eligible.map(m => ({
    label: m.kind==="perfil_pd"?m.effect:"Cronologia geral da apresentação", source: m.source, detail: m.kind === "perfil_pd"
      ? "Fases documentadas para este efeito na ficha." : "Cronologia qualitativa da apresentação registrada.",
    onset: m.onset, peak: m.comeUpEnd, plateauEnd: m.peakEnd, end: m.offsetEnd
  })).filter(w => [w.onset,w.peak,w.plateauEnd,w.end].every(Number.isFinite) && w.onset >= 0 && w.peak >= w.onset && w.plateauEnd >= w.peak && w.end >= w.plateauEnd);
  return [...new Map(documented.map(w=>[w.label,w])).values()];
}

export function referenceWindows(log: DoseLog, sub: Substance): EffectWindow[] {
  if (methylphenidateNasalReferenceEligibility(sub, log).eligible) {
    const reference = METHYLPHENIDATE_NASAL_REFERENCE;
    const phases = reference.durationsMinutes;
    const middle = (range: {min: number; max: number}) => (range.min + range.max) / 2;
    const onset = middle(phases.onset), peak = onset + middle(phases.comeup);
    const plateauEnd = peak + middle(phases.peak), end = plateauEnd + middle(phases.offset);
    return [{
      label: reference.label, source: reference.sourceUrl, evidence: "community",
      detail: reference.limitations + " O desenho usa o ponto médio de cada fase, sem ajuste pela dose. Tempos editoriais: início 5–20 min; subida 15–40 min; pico 30–45 min; declínio 120–240 min; after-effects 60–240 min, separados do traçado. O fim gráfico central é 257,5 min, sem representar o fim de um efeito individual.",
      onset, peak, plateauEnd, end,
      otherSources: [{ label: "Dados originais do PsychonautWiki Journal · versão fixada", url: reference.datasetUrl }, {label:"Erowid · relatos individuais, incluindo coexposições",url:"https://erowid.org/experiences/subs/exp_Pharms_Methylphenidate.shtml"}],
      schematic: { provenance: "referencia_comunitaria", points: [[0, 0], [onset, 0], [peak, 1], [plateauEnd, 1], [end, 0]],
        explanation: "Interpolação suave entre fases editoriais sequenciais. 100% identifica apenas o topo do desenho; doses repetidas não somam eficácia ou risco. Perfis pessoais têm prioridade e a referência pode ser usada como rascunho editável." },
    }];
  }
  if (canonicalExposureRoute(log.route) !== "oral") return [];
  const profile = log.formulationId ? matchVisualCurveProfile(sub, log) : null;
  const name = [sub.name, sub.generic, log.formulation, profile?.release].join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const modified = /\b(xr|xl|er|la|sr|cr|dr|oros)\b|prolongad|estendid|extended|sustained|retard|modificad|concerta/.test(name);
  const methylphenidate = /\b(?:metilfenidato|methylphenidate|concerta|ritalin[a]?)\b/.test(name);
  if (methylphenidate && modified) {
    const concerta = /\bconcerta\b/.test(name);
    const ritalinLA = /\britalin[a]?\s+(?:la|xl)\b/.test(name);
    if (!concerta && !ritalinLA) return [];
    const duration = concerta ? 720 : 480;
    return [{label: "Sintomas de TDAH · " + (concerta ? "Concerta" : "Ritalina LA/XL"),
      source:"https://sps.nhs.uk/articles/prescribing-and-switching-between-modified-release-methylphenidate/",
      detail:"Duração de ação aproximada da apresentação: " + duration / 60 + " h. Os picos de concentração da formulação têm cronologia própria. A duração individual pode variar.",
      onset:90,onsetRange:[60,120],endRange:[duration,duration],peak:null,plateauEnd:null,end:null}];
  }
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
  if (conventionalOralClonidine(sub, log, profile ?? matchVisualCurveProfile(sub, log))) return [{
    label: "Redução da pressão arterial", source: CLONIDINE_LABEL, pressureStudy: true,
    otherSources: [{label: "Dollery et al. · pressão arterial medida em voluntários", url: CLONIDINE_STUDY}],
    detail: "A bula registra início da redução em 30–60 minutos e queda máxima em 2–4 horas. O estudo apresenta medidas de pressão até oito horas. A duração individual permanece indeterminada.",
    onset: 45, onsetRange: [30,60], peak: null, plateauEnd: null, end: null, peakRange: [120,240]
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
  if (methylphenidate && /\bir\b|imediat|immediat/.test(name)) return [{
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
    a==null||b==null||!Number.isFinite(a)||!Number.isFinite(b)||a<0||b<a?null:(a+b)/2;
  const onset=middle(profile.effectOnsetMin,profile.effectOnsetMax);
  const comeup=middle(profile.comeUpDurationMin,profile.comeUpDurationMax);
  const peak=middle(profile.peakDurationMin,profile.peakDurationMax);
  const offset=middle(profile.offsetDurationMin,profile.offsetDurationMax);
  const plateauValue=middle(profile.plateauDurationMin,profile.plateauDurationMax);
  if(plateauValue===null&&(profile.plateauDurationMin!=null||profile.plateauDurationMax!=null))return null;
  const plateau=plateauValue??0;
  if ([onset,comeup,peak,offset].some(v=>v===null)||comeup!<=0||offset!<=0) return null;
  const peakStart=onset!+comeup!,peakEnd=peakStart+peak!+plateau,end=peakEnd+offset!;
  const anchors:Array<readonly [number,number]>=[[0,0]];
  if(onset!>0)anchors.push([onset!,0]);
  anchors.push([peakStart,1]);
  if(peakEnd>peakStart)anchors.push([peakEnd,1]);
  anchors.push([end,0]);
  if(anchors.some((p,i)=>i>0&&p[0]<=anchors[i-1]![0]))return null;
  const source=profile.effectTimelineSource?.trim()||"Fases cadastradas na ficha; fonte PD não informada";
  return {
    label:"Curva de fases cadastradas · "+(profile.label||profile.formulation||profile.route),
    ...(communityTimelineSource(source) ? {evidence:"community" as const} : {}),
    source,detail:"Onset, come-up, duração do pico, platô opcional e offset calculados diretamente dos valores min/máx da ficha (ponto médio). A altura é APENAS um índice visual normalizado, não PK, ocupação, intensidade individual ou garantia de efeito. Os efeitos residuais e a duração terapêutica são indicadores distintos." + (profile.effectTimelineLimitations?.trim() ? " " + profile.effectTimelineLimitations : ""),
    onset:onset!,peak:peakStart,plateauEnd:peakEnd,end,
    schematic:{provenance:"perfil_cadastrado",
      explanation:"Traçado configurado na própria ficha, não derivado de Cmax nem t½. A forma só representa os tempos das fases declaradas.",
      points:anchors
    }
  };
}

export function effectWindows(log:DoseLog,sub:Substance,models:PdModel[]):EffectWindow[] {
  const references=referenceWindows(log,sub);
  const documented=documentedEffects(sub,models);
  const profile=matchVisualCurveProfile(sub,log);
  const saved=profile?configuredEffectWindow(profile):null;
  const clinical = references.filter(w=>!w.schematic);
  const specific = documented.filter(w=>w.label !== "Cronologia geral da apresentação");
  const general = documented.filter(w=>w.label === "Cronologia geral da apresentação");
  return [...specific, ...clinical, ...general, ...(saved?[saved]:[]), ...references.filter(w=>w.schematic)];

}

export function durationDiscrepancy(configured:EffectWindow|null, reference?:EffectWindow) {
  const limit = reference?.endRange?.[1];
  if (limit == null || configured?.end == null || configured.end <= limit) return "";
  return "O fim central das fases cadastradas (" + Math.round(configured.end) +
    " min) ultrapassa a duração de referência de " + reference!.label + " (" + limit +
    " min). Confira o desfecho, as unidades e se cada fase foi cadastrada como duração.";
}

export function lastEffectMinute(w:EffectWindow) {
  return Math.max(w.onset,w.onsetRange?.[1]??0,w.peakRange?.[1]??0,w.peak??0,w.plateauEnd??0,w.end??0,w.endRange?.[1]??0,w.schematic?.points.at(-1)?.[0]??0,...(w.observedAt??[]));
}

export function effectPhase(w: EffectWindow, minutes: number) {
  if (minutes < 0) return "antes da tomada";
  if (w.schematic) {
    const max=w.schematic.points.at(-1)?.[0]??0;
    const peak=w.schematic.points.reduce((best,p)=>p[1]>best[1]?p:best,w.schematic.points[0]!)[0];
    if (w.evidence === "community" || w.schematic.provenance === "referencia_comunitaria") {
      if (minutes > max) return "fora da cronologia comunitária · resposta individual indeterminada";
      if (minutes < w.onset) return "antes do início da referência comunitária";
      if (w.peak !== null && minutes < w.peak) return "subida da referência comunitária";
      if (w.plateauEnd !== null && minutes <= w.plateauEnd) return "pico da referência comunitária";
      return "declínio da referência comunitária";
    }
    if (minutes>max) return "fora do desenho visual · efeito clínico indeterminado";
    if (w.schematic.provenance === "perfil_cadastrado") {
      if (minutes < w.onset) return "antes do início cadastrado";
      if (w.peak !== null && minutes < w.peak) return "subida cadastrada";
      if (w.plateauEnd !== null && minutes <= w.plateauEnd) return "fase de pico cadastrada";
      return "declínio cadastrado";
    }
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

