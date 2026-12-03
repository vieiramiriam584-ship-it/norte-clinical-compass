import type { AppData, CurveProfile, DoseLog, Interaction, KnowledgeRule, Substance, Vital } from "./types";
import { identifyExposure, participantMatches } from "./substance-identity";
import { validateCurveProfile } from "./pharmacology-validation";
import { firstOrderRelative } from "./pk-models";
import { findPairRules } from "./interaction-rules";
import { cocainePresentationKey, isCocaineName } from "./cocaine-exposure";
import { canonicalExposureRoute } from "./dose-selection";

export type CurvePhase = "pré-absorção modelada" | "absorção ascendente modelada" | "janela de Tmax plasmático" | "declínio PK inicial" | "cauda PK residual modelada" | "não estimável";
export type TemporalStatus = "sobreposição estimada" | "sem sobreposição estimada" | "inconclusiva";

export interface CurveEstimate {
  log: DoseLog;
  substance: Substance;
  profile: CurveProfile;
  startMs: number;
  peakStartMs: number;
  peakEndMs: number;
  endMs: number;
  effectOnsetStartMs: number | null;
  effectOnsetEndMs: number | null;
  effectDurationStartMs: number | null;
  effectDurationEndMs: number | null;
  amplitude: number;
  doseScaled: boolean;
  doseMessage: string;
  qualityNotes: string[];
}

export interface InteractionFinding {
  key: string;
  logA: DoseLog;
  logB: DoseLog;
  substanceA: Substance;
  substanceB: Substance;
  rule: Interaction;
  temporalStatus: TemporalStatus;
  overlapStartMs: number | null;
  overlapEndMs: number | null;
  phaseAAtB: CurvePhase;
  phaseBAtA: CurvePhase;
  doseContextA: string;
  doseContextB: string;
  intervalMinutes: number;
  repeatedSubstance: boolean;
  nearbyVitals: Vital[];
  limitations: string[];
  matchedRules: Interaction[];
  hasRule: boolean;
}

export interface MultipartyExposure {
  log: DoseLog;
  substance: Substance;
  estimate: CurveEstimate | null;
  phaseAtAnalysis: CurvePhase;
  doseContext: string;
}

export interface MultipartyInteractionFinding {
  key: string;
  rule: KnowledgeRule;
  exposures: MultipartyExposure[];
  temporalStatus: TemporalStatus;
  overlapStartMs: number | null;
  overlapEndMs: number | null;
  limitations: string[];
}

const MINUTE = 60_000;
const DAY = 86_400_000;
const norm = (value: string | null | undefined) => (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR").replace(/\s+/g, " ");

export function parseDoseNumber(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!normalized || !/^\d+(\.\d+)?$/.test(normalized)) return null;
  const result = Number(normalized);
  return Number.isFinite(result) && result > 0 ? result : null;
}

function doseToUnit(value: number, from: string, to: string): number | null {
  const factors: Record<string, number> = {
    mg: 1, milligram: 1, milligrams: 1,
    mcg: 0.001, ug: 0.001, "μg": 0.001, "µg": 0.001, microgram: 0.001,
    g: 1000, gram: 1000,
  };
  const fromFactor = factors[norm(from)];
  const toFactor = factors[norm(to)];
  return fromFactor && toFactor ? (value * fromFactor) / toFactor : null;
}

type ReleaseFamily = "immediate" | "extended" | "delayed" | "controlled" | "osmotic" | "depot" | "transdermal" | "unknown";

const canonicalRoute = canonicalExposureRoute;

/** The exposure form appends this display note; it is not part of product identity. */
function presentationLabel(value: string): string {
  return norm(value).replace(/\s*[—–-]\s*uso intranasal\s*\(nao aprovado\)\s*$/, "").trim();
}

function releaseFamily(value: string): ReleaseFamily {
  const text = norm(value);
  if (/transdermic|transdermal|adesivo/.test(text)) return "transdermal";
  if (/depot|implante/.test(text)) return "depot";
  if (/oros|osmotic|\bconcerta\b/.test(text)) return "osmotic";
  if (/\b(dr|retardad[ao]|enteric|enteric[ao])\b/.test(text)) return "delayed";
  if (/\b(oros|cr|controlled|controlada)\b/.test(text)) return "controlled";
  if (/\b(er|xr|xl|sr|la|lp|mr|prolongada|estendida|extended|long acting|longa acao|modified release)\b/.test(text)) return "extended";
  if (/\b(ir|imediata|immediate)\b/.test(text)) return "immediate";
  return "unknown";
}

