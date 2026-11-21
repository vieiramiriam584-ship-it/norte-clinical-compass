import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChildTable, type FieldSpec } from "@/components/forms";
import { Section } from "@/components/kit";
import { curveRowToProfile } from "@/lib/db/adapter";

import { validateTemporalRanges } from "@/lib/pharma/temporal-ranges";
import { validateCurveProfile } from "@/lib/pharma/pharmacology-validation";
import { relativeCurveAt } from "@/lib/pharma/curve-engine";
import type { CurveRow, FormulationRow, PdProfileRow, SourceRow } from "@/lib/db/workspace";
import { CONFIDENCE, RELEASE_TYPES, ROUTES } from "@/lib/domain";

const conf = [{ value: "verificado", label: "Verificado" }, { value: "parcial", label: "Parcial" }, { value: "nao_verificado", label: "Não verificado" }];
export function CurvesTab({ substanceId, curves, pdProfiles, formulations }: { substanceId: string; curves: CurveRow[]; pdProfiles: PdProfileRow[]; formulations: FormulationRow[]; sources: SourceRow[] }) {
  const curveSpecs: FieldSpec[] = [
    { key: "label", label: "Rótulo" }, { key: "route", label: "Via", type: "select", options: ROUTES, allowCustom: true },
    { key: "formulation", label: "Formulação (ex.: Comprimido)", hint: "O registro de dose precisa ser compatível em via + formulação + liberação." },
    { key: "release", label: "Liberação", type: "select", options: RELEASE_TYPES, allowCustom: true },
    { key: "formulation_id", label: "Formulação cadastrada", type: "select", options: formulations.map((f) => ({ value: f.id, label: f.label || f.presentation })) },
    { key: "model", label: "Modelo", type: "select", options: [{ value: "temporal_proxy", label: "Proxy temporal" }, { value: "first_order", label: "Primeira ordem (Bateman)" }] },
    { key: "ka_per_min", label: "Ka (min⁻¹) — só primeira ordem", type: "number" },
    { key: "model_source", label: "Fonte do modelo" },
    { key: "dose_scaling", label: "Escala de dose", type: "select", options: [{ value: "shape_only", label: "Apenas forma temporal" }, { value: "proportional_in_range", label: "Proporcional na faixa publicada" }, { value: "not_estimable", label: "Não estimável" }] },
    { key: "dose_range_min", label: "Faixa de dose — mín.", type: "number" }, { key: "dose_range_max", label: "Faixa de dose — máx.", type: "number" },
    { key: "dose_range_unit", label: "Unidade da faixa" }, { key: "reference_dose", label: "Dose de referência", type: "number" },
    { key: "superposition_validated", label: "Superposição validada (permite somar administrações repetidas)", type: "bool" },
    { key: "confidence", label: "Confiança", type: "select", options: conf }, { key: "population", label: "População" },
    { key: "source", label: "Fonte", wide: true }, { key: "limitations", label: "Limitações", type: "textarea" },
    { key: "effect_timeline_source", label: "Fonte da cronologia subjetiva" }, { key: "effect_timeline_confidence", label: "Confiança da cronologia", type: "select", options: conf },
    { key: "effect_timeline_limitations", label: "Limitações da cronologia", type: "textarea" }, { key: "notes", label: "Notas", type: "textarea" },
  ];
  const pdSpecs: FieldSpec[] = [
    { key: "effect_name", label: "Efeito" }, { key: "category", label: "Categoria" },
    { key: "curve_profile_id", label: "Perfil PK associado", type: "select", options: curves.map((c) => ({ value: c.id, label: c.label || `${c.route} ${c.formulation}` })) },
    { key: "peak_intensity", label: "Intensidade no pico (0–100)", type: "slider" },
    { key: "onset_min", label: "Início (min após adm.)", type: "number" }, { key: "peak_start_min", label: "Início do pico subjetivo (min)", type: "number" },
    { key: "peak_end_min", label: "Fim do pico/platô (min)", type: "number" }, { key: "offset_end_min", label: "Fim do declínio (min)", type: "number" },
    { key: "residual_end_min", label: "Fim da cauda residual (min)", type: "number" },
    { key: "hysteresis_note", label: "Atraso farmacodinâmico / histerese", type: "textarea" }, { key: "tolerance_note", label: "Tolerância", type: "textarea" },
    { key: "confidence", label: "Confiança", type: "select", options: [...CONFIDENCE] }, { key: "source_text", label: "Fonte" }, { key: "limitations", label: "Limitações", type: "textarea" },
  ];
  const [previewId, setPreviewId] = useState(curves[0]?.id ?? "");
  const preview = curves.find((c) => c.id === previewId) ?? curves[0];
  const points = useMemo(() => {
    if (!preview) return [];
    const original=curveRowToProfile(preview);
    // A missing advanced Ka is not a reason to hide an exploratory Tmax/t½ plot.
    // This copy is for preview only; the selected quantitative model stays saved.
    const p={...original,model:"temporal_proxy" as const,superpositionValidated:false};
    if (validateCurveProfile(p).length || p.tmaxMin == null || p.tmaxMax == null || p.halfLifeMin == null || p.halfLifeMax == null) return [];
    const end = p.tmaxMax + 4 * p.halfLifeMax;
    return Array.from({ length: 121 }, (_, i) => { const t = (end * i) / 120; return { h: +(t / 60).toFixed(2), central: relativeCurveAt(p, t, 1, "central"), low: relativeCurveAt(p, t, 1, "low"), high: relativeCurveAt(p, t, 1, "high") }; });
  }, [preview]);
  const validate = (v: Record<string, unknown>) => [
    ...(!String(v["label"] ?? "").trim() ? ["Informe o nome do perfil."] : []),
    ...(!String(v["route"] ?? "").trim() ? ["Selecione a via de administração."] : []),
    ...validateTemporalRanges(v as unknown as Partial<CurveRow>),
  ]; // Incomplete science is a SAVEABLE DRAFT, never a fictional curve.


  return (
    <div className="space-y-4">
      <Section title="Perfis PK e cronologia PD" description="Configure o modelo quantitativo e vincule uma formulação cadastrada. Registre os intervalos de tempo uma única vez na guia Farmacocinética. Dados incompletos continuam como rascunho.">
        <ChildTable table="pk_curve_profiles" title="Perfis" rows={curves as never} specs={curveSpecs} defaults={{ substance_id: substanceId, model: "temporal_proxy", dose_scaling: "shape_only", confidence: "nao_verificado", effect_timeline_confidence: "nao_verificado" }}
          validate={validate}
          columns={[{ key: "label", label: "Perfil" }, { key: "route", label: "Via" }, { key: "formulation", label: "Formulação" },
            { key: "tmax", label: "Tmax (min)", render: (r) => <span className="font-data">{String(r["tmax_min"] ?? "—")}–{String(r["tmax_max"] ?? "—")}</span> },
            { key: "hl", label: "t½ (min)", render: (r) => <span className="font-data">{String(r["half_life_min"] ?? "—")}–{String(r["half_life_max"] ?? "—")}</span> },
            { key: "confidence", label: "Confiança" }, { key: "src", label: "Fonte", render: (r) => (r["source"] ? "✓" : <span className="text-sev-moderate">ausente</span>) }]} />
        {curves.length>0 && <p className="mt-3 text-xs text-muted-foreground">Os intervalos temporais de cada perfil são editados exclusivamente na guia Farmacocinética. Aqui permanecem a seleção da formulação, o modelo de curva e sua pré-visualização; os dados temporais são compartilhados e não precisam ser digitados novamente.</p>}
        {curves.length > 0 && (
          <div className="mt-4">
            <div className="mb-2 flex flex-wrap items-center gap-2"><p className="eyebrow">Pré-visualização</p>
              <select className="h-8 rounded border border-input bg-card px-2 text-xs" value={preview?.id} onChange={(e) => setPreviewId(e.target.value)}>{curves.map((c) => <option key={c.id} value={c.id}>{c.label || c.route}</option>)}</select></div>
            {points.length ? (
              <div className="h-56"><ResponsiveContainer>
                <LineChart data={points} margin={{ left: 0, right: 12, top: 8, bottom: 8 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis dataKey="h" unit=" h" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 1.05]} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v: number) => v.toFixed(2)} labelFormatter={(l) => `${l} h após administração`} />
                  <Line dataKey="high" stroke="var(--pk)" strokeOpacity={0.35} dot={false} strokeDasharray="4 3" name="limite superior" />
                  <Line dataKey="central" stroke="var(--pk)" strokeWidth={2} dot={false} name="central" />
                  <Line dataKey="low" stroke="var(--pk)" strokeOpacity={0.35} dot={false} strokeDasharray="4 3" name="limite inferior" />
                </LineChart>
              </ResponsiveContainer></div>
            ) : <p className="text-sm text-muted-foreground">Prévia indisponível: confira Tmax/t½ completos, via, formulação e validade do modelo. Para um proxy temporal basta selecionar “Proxy temporal”; para PK quantitativa são necessários Ka, modelo e fonte. Dados parciais permanecem salvos.</p>}
            <p className="mt-1 text-xs text-muted-foreground">Prévia com Tmax e meia-vida registrados. É apenas um proxy de forma temporal quando o modelo escolhido não é quantitativamente validado; não é concentração plasmática individual nem curva de efeitos subjetivos.</p>
          </div>
        )}
      </Section>
      <Section title="Perfis de efeito (PD)" description="Cronologia específica por efeito; o efeito não precisa acompanhar a concentração.">
        <ChildTable table="pd_effect_profiles" title="Perfis PD" rows={pdProfiles as never} specs={pdSpecs} defaults={{ substance_id: substanceId }}
          validate={(v) => (!String(v["effect_name"] ?? "").trim() ? ["Informe o efeito."] : [])}
          columns={[{ key: "effect_name", label: "Efeito" }, { key: "peak_intensity", label: "Pico 0–100" }, { key: "onset_min", label: "Início" }, { key: "peak_start_min", label: "Pico de" }, { key: "peak_end_min", label: "até" }, { key: "offset_end_min", label: "Fim" }, { key: "source_text", label: "Fonte" }]} />
      </Section>
    </div>
  );
}
