import { normalize } from "@/lib/domain";
import type { DoseRow } from "@/lib/db/workspace";

export type ClinicalEventIntent = "administration" | "proposal" | "correction" | "simulation";
export function clinicalEventIntent(text: string): ClinicalEventIntent {
  const n = normalize(text);
  if (/\b(exemplo|simulacao|simulado|simulada|cenario hipotetico|comando modelo|suponha|se (?:ele |ela |eu )?tomasse)\b/.test(n)) return "simulation";
  if (/\b(corrigir|corrija|correcao|retificar|retifique|foram?\s+\d+(?:[.,]\d+)?\s*(?:mg|mcg|ug|g|ml)?\s*(?:ao|no) total|(?:ao|no) total|total do dia|total diario)\b/.test(n)) return "correction";
  if (/\b(pretendo|pretende|planejo|planeja|planejado|planejada|proposta|considerar|considere|amanha|tomarei|tomara|prescrever|prescrevi|prescrevo|sugiro|vamos (?:aumentar|reduzir|iniciar|trocar)|(?:deve|devera|vai|ira) tomar)\b/.test(n) || /^(?:plano|prescricao|esquema|hipotese)\s*[:—-]/.test(n)) return "proposal";
  return "administration";
}
export const INTENT_LABELS: Record<ClinicalEventIntent, string> = { administration: "Evento relatado", proposal: "Proposta / esquema", correction: "Correção / total a conciliar", simulation: "Exemplo / simulação" };
export const INTENT_EXPLANATIONS: Record<ClinicalEventIntent, string> = {
  administration: "",
  proposal: "Proposta ou esquema não confirma uma administração. Registre a discussão na mesa clínica; uma tomada real precisa de relato próprio.",
  correction: "Este trecho pode corrigir uma dose ou descrever um total. Confira o evento existente; ele não será somado como nova administração.",
  simulation: "Exemplo ou simulação: estes dados não serão salvos como eventos clínicos reais.",
};
export function documentEventIntent(text: string): ClinicalEventIntent {
  const first = text.trim().split(/\n/)[0];
  return /^(?:exemplo|simula[cç][aã]o|cen[aá]rio hipot[eé]tico)\b/i.test(first) ? "simulation" : "administration";
}
/** A review cue, never an automatic merge or deletion of two administrations. */
type DoseCandidate = { substanceId: string | null; substanceName: string; amount: string; unit: string; route: string; at: string | null };
type ExistingDose = Pick<DoseRow, "id" | "substance_id" | "substance_name" | "amount" | "unit" | "route" | "at" | "archived" | "demo" | "is_unknown_dose">;
export function potentialDoseDuplicates<T extends ExistingDose>(item: DoseCandidate, doses: readonly T[]): T[] {
  const at = Date.parse(item.at ?? ""), amount = Number(item.amount.replace(",", "."));
  if (!Number.isFinite(at) || !item.amount.trim() || !Number.isFinite(amount)) return [];
  const mass: Record<string, number> = { mg: 1, g: 1000, mcg: 0.001, ug: 0.001, "µg": 0.001, "μg": 0.001 };
  const factor = mass[item.unit.trim().toLowerCase()];
  return doses.filter(d => {
    if (d.archived || d.demo || d.is_unknown_dose || !d.amount.trim()) return false;
    const same = item.substanceId ? d.substance_id === item.substanceId : normalize(d.substance_name) === normalize(item.substanceName);
    if (!same || Math.abs(Date.parse(d.at) - at) > 60_000 || !Number.isFinite(Date.parse(d.at))) return false;
    const other = Number(d.amount.replace(",", ".")), otherFactor = mass[d.unit.trim().toLowerCase()];
    const comparable = normalize(d.unit) === normalize(item.unit) || factor !== undefined && otherFactor !== undefined;
    const a = factor !== undefined && otherFactor !== undefined ? amount * factor : amount;
    const b = factor !== undefined && otherFactor !== undefined ? other * otherFactor : other;
    return comparable && Number.isFinite(b) && Math.abs(a - b) < 1e-8 && (!item.route || !d.route || normalize(item.route) === normalize(d.route));
  });
}

/** Repeated mentions inside one preview also need reconciliation before the first write. */
export function potentialBatchDuplicates(item: DoseCandidate & { id: string }, items: readonly (DoseCandidate & { id: string; kind: string; include: boolean; negated: boolean })[]): string[] {
  const candidates = items.filter(other => other.id !== item.id && other.kind === "dose" && other.include && !other.negated && other.at).map(other => ({
    id: other.id, substance_id: other.substanceId, substance_name: other.substanceName, amount: other.amount, unit: other.unit, route: other.route,
    at: other.at!, archived: false, demo: false, is_unknown_dose: !other.amount.trim(),
  }));
  return potentialDoseDuplicates(item, candidates).map(other => other.id);
}
