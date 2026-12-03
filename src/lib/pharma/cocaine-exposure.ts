/**
 * Registro retrospectivo de massa de amostra de cocaína.
 * Pureza desconhecida NUNCA equivale a pureza de 100%.
 * A estimativa é de conteúdo químico, NÃO biodisponibilidade, segurança ou concentração.
 */
export type PurityStatus = "unknown" | "reported" | "laboratory";
export type ReportedIntensity = "" | "fraca" | "mediana" | "forte" | "muito_alta" | "sinais_de_toxicidade" | "nao_avaliada";

export const INTENSITY_OPTIONS: ReadonlyArray<{value: ReportedIntensity; label: string}> = [
  {value:"",label:"Não informada"},
  {value:"fraca",label:"Fraca (percebida)"},
  {value:"mediana",label:"Mediana (percebida)"},
  {value:"forte",label:"Forte (percebida)"},
  {value:"muito_alta",label:"Muito alta (percebida)"},
  {value:"sinais_de_toxicidade",label:"Sinais percebidos de toxicidade — requer avaliação"},
  {value:"nao_avaliada",label:"Não foi possível avaliar"},
];

export function isCocaineName(name: string): boolean {
  return /\b(coca[ií]na|cocaine)\b/i.test(name.normalize("NFC"));
}
export function parseMass(value: string): number | null {
  const text = value.trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(text)) return null;
  const n = Number(text.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}
export function sampleMassMg(value: string, unit: string): number | null {
  const n = parseMass(value);
  if (n === null) return null;
  const factor = unit === "mg" ? 1 : unit === "g" ? 1000 : unit === "µg" || unit === "mcg" ? .001 : null;
  if (factor === null) return null;
  const result = n * factor;
  return Number.isFinite(result) && result > 0 ? result : null;
}
export interface CocaineExposureMetadata {
  version: 1;
  type: "cocaine_sample";
  grade: string;
  purityStatus: PurityStatus;
  purityPercent: number | null;
  declaredSampleMg: number | null;
  estimatedCocaineMg: number | null;
  interpretation: "declared_sample_only" | "estimated_chemical_content";
}
export function cocaineSampleMetadata(
  amount: string, unit: string, grade: string, purityStatus: PurityStatus, purityInput: string,
): CocaineExposureMetadata {
  const declaredSampleMg = sampleMassMg(amount, unit);
  const p = purityStatus === "unknown" ? null : parsePercent(purityInput);
  const estimatedCocaineMg = declaredSampleMg !== null && p !== null ? declaredSampleMg * p / 100 : null;
  return {
    version: 1, type:"cocaine_sample",grade:grade.trim() || "Não informado",
    purityStatus, purityPercent:p, declaredSampleMg, estimatedCocaineMg,
    interpretation: estimatedCocaineMg === null ? "declared_sample_only" : "estimated_chemical_content",
  };
}
export function parsePercent(input: string): number | null {
  const text = input.trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(text)) return null;
  const n = Number(text.replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}
/** Observations are stored separately from effective_dose, which the database recalculates.
 * A versioned observational envelope is authoritative, including intentionally cleared fields.
 * Historical records without the envelope continue to read their legacy metadata. */
export function exposureMetadata(value: unknown, mealContext?: unknown): {cocaine?: CocaineExposureMetadata; perceivedIntensity?: ReportedIntensity} {
  const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
  const observed=obj(obj(mealContext).exposure_observations);
  const v = observed.version===1?observed:obj(value);
  return {
    cocaine: v.cocaine && typeof v.cocaine === "object" && !Array.isArray(v.cocaine) && (v.cocaine as {type?:string}).type==="cocaine_sample"
      ? v.cocaine as CocaineExposureMetadata : undefined,
    perceivedIntensity: INTENSITY_OPTIONS.some(x=>x.value === v.perceivedIntensity) ? v.perceivedIntensity as ReportedIntensity : undefined,
  };
}
export function formatCocaineExposure(metadata: CocaineExposureMetadata): string {
  if (metadata.declaredSampleMg === null) return "Quantidade da amostra não quantificável";
  const nominal = metadata.declaredSampleMg + " mg de amostra declarada";
  return metadata.estimatedCocaineMg === null ? nominal + " · pureza desconhecida (ativo não estimável)"
    : nominal + " · conteúdo químico estimado: " + Number(metadata.estimatedCocaineMg.toPrecision(6)) +
      " mg (" + metadata.purityPercent + "%; " + (metadata.purityStatus==="laboratory" ? "teor laboratorial informado" : "teor relatado") + ")";
}

/** Exact documentary aliases only; never equate pharmaceutical nasal solution with powder. */
export function cocainePresentationKey(route:string,formulation:string):string|null {
  const norm=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/\s+/g," ");
  const r=norm(route), f=norm(formulation);
  if(/^(intranasal|nasal)$/.test(r)&&["po","cocaina po intranasal","po intranasal"].includes(f))return "cocaine-powder-intranasal";
  if(/^(intravenosa|intravenous|iv)$/.test(r)&&f==="solucao cocaina intravenosa")return "cocaine-solution-intravenous";
  return null;
}
