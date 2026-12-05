import type { CurveProfile, DoseLog, Substance } from "@/lib/pharma/types";
import { matchVisualCurveProfile, relativeCurveAt } from "@/lib/pharma/curve-engine";
import { CLONIDINE_STUDY_PROFILE, conventionalOralClonidine } from "@/lib/pharma/clonidine-reference";
import { validateCurveProfile } from "@/lib/pharma/pharmacology-validation";
import { canonicalExposureRoute } from "@/lib/pharma/dose-selection";

/** Read-only visual fallback. NEVER feed these values to clinical risk/interaction
 * estimators or label them as measured pharmacokinetic concentrations.
 */
export interface VisualPkProxy {
  substance: Substance;
  profile: CurveProfile;
  startMs: number;
  notice: string;
}
export function visualPkProxyForDose(substance: Substance, log: DoseLog): VisualPkProxy | null {
  const savedProfile=matchVisualCurveProfile(substance,log);
  if (!Number.isFinite(Date.parse(log.at))) return null;
  const hasTimes = (p: CurveProfile) => [p.tmaxMin, p.tmaxMax, p.halfLifeMin, p.halfLifeMax, p.absorptionRatePerMinute].some(value => value != null);
  const boundOrOral = (substance.curveProfiles ?? []).filter(p => canonicalExposureRoute(p.route) === "oral" &&
    (!log.formulationId || !p.formulationId || p.formulationId === log.formulationId));
  const studyEligible = conventionalOralClonidine(substance, log, savedProfile) &&
    (savedProfile ? !hasTimes(savedProfile) : !boundOrOral.some(hasTimes));
  const selected = studyEligible ? CLONIDINE_STUDY_PROFILE : savedProfile;
  if (!selected) return null;
  // Downgrade to a visual-only first-order agnostic shape in memory; never persist
  // this replacement or pretend Ka was estimated from Tmax + terminal half-life.
  const profile:CurveProfile={...selected,model:"temporal_proxy",superpositionValidated:false};
  if (profile.tmaxMin == null || profile.tmaxMax == null ||
      profile.halfLifeMin == null || profile.halfLifeMax == null ||
      profile.tmaxMin <= 0 || profile.halfLifeMin <= 0 ||
      validateCurveProfile(profile).length) return null;
  const text=(profile.label+" "+profile.formulation+" "+substance.name+" "+substance.generic).toLowerCase();
  if (/metilfenidat|methylphenidat/.test(text)
    && canonicalExposureRoute(log.route) === "intranasal"
    && /dailymed|medicines\.org\.uk/i.test(profile.source)) return null;
  // Retain the existing prohibition against treating community subjective tables
  // as human plasma PK evidence.
  if (/psychonautwiki|erowid|tripsit|reddit/i.test(profile.source)) return null;
  return {
    substance,profile,startMs:Date.parse(log.at),
    notice:studyEligible ? CLONIDINE_STUDY_PROFILE.population+" "+CLONIDINE_STUDY_PROFILE.limitations : "Proxy gráfico parametrizado pelos intervalos cadastrados de Tmax e t½. Não é concentração medida nem PK quantitativa validada. Sem Ka, a subida é uma hipótese de interpolação."
  };
}
export function visualPkProxyValue(p: VisualPkProxy, atMs: number): number {
  return relativeCurveAt(p.profile,(atMs-p.startMs)/60_000);
}