function formulationTokens(value: string): string[] {
  const text = presentationLabel(value)
    .replace(/\b(ir|er|xr|xl|sr|la|lp|mr|dr|oros|imediata|immediate|prolongada|estendida|retardada|controlada|controlled|extended)\b/g, " ")
    .replace(/\b(oral|via oral|vo)\b/g, " ")
    .replace(/[()]/g, " ");
  return text.split(/[^a-z0-9]+/).filter((token) => token.length >= 2);
}

function formulationsCompatible(profile: CurveProfile, log: DoseLog): boolean {
  const profileTokens = new Set(formulationTokens(profile.formulation));
  const logTokens = new Set(formulationTokens(log.formulation));
  if (!profileTokens.size || !logTokens.size) return false;
  const smaller = profileTokens.size <= logTokens.size ? profileTokens : logTokens;
  const larger = smaller === profileTokens ? logTokens : profileTokens;
  return [...smaller].every((token) => larger.has(token));
}

function recordedRelease(log: DoseLog): ReleaseFamily | "conflict" {
  const frozen=log.recordedProduct;
  const families=[...new Set([log.formulation,frozen?.label,frozen?.presentation,frozen?.release,frozen?.technology]
    .filter((v):v is string=>typeof v==="string").map(releaseFamily).filter(f=>f!=="unknown"))];
  return families.length>1?"conflict":families[0]??"unknown";
}

function recordedIdentityCompatible(profile: CurveProfile, log: DoseLog): boolean {
  if(log.formulationId&&log.recordedProduct?.id&&log.formulationId!==log.recordedProduct.id)return false;
  const profileFamilies=[...new Set([profile.release,profile.formulation].map(releaseFamily).filter(f=>f!=="unknown"))];
  if(profileFamilies.length>1)return false;
  const recorded=recordedRelease(log);
  return recorded!=="conflict"&&(recorded==="unknown"||profileFamilies.length===0||recorded===profileFamilies[0]);
}

/** A frozen presentation can identify a visual reference without inventing a database FK.
 * The actual administration route is checked by the caller; the product's original route
 * remains historical metadata and never changes an intranasal event back to oral.
 */
function documentaryPresentationMatches(substance:Substance,profile:CurveProfile,log:DoseLog):boolean {
  if(!recordedIdentityCompatible(profile,log))return false;
  const labels=[log.formulation,log.recordedProduct?.label,log.recordedProduct?.presentation]
    .filter((v):v is string=>typeof v==="string"&&Boolean(v.trim())).map(presentationLabel);
  const form=presentationLabel(profile.formulation);
  if(!form||!labels.length)return false;
  const recorded=recordedRelease(log),modeled=releaseFamily(profile.release||profile.formulation);
  // A generic structured tablet must not be assigned IR/XR solely from today's card.
  if(log.structuredProduct&&recorded==="unknown"&&modeled!=="unknown")return false;
  if(labels.includes(form))return true;
  // Token equality permits release abbreviations (e.g. LP/XR), but does not
  // equate a generic tablet with a chewable, crushed, solution or other product.
  const referenceTokens=new Set(formulationTokens(form));
  if(recorded!=="unknown"&&recorded!=="conflict"&&modeled===recorded&&labels.some(label=>{
    const tokens=new Set(formulationTokens(label));
    return referenceTokens.size>0&&tokens.size===referenceTokens.size&&[...tokens].every(token=>referenceTokens.has(token));
  }))return true;
  // Documentary aliases produced by the methylphenidate exposure editor. The IR
  // identity must come from this event, never from the route or the current card.
  return canonicalRoute(log.route)==="intranasal"&&recorded==="immediate"&&modeled==="immediate"&&
    /metilfenidat|methylphenidat/.test(norm(substance.name+" "+substance.generic))&&
    /comprimido ir.*intranasal/.test(form)&&
    labels.some(label=>/^(metilfenidato|methylphenidate)(?: ir)? intranasal$/.test(label));
}

/**
 * A curve is selected only when route + formulation + release family identify
 * exactly one compatible profile. A generic "tablet" record must not silently
 * select IR when the same substance also has ER/DR profiles.
 */
