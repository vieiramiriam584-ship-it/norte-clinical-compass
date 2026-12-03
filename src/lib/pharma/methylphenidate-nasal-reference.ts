import type { CurveRow } from "@/lib/db/workspace";
import { canonicalExposureRoute } from "./dose-selection";
import type { RecordedProductIdentity } from "./types";

/** Editorial timings, verified against the original Journal Android data and wiki.
 * These are subjective phase DURATIONS, not plasma PK or clinical effect estimates.
 * Only the numeric durations are reused; no app code, dose weights or mechanisms.
 */
export const METHYLPHENIDATE_NASAL_REFERENCE = {
  id: "psychonautwiki-methylphenidate-insufflated",
  version: "8224449a62e26ffd448aade0a7079b005fdd9d37",
  label: "Metilfenidato intranasal · referência comunitária",
  sourceUrl: "https://psychonautwiki.org/wiki/Methylphenidate",
  datasetUrl: "https://github.com/isaakhanimann/psychonautwiki-journal-android/blob/8224449a62e26ffd448aade0a7079b005fdd9d37/app/src/main/assets/Substances.json",
  dataPath: "substances[name=Methylphenidate].roas[name=insufflated].duration",
  provenanceMarker: "[referencia-comunitaria:psychonautwiki-methylphenidate-insufflated]",
  durationsMinutes: {
    onset: { min: 5, max: 20 },
    comeup: { min: 15, max: 40 },
    peak: { min: 30, max: 45 },
    offset: { min: 120, max: 240 },
    total: { min: 120, max: 240 },
    afterEffects: { min: 60, max: 240 },
  },
  phaseSumMinutes: { min: 170, max: 345 },
  limitations: "Tempos editoriais comunitários do PsychonautWiki/Journal; não são ensaio PK/PD, eficácia terapêutica, intensidade individual nem janela de segurança. A confiança anteriormente cadastrada não valida os campos completados por esta referência comunitária. Onset é tempo até os primeiros efeitos; come-up, peak e offset são durações sequenciais. A soma das fases é 170–345 min e diverge do total editorial de 120–240 min; os dois dados são preservados sem correção implícita. After-effects são separados do total. Não inferir Tmax, meia-vida, biodisponibilidade, Ka, relação dose–efeito, tolerância, acúmulo ou risco a partir desse desenho.",
} as const;

export type MethylphenidateIdentity = { name?: string; generic?: string };
export type NasalReferenceIdentity = {
  route?: string;
  formulation?: string;
  label?: string;
  release?: string;
  formulationId?: string | null;
  recordedProduct?: RecordedProductIdentity;
};
export type NasalReferenceEligibility = { eligible: boolean; reason: string };
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const text = (value: unknown) => typeof value === "string" ? value : "";

/** Actual route and IR evidence must belong to the event/profile being drawn.
 * The current substance name alone never proves release for a historical event.
 * An oral product snapshot is allowed: it identifies the product, not its use route.
 */
export function methylphenidateNasalReferenceEligibility(
  substance: MethylphenidateIdentity | null | undefined,
  identity: NasalReferenceIdentity,
): NasalReferenceEligibility {
  const product = identity.recordedProduct;
  const descriptions = [identity.formulation, identity.label, identity.release,
    product?.label, product?.presentation, product?.release, product?.technology].map(text);
  const substanceNames = [substance?.name, substance?.generic].map(text).filter(value=>value.trim());
  // Product wording may refine identity, but can never replace a named substance.
  const molecule = normalize((substanceNames.length ? substanceNames : descriptions).join(" "));
  const allNames = normalize([...substanceNames, ...descriptions].join(" ")).replace(/\bd\s*[,/]\s*l\b/g,"dl");
  if (/dexmetilfenidat|dexmethylphenidat|serdex|\b[dl][\s–-]+(?:mph|metilfenidat\w*|methylphenidat\w*|threo)|\bfocalin\b|\bazstarys\b|\b[24]f\s*[-–]?\s*mph\b|\bethylphenidat|\bisopropylphenidat/.test(allNames))
    return { eligible: false, reason: "A referência é de metilfenidato racêmico; outro enantiômero, pró-fármaco ou análogo exige referência própria." };
  if (!/\b(?:metilfenidato|methylphenidate|ritalina?|concerta)\b/.test(molecule))
    return { eligible: false, reason: "A identidade de metilfenidato racêmico não está documentada." };
  if (canonicalExposureRoute(identity.route ?? "") !== "intranasal")
    return { eligible: false, reason: "A referência descreve somente a via intranasal explicitamente registrada." };
  if (identity.formulationId && product?.id && identity.formulationId !== product.id)
    return { eligible: false, reason: "O vínculo da apresentação diverge do produto histórico registrado." };
  const release = normalize(descriptions.join(" "));
  if (/\b(?:xr|er|xl|sr|cr|dr|la|lp|mr|oros|depot|concerta)\b|prolongad|estendid|sustained|extended|modified|modificad|retardad|controlad|osmotic|bifasic|pulsatil|transderm/.test(release))
    return { eligible: false, reason: "Liberação modificada ou conflitante: a referência intranasal IR não será transferida para esse produto." };
  if (!/\bir\b|\bimediat[ao]\b|\bimmediate\b/.test(release))
    return { eligible: false, reason: "A liberação IR precisa estar documentada na apresentação ou no registro histórico." };
  return { eligible: true, reason: "Referência visual comunitária de metilfenidato racêmico IN com apresentação IR documentada." };
}

