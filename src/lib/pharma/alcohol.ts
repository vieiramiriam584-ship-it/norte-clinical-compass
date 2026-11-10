export type AlcoholNumericInput = number | string | null | undefined;

export interface AlcoholEthanolCalculation {
  ethanolML: number;
  ethanolGrams: number;
}

export interface AlcoholFormCalculation {
  valid: boolean;
  ethanolMl: number | null;
  ethanolGrams: number | null;
  error: string | null;
}

export const ETHANOL_DENSITY_G_PER_ML = 0.789;

/** Interpreta números em formato brasileiro (vírgula) ou internacional (ponto). */
export function parseAlcoholNumber(value: AlcoholNumericInput): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value == null) return null;
  const normalized = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!normalized || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Identifica a ficha de etanol sem depender de maiúsculas ou acentuação. */
export function isAlcoholSubstance(value?: string | null): boolean {
  const normalized = String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("pt-BR");
  return normalized.includes("alcool") || normalized.includes("etanol") || normalized.includes("ethanol");
}

/**
 * Calcula somente o volume/massa aproximados de etanol ingerido.
 * Não estima alcoolemia, intoxicação, comprometimento ou aptidão para dirigir.
 */
export function calculateAlcoholEthanol(
  consumedBeverageML: AlcoholNumericInput,
  alcoholByVolumePercent: AlcoholNumericInput,
): AlcoholEthanolCalculation | null {
  const consumedML = parseAlcoholNumber(consumedBeverageML);
  const abvPercent = parseAlcoholNumber(alcoholByVolumePercent);
  if (consumedML == null || abvPercent == null || consumedML <= 0 || abvPercent <= 0 || abvPercent > 100) {
    return null;
  }

  const ethanolML = consumedML * (abvPercent / 100);
  return {
    ethanolML,
    ethanolGrams: ethanolML * ETHANOL_DENSITY_G_PER_ML,
  };
}

/** Adaptador com mensagens de validação para o formulário do Diário. */
export function calculateEthanol(
  consumedBeverageML: AlcoholNumericInput,
  alcoholByVolumePercent: AlcoholNumericInput,
  containerVolumeML?: AlcoholNumericInput,
): AlcoholFormCalculation {
  const consumedML = parseAlcoholNumber(consumedBeverageML);
  const abvPercent = parseAlcoholNumber(alcoholByVolumePercent);
  const containerML = parseAlcoholNumber(containerVolumeML);

  if (containerML == null || containerML <= 0) {
    return { valid: false, ethanolMl: null, ethanolGrams: null, error: "Informe o volume da bebida/embalagem em mL, maior que zero." };
  }
  if (consumedML == null || consumedML <= 0) {
    return { valid: false, ethanolMl: null, ethanolGrams: null, error: "Informe o volume consumido em mL." };
  }
  if (abvPercent == null || abvPercent <= 0 || abvPercent > 100) {
    return { valid: false, ethanolMl: null, ethanolGrams: null, error: "Informe o teor alcoólico entre 0 e 100%." };
  }

  const calculation = calculateAlcoholEthanol(consumedML, abvPercent);
  if (!calculation) {
    return { valid: false, ethanolMl: null, ethanolGrams: null, error: "Confira o volume e o teor alcoólico informados." };
  }
  return { valid: true, ethanolMl: calculation.ethanolML, ethanolGrams: calculation.ethanolGrams, error: null };
}