export function matchCurveProfile(substance: Substance, log: DoseLog): CurveProfile | null {
  const route = canonicalRoute(log.route);
  const form = presentationLabel(log.formulation);
  if (!route) return null;
  if(recordedRelease(log)==="conflict"||(log.formulationId&&log.recordedProduct?.id&&log.formulationId!==log.recordedProduct.id))return null;
  // Historical diaries often omit formulation. Only allow a *single* route-specific
  // source-backed profile as an illustrative hypothesis; never choose among IR/ER.
  if (log.formulationId) {
    const bound=(substance.curveProfiles??[]).filter(p=>p.formulationId===log.formulationId && canonicalRoute(p.route)===route);
    if(bound.length||log.structuredProduct)return bound.length===1&&recordedIdentityCompatible(bound[0]!,log)?bound[0]!:null;
    // Imported reference profiles often predate the formulation FK. A selected
    // formulation can identify an unbound profile only by its exact presentation
    // and route, never merely by a shared route or a generic release family.
    const selected=substance.formulations?.find(f=>f.id===log.formulationId);
    if(selected && canonicalRoute(selected.route??"")===route && presentationLabel(selected.presentation)===form){
      const exact=(substance.curveProfiles??[]).filter(p=>!p.formulationId && canonicalRoute(p.route)===route && presentationLabel(p.formulation)===form && recordedIdentityCompatible(p,log));
      if(exact.length===1){
        const recorded=recordedRelease(log), profileRelease=releaseFamily(exact[0]!.release||exact[0]!.formulation);
        if(recorded==="unknown"||profileRelease==="unknown"||recorded===profileRelease)return exact[0]!;
      }
      if(exact.length>1)return null;
    }
  }
  // Canonical documentary aliases in the cocaine catalog: "Pó" and the
  // current explicit powder presentation are the same record, not a different route.
  if(!log.structuredProduct && isCocaineName([substance.name,substance.generic].join(" "))) {
    const key=cocainePresentationKey(route,log.formulation);
    if(key){
      const matches=(substance.curveProfiles??[]).filter(p=>
        cocainePresentationKey(canonicalRoute(p.route),p.formulation)===key &&
        (!log.formulationId||!p.formulationId||p.formulationId===log.formulationId)&&recordedIdentityCompatible(p,log));
      if(matches.length)return matches.length===1?matches[0]!:null;
    }
  }
  if (!form) {
    const candidates = (substance.curveProfiles ?? []).filter(p => canonicalRoute(p.route) === route&&recordedIdentityCompatible(p,log));
    if (candidates.length !== 1) return null; // Even a placeholder XR profile makes formulation ambiguous.
    const candidate = candidates[0]!;
    return candidate.source && candidate.tmaxMin != null && candidate.halfLifeMin != null &&
      validateCurveProfile(candidate).length === 0 ? candidate : null;
  }

  const logRelease = recordedRelease(log);
  const candidates = (substance.curveProfiles ?? []).filter((profile) => {
    if (log.formulationId && profile.formulationId && profile.formulationId!==log.formulationId) return false;
    if (!profile.route || canonicalRoute(profile.route) !== route) return false;
    if(!recordedIdentityCompatible(profile,log))return false;
    // Read-only compatibility for legacy text labels. This is specific to unapproved
    // methylphenidate intranasal tablet records; it never authorizes oral PK extrapolation.
    const legacyMethylphenidateNasal = route === "intranasal" &&
      /metilfenidat|methylphenidat/.test(norm(substance.name + " " + substance.generic)) &&
      /^(metilfenidato|methylphenidate) intranasal$/.test(form) &&
      /comprimido ir.*intranasal/.test(norm(profile.formulation)) &&
      profile.tmaxMin === null && profile.halfLifeMin === null;
    if (!formulationsCompatible(profile, log) && !legacyMethylphenidateNasal) return false;
    const profileRelease = releaseFamily(profile.release || profile.formulation);
    // A generic tablet record must not silently be assigned an IR profile.
    const exactFormulation = presentationLabel(profile.formulation) === form;
    const explicitlyImmediatePowder = route === "intranasal" && /\bpo\b|\bpo\b/.test(form) && profileRelease === "immediate";
    return legacyMethylphenidateNasal || profileRelease === "unknown" ||
      (logRelease !== "unknown" && profileRelease === logRelease) ||
      (logRelease === "unknown" && exactFormulation && explicitlyImmediatePowder);
  });

  if (candidates.length !== 1) return null;
  return candidates[0] ?? null;
}


/** A separate, READ-ONLY match for visual graphs. This is never used to select
 * a profile for clinical interaction inference, PK concentration, or dosing.
 */
