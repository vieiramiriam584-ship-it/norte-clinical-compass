/** Formulários do tratamento não devem inferir a primeira via/formulação. */
export type TreatmentFormulationOption = {
  id: string;
  substance_id: string;
  label: string;
  route: string;
};

export function treatmentFormulations<T extends TreatmentFormulationOption>(
  formulations: readonly T[],
  substanceId: string,
): T[] {
  if (!substanceId) return [];
  return formulations
    .filter((f) => f.substance_id === substanceId && Boolean(f.label.trim()) && Boolean(f.route.trim()))
    .sort((a, b) =>
      (a.route + " " + a.label).localeCompare(b.route + " " + b.label, "pt-BR"),
    );
}

/** Unidade física é distinta da dose prescrita; não há conversão implícita. */
export const STOCK_UNITS = [
  { value: "comprimido(s)", label: "Comprimidos" },
  { value: "cápsula(s)", label: "Cápsulas" },
  { value: "frasco(s)", label: "Frascos" },
  { value: "ampola(s)", label: "Ampolas" },
  { value: "adesivo(s)", label: "Adesivos" },
  { value: "mL", label: "mL (volume)" },
  { value: "unidade(s)", label: "Outras unidades inteiras" },
] as const;

const unitValues: ReadonlySet<string> = new Set(STOCK_UNITS.map((u) => u.value));

/** Mensagem de erro ou null quando quantidade e unidade física são consistentes. */
export function stockQuantityError(
  quantity: number,
  unit: string,
  allowZero = false,
): string | null {
  if (!unitValues.has(unit))
    return "Unidade de estoque não reconhecida. Revise o cadastro do lote.";
  if (!Number.isFinite(quantity) || quantity < 0 || (!allowZero && quantity === 0))
    return "Informe uma quantidade válida e positiva.";
  // PostgreSQL numeric(12,3): impedir arredondamento implícito no banco.
  if (quantity > 100_000_000) return "Quantidade excede o limite aceito.";
  if (unit !== "mL" && !Number.isSafeInteger(quantity))
    return "Comprimidos, cápsulas, frascos, ampolas, adesivos e unidades exigem números inteiros.";
  if (unit === "mL" && Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 1e-7)
    return "Para mL, informe no máximo três casas decimais.";
  return null;
}
