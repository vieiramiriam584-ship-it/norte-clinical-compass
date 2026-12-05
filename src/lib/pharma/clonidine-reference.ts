import { canonicalExposureRoute } from "./dose-selection";
import { normalize } from "@/lib/domain";
import type { CurveProfile, DoseLog, Substance } from "./types";

export const CLONIDINE_STUDY = "https://pubmed.ncbi.nlm.nih.gov/1245090/";
export const CLONIDINE_LABEL = "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=e413efdf-980b-4b33-80f1-5be899a10f01";
export const CLONIDINE_PRESSURE = [
  { minute: 0, systolic: 111, diastolic: 77 },
  { minute: 180, systolic: 87.2, diastolic: 60.4 },
  { minute: 480, systolic: 95.2, diastolic: 62.2 },
] as const;

export const isClonidineName = (name: string) =>
  /^(?:(?:cloridrato de )?clonidin[ae](?: hydrochloride)?|atensina|catapres)(?:\s+(?:ir|oral|comprimido|liberacao imediata|\d+(?:[.,]\d+)?\s*(?:mg|mcg|[µμu]g)))*$/.test(normalize(name).replace(/[()]/g," ").replace(/\s+/g," ").trim());

const immediate = /\b(ir|imediata|immediate|convencional|conventional|atensina)\b/;
const otherProduct = /\b(xr|er|xl|sr|cr|mr|lp|dr|tts|kapvay|onyda|jenloga)\b|prolongad|estendid|retard|modificad|extended|controlled|controlad|long.acting|patch|adesivo|transd[eé]rm|solu[cç]|solution|suspens|liquid|subling|inject|injet|manipulad|compounded|c[aá]psul|\+/;

/** Match the recorded event before consulting any personal curve. A later product edit
 * cannot turn a historically untyped tablet into an immediate-release exposure. */
export function conventionalOralClonidine(sub: Substance, log: DoseLog, matched: CurveProfile | null) {
  const identity = [sub.name, sub.generic].filter(Boolean);
  if (!identity.some(isClonidineName) || canonicalExposureRoute(log.route) !== "oral") return false;
  if (log.substanceId && log.substanceId !== sub.id) return false;
  const frozen = log.recordedProduct;
  if (frozen?.id && log.formulationId && frozen.id !== log.formulationId) return false;
  if (log.formulationId && !frozen?.id && matched?.formulationId!==log.formulationId &&
      !sub.formulations?.some(f=>f.id===log.formulationId && canonicalExposureRoute(f.route??"")==="oral")) return false;
  if (frozen?.route && canonicalExposureRoute(frozen.route) !== "oral") return false;
  const recorded = normalize([log.formulation, frozen?.label, frozen?.release, frozen?.technology, frozen?.presentation].filter(Boolean).join(" "));
  const names = normalize([...identity, log.substanceName].join(" "));
  if (otherProduct.test(recorded + " " + names) || (matched && otherProduct.test(normalize(matched.formulation + " " + matched.release)))) return false;
  const namedProduct = normalize(log.substanceName ?? sub.name);
  if (!recorded && !log.structuredProduct && isClonidineName(namedProduct) && immediate.test(namedProduct)) return true;
  const tablet = /comprimido|tablet|atensina|catapres/.test(recorded + " " + names);
  if (!tablet) return false;
  if (immediate.test(recorded) || immediate.test(namedProduct)) return true;
  if (!log.structuredProduct && !frozen && matched && /comprimido|tablet/.test(recorded) &&
      immediate.test(normalize(matched.release)) && !otherProduct.test(normalize(matched.formulation))) {
    const compatible = (sub.curveProfiles ?? []).filter(p=>canonicalExposureRoute(p.route)==="oral" &&
      (!log.formulationId || !p.formulationId || p.formulationId===log.formulationId));
    return compatible.length===1 && compatible[0].id===matched.id;
  }
  return false;
}

export const CLONIDINE_STUDY_PROFILE: CurveProfile = {
  id: "literatura-clonidina-oral-ir-dollery", label: "Clonidina oral IR · referência plasmática de Dollery",
  formulation: "Comprimido IR", route: "Oral", release: "IR", model: "temporal_proxy",
  absorptionLagMin: null, absorptionLagMax: null, effectOnsetMin: null, effectOnsetMax: null,
  tmaxMin: 90, tmaxMax: 90, halfLifeMin: 762, halfLifeMax: 762,
  effectDurationMin: null, effectDurationMax: null, doseScaling: "shape_only",
  doseRangeMin: null, doseRangeMax: null, doseRangeUnit: "", referenceDose: null,
  confidence: "parcial", population: "Cinco voluntários normotensos, dose oral única de 300 µg.",
  source: CLONIDINE_STUDY, superpositionValidated: false,
  limitations: "Índice plasmático relativo com subida interpolada. O tempo do pico e a meia-vida vêm do mesmo estudo. A altura do desenho não mede pressão, sedação ou concentração individual.",
  notes: "",
};