const timingFields = [
  { key: "effect_onset", label: "Onset", reference: "onset", unit: "min" },
  { key: "come_up", label: "Come-up", reference: "comeup", unit: "min" },
  { key: "peak_duration", label: "Peak", reference: "peak", unit: "min" },
  { key: "offset_duration", label: "Offset", reference: "offset", unit: "h" },
  { key: "subjective_total", label: "Total subjetivo", reference: "total", unit: "h" },
  { key: "after_effects", label: "After-effects", reference: "afterEffects", unit: "h" },
] as const;
const empty = (value: unknown) => value == null || value === "";

export type NasalTimingFill = NasalReferenceEligibility & {
  patch: Partial<CurveRow>;
  filledFields: string[];
  preservedFields: string[];
  conflicts: string[];
};

/** Pure draft proposal. Never saves, overwrites values, fills PK or repairs ranges.
 * A partial interval is left untouched if its completed bounds would conflict.
 * Provenance is appended, preserving existing text, so a mixed-source draft can
 * never silently acquire the status of a clinical time course.
 */
export function fillEmptyMethylphenidateNasalTiming(
  row: Partial<CurveRow>,
  substance?: MethylphenidateIdentity | null,
): NasalTimingFill {
  const eligibility = methylphenidateNasalReferenceEligibility(substance, row);
  const result: NasalTimingFill = { ...eligibility, patch: {}, filledFields: [], preservedFields: [], conflicts: [] };
  if (!eligibility.eligible) return result;
  const raw = row as Record<string, unknown>;
  const patch = result.patch as Record<string, unknown>;
  const priorUnits = row.timeline_units;
  const units: Record<string, unknown> = priorUnits && typeof priorUnits === "object" && !Array.isArray(priorUnits) ? { ...priorUnits } : {};
  let unitsChanged = false;
  for (const field of timingFields) {
    const loKey = field.key + "_min", hiKey = field.key + "_max";
    const loMissing = empty(raw[loKey]), hiMissing = empty(raw[hiKey]);
    if (!loMissing) result.preservedFields.push(loKey);
    if (!hiMissing) result.preservedFields.push(hiKey);
    if (!loMissing && !hiMissing) continue;
    const reference = METHYLPHENIDATE_NASAL_REFERENCE.durationsMinutes[field.reference];
    const lo = loMissing ? reference.min : raw[loKey], hi = hiMissing ? reference.max : raw[hiKey];
    if (typeof lo !== "number" || typeof hi !== "number" || !Number.isFinite(lo) || !Number.isFinite(hi) || lo < 0 || hi < 0 || lo > hi) {
      result.conflicts.push(field.label + ": o valor existente conflita com a referência; intervalo preservado para revisão manual.");
      continue;
    }
    if (loMissing) { patch[loKey] = lo; result.filledFields.push(loKey); }
    if (hiMissing) { patch[hiKey] = hi; result.filledFields.push(hiKey); }
    if (empty(units[field.key]) && (priorUnits == null || typeof priorUnits === "object" && !Array.isArray(priorUnits))) {
      units[field.key] = field.unit;
      unitsChanged = true;
    }
  }
  if (!result.filledFields.length) return result;
  if (unitsChanged) patch.timeline_units = units;
  const reference = METHYLPHENIDATE_NASAL_REFERENCE;
  const priorSource = text(row.effect_timeline_source);
  if (!priorSource.includes(reference.datasetUrl)) {
    patch.effect_timeline_source = [priorSource, `Referência comunitária PsychonautWiki/Journal: ${reference.sourceUrl}\nDataset editorial: ${reference.datasetUrl}`].filter(Boolean).join("\n");
  }
  const priorLimits = text(row.effect_timeline_limitations);
  const filledNote = "Campos completados no rascunho: " + result.filledFields.join(", ") + ". Valores anteriores preservados.";
  patch.effect_timeline_limitations = [priorLimits,
    ...(!priorLimits.includes(reference.provenanceMarker) ? [reference.provenanceMarker + " " + reference.limitations] : []),
    filledNote,
  ].filter(Boolean).join("\n");
  if (!text(row.effect_timeline_confidence).trim()) patch.effect_timeline_confidence = "nao_verificado";
  return result;
}