export function matchVisualCurveProfile(substance: Substance, log: DoseLog): CurveProfile | null {
  const strict=matchCurveProfile(substance,log);
  if(strict)return strict;
  const route=canonicalRoute(log.route);
  if(!route||recordedRelease(log)==="conflict"||(log.formulationId&&log.recordedProduct?.id&&log.formulationId!==log.recordedProduct.id))return null;
  // An explicitly bound profile that failed compatibility/uniqueness takes
  // precedence over an unrelated unbound reference. Do not escape that conflict.
  if(log.formulationId&&(substance.curveProfiles??[]).some(p=>p.formulationId===log.formulationId&&canonicalRoute(p.route)===route))return null;
  const documentary=(substance.curveProfiles??[]).filter(p=>!p.formulationId&&canonicalRoute(p.route)===route&&documentaryPresentationMatches(substance,p,log));
  if(documentary.length>1)return null;
  if(documentary.length===1)return validateCurveProfile({...documentary[0]!,model:"temporal_proxy",superpositionValidated:false}).length===0?documentary[0]!:null;
  // A versioned product snapshot must not silently inherit quantitative PK.
  // For the documentary cocaine presentation alone, an explicit, matching local
  // formulation may display the unscaled reference shape, even with no FK on
  // the imported curve. Never relax the strict quantitative matcher.
  if(isCocaineName([substance.name,substance.generic].join(" "))) {
    const key=cocainePresentationKey(route,log.formulation);
    const form=log.formulationId?substance.formulations?.find(f=>f.id===log.formulationId):undefined;
    const explicit=!log.formulationId || (form && cocainePresentationKey(canonicalRoute(form.route??""),form.presentation)===key);
    if(key && explicit && (!log.structuredProduct || form)){
      const matches=(substance.curveProfiles??[]).filter(p=>
        cocainePresentationKey(canonicalRoute(p.route),p.formulation)===key &&
        (!log.formulationId||!p.formulationId||p.formulationId===log.formulationId)&&recordedIdentityCompatible(p,log));
      if(matches.length===1 && validateCurveProfile({...matches[0]!,model:"temporal_proxy",superpositionValidated:false}).length===0)return matches[0]!;
      if(matches.length>1)return null;
    }
  }
  if(log.structuredProduct)return null;
  const sameRoute=(substance.curveProfiles??[]).filter(p=>
    canonicalRoute(p.route)===route &&
    (!log.formulationId||!p.formulationId||p.formulationId===log.formulationId)&&recordedIdentityCompatible(p,log));
  if(sameRoute.length!==1)return null;
  const sole=sameRoute[0]!;
  if(!log.formulation)return validateCurveProfile({...sole,model:"temporal_proxy",superpositionValidated:false}).length===0?sole:null;
  if(releaseFamily(log.formulation)!=="unknown"||!formulationsCompatible(sole,log))return null;
  if(/\b(xr|er|sr|dr|oros|cr|xl|ir)\b/i.test(log.formulation))return null;
  return validateCurveProfile({...sole,model:"temporal_proxy",superpositionValidated:false}).length===0?sole:null;
}

function doseAmplitude(profile: CurveProfile, log: DoseLog): { amplitude: number; applied: boolean; message: string } {
  if (profile.doseScaling !== "proportional_in_range") {
    return { amplitude: 1, applied: false, message: profile.doseScaling === "not_estimable" ? "Dose/exposição não estimável; quantidade apenas descritiva." : "Curva somente temporal; quantidade apenas descritiva, sem escala de amplitude." };
  }
  if (log.isDoseEstimate || log.isUnknownDose) return { amplitude: 1, applied: false, message: "Quantidade estimada ou desconhecida: escala de dose não aplicada." };
  const amount = parseDoseNumber(log.amount);
  if (amount === null || !profile.doseRangeUnit || !profile.referenceDose || profile.doseRangeMin === null || profile.doseRangeMax === null) {
    return { amplitude: 1, applied: false, message: "Quantidade/unidade insuficiente para escala validada." };
  }
  const converted = doseToUnit(amount, log.unit, profile.doseRangeUnit);
  if (converted === null) return { amplitude: 1, applied: false, message: "Unidade incompatível ou não reconhecida; amplitude não escalada." };
  if (converted < profile.doseRangeMin || converted > profile.doseRangeMax) {
    return { amplitude: 1, applied: false, message: "Quantidade fora da faixa publicada; sem extrapolação." };
  }
  return {
    amplitude: converted / profile.referenceDose,
    applied: true,
    message: "Escala relativa aplicada dentro da faixa de proporcionalidade publicada; não representa concentração nem efeito clínico.",
  };
}

export function phaseAt(profile: CurveProfile | null, elapsedMinutes: number): CurvePhase {
  if (!profile || profile.tmaxMin === null || profile.tmaxMax === null || profile.halfLifeMin === null || profile.halfLifeMax === null) return "não estimável";
  if (!Number.isFinite(elapsedMinutes) || elapsedMinutes < 0) return "não estimável";
  const absorptionLag = profile.absorptionLagMin ?? 0;
  if (elapsedMinutes < absorptionLag) return "pré-absorção modelada";
  if (elapsedMinutes < profile.tmaxMin) return "absorção ascendente modelada";
  if (elapsedMinutes <= profile.tmaxMax) return "janela de Tmax plasmático";
  if (elapsedMinutes <= profile.tmaxMax + profile.halfLifeMax) return "declínio PK inicial";
  return "cauda PK residual modelada";
}

