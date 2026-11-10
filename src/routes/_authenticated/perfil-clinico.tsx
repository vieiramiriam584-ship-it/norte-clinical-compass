import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Disclaimer, LoadingBlock, PageHeader, Section } from "@/components/kit";
import { ChildTable, FormGrid, type FieldSpec } from "@/components/forms";
import { useApp } from "@/lib/db/use-app";
import { insertRow, updateRow, useMutate } from "@/lib/db/workspace";

export const Route = createFileRoute("/_authenticated/perfil-clinico")({
  head: () => ({ meta: [{ title: "Perfil clínico — Norte Clinical Sync" }, { name: "description", content: "Contexto clínico individual usado pelas análises." }] }),
  component: ProfilePage,
});

const SPECS: FieldSpec[] = [
  { key: "display_name", label: "Nome de exibição" }, { key: "age", label: "Idade (anos)", type: "number" },
  { key: "weight_kg", label: "Peso (kg)", type: "number" }, { key: "height_cm", label: "Altura (cm)", type: "number" },
  { key: "cardiovascular", label: "Condições cardiovasculares", type: "textarea" }, { key: "qt", label: "QT / arritmias conhecidas", type: "textarea" },
  { key: "respiratory", label: "Condições respiratórias", type: "textarea" }, { key: "renal", label: "Função renal", type: "textarea" },
  { key: "hepatic", label: "Função hepática", type: "textarea" }, { key: "neurological", label: "Histórico neurológico", type: "textarea" },
  { key: "seizures", label: "Convulsões", type: "textarea" }, { key: "psychiatric", label: "Histórico psiquiátrico", type: "textarea" },
  { key: "allergies", label: "Alergias", type: "textarea" }, { key: "metabolic", label: "Condições metabólicas", type: "textarea" },
  { key: "pregnancy_lactation", label: "Gestação / lactação (quando relevante)", type: "textarea" }, { key: "concomitant_meds", label: "Medicamentos concomitantes", type: "textarea" },
  { key: "genotype", label: "Farmacogenética conhecida", type: "textarea" }, { key: "sensitivity", label: "Sensibilidade individual", type: "textarea" },
  { key: "documented_tolerance", label: "Tolerância documentada", type: "textarea" }, { key: "notes", label: "Outras observações", type: "textarea" },
];

const TOL_SPECS: FieldSpec[] = [
  { key: "participant_value", label: "Substância ou classe" }, { key: "participant_kind", label: "Tipo", type: "select", options: [{ value: "substance", label: "Substância" }, { value: "class", label: "Classe" }] },
  { key: "type", label: "Fenômeno", type: "select", options: ["tolerancia", "sensibilizacao", "taquifilaxia", "dependencia", "abstinencia", "reacao_paradoxal"], allowCustom: true },
  { key: "effect", label: "Efeito envolvido" }, { key: "status", label: "Status", type: "select", options: ["relatado", "observado", "suspeito", "resolvido"] },
  { key: "exposure_duration", label: "Duração da exposição" }, { key: "recorded_at", label: "Registrado em", type: "datetime" }, { key: "notes", label: "Notas", type: "textarea", wide: true },
];

function ProfilePage() {
  const { ws, isLoading } = useApp();
  const mutate = useMutate();
  const p = ws.profile;
  const initial = useMemo(() => Object.fromEntries(SPECS.map((s) => [s.key, p ? (p as unknown as Record<string, unknown>)[s.key] : s.type === "number" ? null : ""])), [p?.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const [v, setV] = useState<Record<string, unknown>>(initial);
  const [reason, setReason] = useState("");
  useEffect(() => setV(initial), [initial]);
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);
  if (isLoading) return <LoadingBlock />;
  const save = async () => {
    try {
      await mutate(() => (p ? updateRow("clinical_profiles", p.id, { ...v, change_reason: reason || null } as never) : insertRow("clinical_profiles", v as never)));
      setReason(""); toast.success("Perfil salvo.");
    } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <div>
      <PageHeader eyebrow="Contexto individual" title="Perfil clínico" description="Todos os campos são opcionais. As análises consideram apenas o que foi informado aqui — nada é inferido." />
      <Disclaimer>Esses dados são privados da sua conta e são usados apenas como contexto informativo nas avaliações de interação.</Disclaimer>
      <Section className="mt-4" title="Dados clínicos">
        <FormGrid specs={SPECS} value={v} onChange={setV} />
        <div className="sticky bottom-2 mt-4 flex flex-wrap items-center gap-2 rounded-md border border-border bg-card/95 p-2">
          <span className={`text-xs ${dirty ? "text-sev-moderate" : "text-muted-foreground"}`}>{dirty ? "Alterações não salvas" : "Salvo"}</span>
          <Input className="h-8 max-w-xs flex-1" placeholder="Motivo da alteração (opcional)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button size="sm" disabled={!dirty} onClick={save}><Save />Salvar</Button>
        </div>
      </Section>
      <Section className="mt-4" title="Tolerância, sensibilização e dependência" description="Registros individuais usados pelo motor de interações como contexto.">
        <ChildTable table="tolerance_records" title="Registros" rows={ws.tolerance as never} specs={TOL_SPECS}
          defaults={{ participant_kind: "substance", type: "tolerancia", status: "relatado", recorded_at: new Date().toISOString() }}
          validate={(r) => { const s = ws.substances.find((x) => x.name.toLowerCase() === String(r["participant_value"] ?? "").toLowerCase()); r["substance_id"] = s?.id ?? null; return r["participant_value"] ? [] : ["Informe a substância ou classe."]; }}
          columns={[{ key: "participant_value", label: "Substância/classe" }, { key: "type", label: "Fenômeno" }, { key: "effect", label: "Efeito" }, { key: "status", label: "Status" }, { key: "exposure_duration", label: "Duração" }]} />
      </Section>
    </div>
  );
}
