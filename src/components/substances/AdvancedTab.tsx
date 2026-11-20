import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Section } from "@/components/kit";
import { updateRow, useMutate, type SubstanceRow } from "@/lib/db/workspace";

const ARRAYS: Array<{ key: string; label: string; fields: string[] }> = [
  {key:"molecularProperties",label:"Propriedades moleculares e físico-químicas",fields:["propriedade","espécie","valor","mínimo","máximo","unidade","condições","população","variabilidade","status","fonte","revisão"]},
  { key: "metabolicFactors", label: "Enzimas e transportadores", fields: ["kind", "name", "role", "effect", "contribution", "clinicalRelevance", "source"] },
  { key: "metabolites", label: "Metabólitos", fields: ["name", "active", "formationPathway", "pharmacologicalActivity", "elimination", "relevance", "halfLifeMin", "halfLifeMax", "source"] },
  { key: "pharmacogenomics", label: "Farmacogenômica", fields: ["gene", "variant", "phenotype", "functionalEffect", "evidence", "clinicalContext", "source"] },
  { key: "neuropsychopharm", label: "Neuropsicofarmacologia", fields: ["system", "targetOrCircuit", "acuteEffects", "chronicAdaptation", "discontinuation", "clinicalTranslation", "limitations", "source"] },
  { key: "clinicalUses", label: "Usos clínicos", fields: ["indication", "regulatoryStatus", "population", "evidenceLevel", "responseLatency", "outcomeMeasures", "limitations", "source"] },
  { key: "monitoring", label: "Monitoramento", fields: ["parameter", "rationale", "baseline", "followup", "frequency", "interpretationLimits", "source"] },
  { key: "exposureResponse", label: "Exposição–resposta", fields: ["exposureMetric", "concentrationWindow", "responseMeasure", "relationship", "timeCourse", "population", "confounders", "limitations", "source"] },
  { key: "populationNotes", label: "Populações especiais", fields: ["population", "pharmacokinetics", "pharmacodynamics", "risks", "evidenceLimitations", "source"] },
];
type Item = Record<string, unknown>;

/** Edita os arrays avançados preservando chaves desconhecidas vindas da origem. */
export function AdvancedTab({ s }: { s: SubstanceRow }) {
  const mutate = useMutate();
  const initial = useMemo(() => (s.advanced ?? {}) as Record<string, Item[]>, [s.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const [adv, setAdv] = useState(initial);
  useEffect(() => setAdv(initial), [initial]);
  const dirty = JSON.stringify(adv) !== JSON.stringify(initial);
  const setItem = (k: string, i: number, f: string, v: string) => setAdv({ ...adv, [k]: (adv[k] ?? []).map((it, j) => (j === i ? { ...it, [f]: v } : it)) });
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button size="sm" disabled={!dirty} onClick={async () => {
        try { await mutate(() => updateRow("substances", s.id, { advanced: adv as never, change_reason: "Edição de dados avançados" },s.updated_at)); toast.success("Salvo."); } catch (e) { toast.error((e as Error).message); }
      }}><Save />Salvar dados avançados</Button></div>
      {ARRAYS.map(({ key, label, fields }) => {
        const items = adv[key] ?? [];
        const cols = [...new Set([...fields, ...items.flatMap((it) => Object.keys(it).filter((x) => x !== "id"))])];
        return (
          <Section key={key} title={label} actions={<Button size="sm" variant="outline" onClick={() => setAdv({ ...adv, [key]: [...items, { id: crypto.randomUUID() }] })}><Plus />Linha</Button>}>
            {items.length === 0 ? <p className="text-sm text-muted-foreground">Sem registros.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-xs">
                  <thead><tr>{cols.map((c) => <th key={c} className="eyebrow px-1 py-1 text-left font-normal">{c}</th>)}<th /></tr></thead>
                  <tbody>{items.map((it, i) => (
                    <tr key={String(it["id"] ?? i)} className="border-t border-border">
                      {cols.map((c) => <td key={c} className="p-1"><Input className="h-7 text-xs" value={it[c] === undefined || it[c] === null ? "" : String(it[c])} onChange={(e) => setItem(key, i, c, e.target.value)} /></td>)}
                      <td><Button size="icon" variant="ghost" onClick={() => setAdv({ ...adv, [key]: items.filter((_, j) => j !== i) })}><Trash2 /></Button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </Section>
        );
      })}
    </div>
  );
}