export function relativeCurveAt(profile: CurveProfile, elapsedMinutes: number, amplitude = 1, variant: "central" | "low" | "high" = "central"): number {
  if (validateCurveProfile(profile).length || !Number.isFinite(elapsedMinutes)) return 0;
  if (profile.tmaxMin === null || profile.tmaxMax === null || profile.halfLifeMin === null || profile.halfLifeMax === null) return 0;
  const tmax = variant === "low" ? profile.tmaxMax : variant === "high" ? profile.tmaxMin : (profile.tmaxMin + profile.tmaxMax) / 2;
  const halfLife = variant === "low" ? profile.halfLifeMin : variant === "high" ? profile.halfLifeMax : (profile.halfLifeMin + profile.halfLifeMax) / 2;
  const lagMin = profile.absorptionLagMin ?? 0;
  const lagMax = profile.absorptionLagMax ?? lagMin;
  const lag = variant === "low" ? lagMax : variant === "high" ? lagMin : (lagMin + lagMax) / 2;
  if (elapsedMinutes < lag) return 0;
  if (profile.model === "first_order" && profile.absorptionRatePerMinute) return amplitude * firstOrderRelative(elapsedMinutes - lag, profile.absorptionRatePerMinute, halfLife);
  if (elapsedMinutes <= tmax) {
    const span = Math.max(1, tmax - lag);
    const x = Math.max(0, Math.min(1, (elapsedMinutes - lag) / span));
    return amplitude * (x * x * (3 - 2 * x));
  }
  // Join the illustrative rise to terminal elimination with a horizontal tangent at Tmax.
  // Hermite interpolation ends exactly on the exponential, with its first derivative.
  const afterPeak = elapsedMinutes - tmax;
  const width = Math.min(Math.max(0,tmax-lag),halfLife)/2;
  const ke = Math.LN2/halfLife;
  if (width > 0 && afterPeak < width) {
    const u=afterPeak/width, end=Math.exp(-ke*width);
    const smooth=u*u*(3-2*u);
    return amplitude*(1+(end-1)*smooth + ke*width*end*u*u*(1-u));
  }
  return amplitude * Math.exp(-ke*afterPeak);
}

/** Clinical PK eligibility is stricter than the retained legacy exploratory proxy. */
export function quantitativeProfileReason(profile: CurveProfile): string {
  if (!profile.source?.trim()) return 'Fonte PK específica ausente.';
  if (/psychonautwiki|erowid|tripsit|reddit/i.test(profile.source)) return 'Fonte comunitária descreve efeitos, não valida PK plasmática.';
  if (canonicalRoute(profile.route) === "intranasal" && /dailymed|medicines\.org\.uk/i.test(profile.source) && /metilfenidat|methylphenidat/i.test(profile.label + ' ' + profile.formulation))
    return 'Bula de produto oral não sustenta PK de comprimido por via intranasal.';
  if (profile.tmaxMin == null || profile.tmaxMax == null || profile.halfLifeMin == null || profile.halfLifeMax == null) return 'Parâmetros plasmáticos insuficientes.';
  if (profile.model !== 'first_order' || !profile.absorptionRatePerMinute || !profile.modelSource?.trim()) return 'Modelo quantitativo indisponível: Tmax e meia-vida não identificam Ka; proxy exploratório não é PK fundamentada.';
  return validateCurveProfile(profile).join(' ');
}

