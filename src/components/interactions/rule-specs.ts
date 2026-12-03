import type { FieldSpec } from "@/components/forms";
import { EVIDENCE_QUALITY, INTERACTION_TYPES, REVIEW_STATUS, SEVERITIES } from "@/lib/domain";

export const RULE_SPECS: FieldSpec[] = [
  { key: "title", label: "Título", wide: true }, { key: "with_label", label: "Com (rótulo livre / classe)" },
  { key: "type", label: "Tipo principal", type: "select", options: INTERACTION_TYPES, allowCustom: true },
  { key: "interaction_types", label: "Tipos adicionais", type: "multi", options: INTERACTION_TYPES },
  { key: "domain", label: "Domínio" }, { key: "severity", label: "Gravidade", type: "select", options: SEVERITIES.map((s) => ({ value: s.value, label: s.label })) },
  { key: "evidence", label: "Evidência" }, { key: "evidence_quality", label: "Qualidade da evidência", type: "select", options: EVIDENCE_QUALITY },
  { key: "review_status", label: "Status de revisão", type: "select", options: REVIEW_STATUS.map((r) => ({ value: r.value, label: r.label })) },
  { key: "reviewed_at", label: "Revisado em", type: "date" },
  { key: "mechanism", label: "Mecanismo", type: "textarea", wide: true },
  { key: "dose_relation", label: "Relação com dose", type: "textarea" }, { key: "time_relation", label: "Relação com tempo", type: "textarea" },
  { key: "route_formulation_relation", label: "Relação com via/formulação", type: "textarea" }, { key: "possible_benefits", label: "Possíveis efeitos/benefícios", type: "textarea" },
  { key: "possible_harms", label: "Possíveis danos", type: "textarea" }, { key: "cardiovascular_effects", label: "Efeitos cardiovasculares", type: "textarea" },
  { key: "respiratory_effects", label: "Efeitos respiratórios", type: "textarea" }, { key: "neurological_effects", label: "Efeitos neurológicos", type: "textarea" },
  { key: "other_effects", label: "Outros efeitos", type: "textarea" }, { key: "clinical_relevance", label: "Relevância clínica", type: "textarea" },
  { key: "modifying_factors", label: "Fatores modificadores", type: "textarea" }, { key: "assessment_conduct", label: "Conduta de avaliação", type: "textarea" },
  { key: "non_neutralization_note", label: "Nota de não neutralização", type: "textarea", hint: "Ex.: redução de FC não exclui vasoconstrição/isquemia." },
  { key: "caution", label: "Cautela", type: "textarea" }, { key: "evidence_summary", label: "Resumo da evidência", type: "textarea" },
  { key: "source", label: "Fonte", wide: true }, { key: "limitations", label: "Limitações", type: "textarea", wide: true },
];
