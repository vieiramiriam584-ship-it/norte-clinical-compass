/**
 * Perfis documentais de dose por via, formulação, população e indicação.
 * Dados estruturados são armazenados em substances.advanced.doseProfiles
 * para manter compatibilidade com a ficha e com os campos avançados legados.
 * NÃO convertem categorias descritivas em recomendação de prescrição.
 */
export const DOSE_LEVELS = [
  { key: "threshold", label: "Limiar (threshold)" },
  { key: "light", label: "Leve (light)" },
  { key: "common", label: "Comum (common)" },
  { key: "strong", label: "Forte (strong)" },
  { key: "heavy", label: "Muito forte (heavy)" },
] as const;

export type DoseLevel = (typeof DOSE_LEVELS)[number]["key"];
export type DoseInterval = { min: number | null; max: number | null; notes: string };

export interface DoseProfile {
  id: string;
  label: string;
  mode: "clinico" | "descritivo";
  indication: string;
  route: string;
  formulation_id: string;
  population: string;
  schema_version?: number;
  starting?: string; maintenance?: string; titration?: string; frequency?: string; maximum?: string; adjustments?: string;
  origins?: Record<string,string>; rules?: Record<string,string>;
  tolerance_context: string;
  dose_unit: string;
  concentration_value: number | null;
  concentration_unit: string;
  clinical_min: number | null;
  clinical_usual: number | null;
  clinical_max: number | null;
  tiers: Record<DoseLevel, DoseInterval>;
  evidence_type: string;
  source_text: string;
  limitations: string;
  notes: string;
}

export const DOSE_UNITS = ["mg", "µg", "g", "mg/kg", "µg/kg", "mL", "gotas", "comprimidos", "cápsulas", "UI", "outro"] as const;
export const EVIDENCE_TYPES = [
  { value: "bula", label: "Bula regulatória" },
  { value: "diretriz", label: "Diretriz clínica" },
  { value: "estudo", label: "Estudo científico" },
  { value: "observacao", label: "Observação clínica" },
  { value: "comunitaria", label: "Fonte comunitária (secundária)" },
  { value: "nao_classificada", label: "Não classificada" },
] as const;

function emptyTiers(): DoseProfile["tiers"] {
  return {
    threshold: { min: null, max: null, notes: "" },
    light: { min: null, max: null, notes: "" },
    common: { min: null, max: null, notes: "" },
    strong: { min: null, max: null, notes: "" },
    heavy: { min: null, max: null, notes: "" },
  };
}

export function createDoseProfile(id: string): DoseProfile {
  return {
    id, label: "", mode: "clinico", indication: "", route: "", formulation_id: "",
    population: "", tolerance_context: "", dose_unit: "mg", concentration_value: null,
    concentration_unit: "mg/mL", clinical_min: null, clinical_usual: null, clinical_max: null,
    tiers: emptyTiers(), evidence_type: "nao_classificada", source_text: "",
    limitations: "", notes: "",
  };
}

const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** Normaliza apenas campos utilizados pelo editor, preservando chaves extras dos perfis. */
export function doseProfilesOf(advanced: unknown): DoseProfile[] {
  if (!object(advanced) || !Array.isArray(advanced["doseProfiles"])) return [];
  return (advanced["doseProfiles"] as unknown[]).filter(object).map((raw) => {
    const initial = createDoseProfile(String(raw["id"] || ""));
    const givenTiers: Record<string, unknown> = object(raw["tiers"]) ? raw["tiers"] : {};
    const tiers = Object.fromEntries(
      DOSE_LEVELS.map(({ key }) => [key, { ...initial.tiers[key], ...(object(givenTiers[key]) ? givenTiers[key] : {}) }]),
    ) as DoseProfile["tiers"];
    return { ...initial, ...raw, tiers } as DoseProfile;
  });
}

/** Mantém os demais campos advanced, inclusive dados não reconhecidos vindos de importações. */
export function withDoseProfiles(advanced: unknown, profiles: DoseProfile[]): Record<string, unknown> {
  return { ...(object(advanced) ? advanced : {}), doseProfiles: profiles };
}

function validNumber(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= 0;
}

/** Valida sem preencher lacunas: faixas desconhecidas ficam nulas, nunca estimadas. */
export function validateDoseProfiles(profiles: DoseProfile[]): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const [index, p] of profiles.entries()) {
    const name = p.label.trim() || "Perfil " + (index + 1);
    if (!p.id || ids.has(p.id)) errors.push(name + ": identificador ausente ou duplicado.");
    ids.add(p.id);
    if (p.schema_version===2) {
      for (const [field,origin] of Object.entries(p.origins??{})) {
        if(origin==="Documentado" && (!p.source_text.trim()||!p.indication.trim()||!p.population.trim()))errors.push(name+" exige fonte, indicação e população para documentar "+field+".");
        if(origin==="Inferido"&&!p.rules?.[field]?.trim())errors.push(name+" exige a regra de inferência para "+field+".");
      }
    }
    if (!p.route.trim()) errors.push(name + ": informe a via.");
    if (!p.dose_unit.trim()) errors.push(name + ": informe a unidade da dose.");
    const check = (value: number | null, label: string) => {
      if (value !== null && !validNumber(value)) errors.push(name + ": " + label + " deve ser um número não negativo.");
    };
    check(p.concentration_value, "concentração");
    if (p.concentration_value !== null && p.concentration_value <= 0) errors.push(name + ": concentração deve ser maior que zero.");
    if (p.mode === "clinico") {
      check(p.clinical_min, "dose mínima");
      check(p.clinical_usual, "dose usual");
      check(p.clinical_max, "dose máxima");
      if (p.clinical_min !== null && p.clinical_usual !== null && p.clinical_min > p.clinical_usual)
        errors.push(name + ": dose mínima maior que dose usual.");
      if (p.clinical_usual !== null && p.clinical_max !== null && p.clinical_usual > p.clinical_max)
        errors.push(name + ": dose usual maior que dose máxima.");
      if (p.clinical_min !== null && p.clinical_max !== null && p.clinical_min > p.clinical_max)
        errors.push(name + ": dose mínima maior que dose máxima.");
    } else {
      for (const { key, label } of DOSE_LEVELS) {
        const range = p.tiers[key];
        if (!range) continue;
        check(range.min, label + " mínimo");
        check(range.max, label + " máximo");
        if (range.min !== null && range.max !== null && range.min > range.max)
          errors.push(name + ": " + label + " mínimo maior que máximo.");
      }
    }
  }
  return errors;
}

/** A ordenação de chaves JSONB não altera a comparação de integridade. */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(canonicalJson).join(",") + "]";
  if (object(v)) return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canonicalJson(v[k])).join(",") + "}";
  return JSON.stringify(v) ?? "null";
}