export function estimateCurve(substance: Substance, log: DoseLog, nowMs = Date.now()): CurveEstimate | null {
  const profile = matchCurveProfile(substance, log);
  if (!profile || !profile.source?.trim() || profile.tmaxMin === null || profile.tmaxMax === null || profile.halfLifeMin === null || profile.halfLifeMax === null) return null;
  // Preserve historical values, but block a regulatory oral source misapplied to a nasal tablet.
  if (canonicalRoute(log.route) === 'intranasal' && /metilfenidat|methylphenidat/.test(norm(substance.name+' '+substance.generic)) && /dailymed|medicines\.org\.uk/i.test(profile.source)) return null;
  // A documented subjective timeline without PK evidence can still be displayed as phases; never as a plasma curve.
  if (validateCurveProfile(profile).length) return null;
  const startMs = new Date(log.at).getTime();
  if (!Number.isFinite(startMs) || startMs > nowMs) return null;
  const dose = doseAmplitude(profile, log);
  const qualityNotes: string[] = [];
  if (profile.confidence !== "verificado") qualityNotes.push("Evidência parcial; interpretar com cautela.");
  if (releaseFamily(log.formulation) === "unknown" && releaseFamily(profile.release || profile.formulation) !== "unknown") {
    qualityNotes.push("O registro não informa explicitamente o tipo de liberação; o perfil único compatível foi usado com ressalva.");
  }
  if (!log.formulation) qualityNotes.push("Formulação ausente no registro: único perfil documentado para a via usado apenas como hipótese temporal; confirme IR/ER e apresentação.");
  if (log.isDoseEstimate) qualityNotes.push("Quantidade marcada como estimada.");
  if (profile.limitations) qualityNotes.push(profile.limitations);
  return {
    log,
    substance,
    profile,
    startMs,
    peakStartMs: startMs + profile.tmaxMin * MINUTE,
    peakEndMs: startMs + profile.tmaxMax * MINUTE,
    endMs: startMs + (profile.tmaxMax + profile.halfLifeMax * 4) * MINUTE,
    effectOnsetStartMs: profile.effectOnsetMin === null ? null : startMs + profile.effectOnsetMin * MINUTE,
    effectOnsetEndMs: profile.effectOnsetMax === null ? null : startMs + profile.effectOnsetMax * MINUTE,
    effectDurationStartMs: profile.effectDurationMin === null ? null : startMs + profile.effectDurationMin * MINUTE,
    effectDurationEndMs: profile.effectDurationMax === null ? null : startMs + profile.effectDurationMax * MINUTE,
    amplitude: dose.amplitude,
    doseScaled: dose.applied,
    doseMessage: dose.message,
    qualityNotes,
  };
}

export function estimatePhaseAtLog(estimate: CurveEstimate | null, atMs: number): CurvePhase {
  if (!estimate) return "não estimável";
  return phaseAt(estimate.profile, (atMs - estimate.startMs) / MINUTE);
}

function ruleMatchesSubstance(rule: Interaction, target: Substance): boolean {
  const label = norm(rule.with);
  if (!label) return false;
  const aliases = [target.name, target.generic, ...target.synonyms].map(norm).filter((value) => value.length >= 3);
  if (aliases.some((alias) => label.includes(alias) || alias.includes(label))) return true;
  const classes = [target.drugClass, ...target.subclasses].map(norm).filter((value) => value.length >= 5);
  return classes.some((item) => label === item || label.includes(item) || item.includes(label));
}

function matchRule(a: Substance, b: Substance): Interaction | undefined {
  const fromA = a.interactions.find((rule) => ruleMatchesSubstance(rule, b));
  if (fromA) return fromA;
  return b.interactions.find((rule) => ruleMatchesSubstance(rule, a));
}

/** Resolve registros antigos por ID e registros em texto livre por nome/alias cadastrado. */
export function resolveLogSubstance(log: DoseLog, substances: Substance[]): Substance | undefined {
  return identifyExposure(log, substances).substance;
}

function doseContext(log: DoseLog, estimate: CurveEstimate | null, substance: Substance, data: AppData): string {
  const amount = log.amount ? `${log.amount} ${log.unit}`.trim() : "quantidade não informada";
  const toleranceRecords = (data.clinicalContext?.tolerances ?? []).filter((record) =>
    participantMatches(record.participant, substance, data.knowledgeTerms),
  );
  const recordedTolerance = toleranceRecords
    .sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt))[0];
  const toleranceParts = [
    log.toleranceContext?.trim() ? "Contexto do registro: " + log.toleranceContext.trim() : "",
    recordedTolerance
      ? "Tolerância cadastrada: " + recordedTolerance.status + " (" + recordedTolerance.type + "; " + recordedTolerance.effect + "; " + recordedTolerance.exposureDuration + ")."
      : "",
  ].filter(Boolean);
  const tolerance = toleranceParts.length ? " " + toleranceParts.join(" ") : " Tolerância individual: não informada.";
  return amount + ". " + (estimate ? estimate.doseMessage : "Curva não estimável para a via/formulação registrada.") + tolerance;
}

function unknownInteraction(a: Substance, b: Substance): Interaction {
  return {
    id: "context-" + a.id + "-" + b.id,
    with: b.name,
    type: "análise contextual sem regra específica",
    mechanism: "Não há mecanismo específico cadastrado para este par. A análise temporal não permite inferir mecanismo.",
    severity: "desconhecida",
    evidence: "nao_verificado",
    caution: "Não há regra de interação cadastrada para este par. Isso não significa ausência de interação ou segurança da associação.",
    source: "Base local de interações: nenhuma regra específica encontrada",
    reviewedAt: "",
    possibleHarms: "Não determinado pela base atual.",
    limitations: "Não classificar como seguro; dados insuficientes para caracterizar a interação.",
  };
}

function nearbyVitalsForEvents(vitals: Vital[], ...eventTimes: number[]): Vital[] {
  const nearest = vitals
    .map((vital) => {
      const at = Date.parse(vital.at);
      const distance = Math.min(...eventTimes.map((time) => Math.abs(at - time)));
      return { vital, distance };
    })
    .filter((item) => Number.isFinite(item.distance) && item.distance <= 6 * 60 * MINUTE)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 4)
    .map((item) => item.vital);
  return [...new Map(nearest.map((vital) => [vital.id, vital])).values()];
}

/**
 * Analisa regras explícitas com 3+ participantes usando eventos reais do diário.
 * Não encadeia pares nem cria regras multiparte por inferência.
 */
export function buildMultipartyTemporalFindings(data: AppData, days = 30, nowMs = Date.now()): MultipartyInteractionFinding[] {
  const cutoff = nowMs - days * DAY;
  const logs = data.logs
    .filter((log) => {
      const at = Date.parse(log.at);
      return !log.demo && Number.isFinite(at) && at >= cutoff && at <= nowMs;
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const resolved = logs.flatMap((log) => {
    const substance = resolveLogSubstance(log, data.substances);
    return substance ? [{ log, substance }] : [];
  });
  const cache = new Map<string, CurveEstimate | null>();
  const estimateFor = (log: DoseLog, substance: Substance) => {
    if (!cache.has(log.id)) cache.set(log.id, estimateCurve(substance, log, nowMs));
    return cache.get(log.id) ?? null;
  };
  const findings: MultipartyInteractionFinding[] = [];
  const seen = new Set<string>();

  for (const rule of data.interactionRules ?? []) {
    if (rule.participants.length < 3) continue;
    const candidates = rule.participants.map((participant) =>
      resolved.filter(({ substance }) => participantMatches(participant, substance, data.knowledgeTerms)),
    );
    if (candidates.some((items) => items.length === 0)) continue;

    const chosen: Array<{ log: DoseLog; substance: Substance }> = [];
    const visit = (index: number) => {
      if (index === candidates.length) {
        const sorted = [...chosen].sort((a, b) => Date.parse(a.log.at) - Date.parse(b.log.at));
        const key = rule.id + ":" + sorted.map(({ log }) => log.id).sort().join(":");
        if (seen.has(key)) return;
        seen.add(key);
        const eventTimes = sorted.map(({ log }) => Date.parse(log.at)).sort((a, b) => a - b);
        const analysisTime = eventTimes[Math.floor(eventTimes.length / 2)] ?? nowMs;
        const exposures = sorted.map(({ log, substance }) => {
          const estimate = estimateFor(log, substance);
          return {
            log,
            substance,
            estimate,
            phaseAtAnalysis: estimatePhaseAtLog(estimate, analysisTime),
            doseContext: doseContext(log, estimate, substance, data),
          };
        });
        const estimates = exposures.map((item) => item.estimate);
        const complete = estimates.every((item): item is CurveEstimate => item !== null);
        const overlapStart = complete
          ? Math.max(...estimates.map((item) => item.startMs + (item.profile.absorptionLagMin ?? 0) * MINUTE))
          : null;
        const overlapEnd = complete ? Math.min(...estimates.map((item) => item.endMs)) : null;
        const temporalStatus: TemporalStatus = !complete
          ? "inconclusiva"
          : overlapStart !== null && overlapEnd !== null && overlapEnd >= overlapStart
            ? "sobreposição estimada"
            : "sem sobreposição estimada";
        const limitations = [
          "Regra multiparte explícita cadastrada; não foi inferida por encadeamento de interações binárias.",
          ...exposures.flatMap((item) => item.estimate
            ? item.estimate.qualityNotes
            : ["Curva de " + item.substance.name + " não estimável para a via/formulação registrada."]),
          "Sobreposição temporal modelada não quantifica risco, sinergia, intensidade nem causalidade.",
          "Ausência de sobreposição estimada não exclui efeitos tardios, metabólitos ou interação farmacodinâmica.",
          "Tolerância, dose e contexto individual permanecem descritivos; não reduzem automaticamente gravidade.",
        ];
        findings.push({
          key,
          rule,
          exposures,
          temporalStatus,
          overlapStartMs: temporalStatus === "sobreposição estimada" ? overlapStart : null,
          overlapEndMs: temporalStatus === "sobreposição estimada" ? overlapEnd : null,
          limitations: [...new Set(limitations)],
        });
        return;
      }

      for (const candidate of candidates[index] ?? []) {
        if (chosen.some((item) => item.log.id === candidate.log.id || item.substance.id === candidate.substance.id)) continue;
        chosen.push(candidate);
        visit(index + 1);
        chosen.pop();
      }
    };
    visit(0);
  }
  return findings;
}

export function buildTemporalInteractionFindings(data: AppData, days = 30, nowMs = Date.now()): InteractionFinding[] {
  const cutoff = nowMs - days * DAY;
  const logs = data.logs
    .filter((log) => {
      const at = Date.parse(log.at);
      return !log.demo && Number.isFinite(at) && at >= cutoff && at <= nowMs;
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const substances = data.substances;
  const cache = new Map<string, CurveEstimate | null>();
  const getEstimate = (log: DoseLog, substance: Substance) => {
    if (!cache.has(log.id)) cache.set(log.id, estimateCurve(substance, log, nowMs));
    return cache.get(log.id) ?? null;
  };
  const findings: InteractionFinding[] = [];

  for (let i = 0; i < logs.length; i += 1) {
    for (let j = i + 1; j < logs.length; j += 1) {
      const logA = logs[i];
      const logB = logs[j];
      if (!logA || !logB) continue;
      const substanceA = resolveLogSubstance(logA, substances);
      const substanceB = resolveLogSubstance(logB, substances);
      if (!substanceA || !substanceB) continue;
      const repeatedSubstance = substanceA.id === substanceB.id;
      const matchedRules = findPairRules(substanceA, substanceB, data);
      const severityRank = { desconhecida: 0, leve: 1, moderada: 2, grave: 3, contraindicada: 4 };
      const matchedRule = [...matchedRules].sort((a, b) => severityRank[b.severity] - severityRank[a.severity])[0];
      const rule = matchedRule ?? unknownInteraction(substanceA, substanceB);

      const estimateA = getEstimate(logA, substanceA);
      const estimateB = getEstimate(logB, substanceB);
      const overlapStart = estimateA && estimateB ? Math.max(estimateA.startMs + (estimateA.profile.absorptionLagMin ?? 0) * MINUTE, estimateB.startMs + (estimateB.profile.absorptionLagMin ?? 0) * MINUTE) : null;
      const overlapEnd = estimateA && estimateB ? Math.min(estimateA.endMs, estimateB.endMs) : null;
      const temporalStatus: TemporalStatus = !estimateA || !estimateB
        ? "inconclusiva"
        : overlapStart !== null && overlapEnd !== null && overlapEnd >= overlapStart
          ? "sobreposição estimada"
          : "sem sobreposição estimada";
      const midpoint = overlapStart !== null && overlapEnd !== null && overlapEnd >= overlapStart
        ? overlapStart + (overlapEnd - overlapStart) / 2
        : (new Date(logA.at).getTime() + new Date(logB.at).getTime()) / 2;
      const key = [logA.id, logB.id].sort().join(":");
      const limitations = [
        ...(!estimateA ? [`Curva de ${substanceA.name} não estimável para este registro.`] : estimateA.qualityNotes),
        ...(!estimateB ? [`Curva de ${substanceB.name} não estimável para este registro.`] : estimateB.qualityNotes),
        "A ausência de sobreposição estimada não significa ausência de interação ou segurança.",
        "Meia-vida e cauda modelada não definem eliminação completa nem janela segura.",
        "Tolerância é contextual e específica por efeito; não foi usada para reduzir automaticamente a gravidade ou presumir proteção.",
        ...(!matchedRule ? ["Nenhuma regra específica foi encontrada na base para este par; o achado é contextual e não confirma uma interação farmacológica."] : []),
      ];
      findings.push({
        matchedRules,
        hasRule: matchedRules.length > 0,
        key,
        logA,
        logB,
        substanceA,
        substanceB,
        rule,
        temporalStatus,
        overlapStartMs: temporalStatus === "sobreposição estimada" ? overlapStart : null,
        overlapEndMs: temporalStatus === "sobreposição estimada" ? overlapEnd : null,
        phaseAAtB: estimatePhaseAtLog(estimateA, new Date(logB.at).getTime()),
        phaseBAtA: estimatePhaseAtLog(estimateB, new Date(logA.at).getTime()),
        doseContextA: doseContext(logA, estimateA, substanceA, data),
        doseContextB: doseContext(logB, estimateB, substanceB, data),
        intervalMinutes: Math.round(Math.abs(new Date(logB.at).getTime() - new Date(logA.at).getTime()) / MINUTE),
        repeatedSubstance,
        nearbyVitals: nearbyVitalsForEvents(data.vitals, new Date(logA.at).getTime(), new Date(logB.at).getTime()),
        limitations: [...new Set(limitations)],
      });
    }
  }
  return findings;
}
