// Vocabulário controlado compartilhado por banco, formulários e motores.

export const EFFECT_TAXONOMY: Record<string, string[]> = {
  Neurológicos: [
    "Sedação", "Sonolência", "Alerta", "Estimulação", "Relaxamento", "Ansiólise", "Euforia", "Disforia",
    "Dissociação", "Confusão", "Amnésia", "Analgesia", "Alteração perceptiva", "Alteração cognitiva",
    "Lentificação psicomotora",
  ],
  Sono: ["Início do sono", "Manutenção do sono", "Latência do sono", "Sonolência diurna", "Qualidade subjetiva do sono", "Alteração circadiana"],
  Emocionais: ["Ansiedade", "Irritabilidade", "Humor", "Motivação", "Anedonia", "Estabilidade emocional", "Impulsividade", "Desinibição", "Interesse", "Ruminação"],
  "Autonômicos e cardiovasculares": [
    "Tendência à bradicardia", "Tendência à taquicardia", "Hipotensão", "Hipertensão", "Vasoconstrição",
    "Vasodilatação", "Sudorese", "Tremor", "Alteração térmica",
  ],
  Sexuais: ["Libido", "Excitação", "Orgasmo", "Função erétil", "Sensibilidade"],
  Gastrointestinais: ["Apetite", "Náusea", "Vômito", "Boca seca", "Constipação", "Diarreia"],
};

export const ADVERSE_DEFAULTS = [
  "Náusea", "Ansiedade", "Hipotensão", "Bradicardia", "Taquicardia", "Sedação excessiva",
  "Comprometimento cognitivo", "Tremor", "Insônia",
];

export const EFFECT_CATEGORIES = [...Object.keys(EFFECT_TAXONOMY), "Adversos", "Outros"];

export const INFORMATION_TYPES = [
  { value: "referencia", label: "Perfil farmacológico de referência" },
  { value: "resposta_individual", label: "Resposta individual observada" },
  { value: "relato_usuario", label: "Efeito relatado pelo usuário" },
  { value: "estimativa_modelo", label: "Intensidade estimada pelo modelo" },
] as const;

export const EFFECT_PANELS = [
  { value: "terapeutico", label: "Terapêutico neste contexto" },
  { value: "adverso", label: "Adverso neste contexto" },
  { value: "contextual", label: "Depende do contexto" },
] as const;

export const EFFECT_DIRECTIONS = [
  { value: "aumento", label: "Aumenta" },
  { value: "reducao", label: "Reduz" },
  { value: "variavel", label: "Variável" },
  { value: "neutro", label: "Sem efeito documentado" },
] as const;

export const CONFIDENCE = ["desconhecida", "baixa", "moderada", "alta"] as const;

export function intensityLabel(v: number): string {
  if (v <= 0) return "Ausente/não documentado";
  if (v < 20) return "Mínimo";
  if (v < 40) return "Leve";
  if (v < 60) return "Moderado";
  if (v < 80) return "Acentuado";
  return "Muito acentuado";
}

export const SEVERITIES = [
  { value: "informativa", label: "Informativa", rank: 1 },
  { value: "atencao", label: "Atenção", rank: 2 },
  { value: "moderada", label: "Moderada", rank: 3 },
  { value: "grave", label: "Grave", rank: 4 },
  { value: "potencialmente_critica", label: "Potencialmente crítica", rank: 5 },
  { value: "evidencia_insuficiente", label: "Evidência insuficiente", rank: 0 },
] as const;
export type Severity = (typeof SEVERITIES)[number]["value"];
export const severityLabel = (s: string) => SEVERITIES.find((x) => x.value === s)?.label ?? s;
export const severityRank = (s: string) => SEVERITIES.find((x) => x.value === s)?.rank ?? 0;

/** Converte a escala legada (desconhecida/leve/moderada/grave/contraindicada). */
export function severityFromLegacy(s: string | undefined | null): Severity {
  switch ((s ?? "").toLowerCase()) {
    case "leve": return "atencao";
    case "moderada": return "moderada";
    case "grave": return "grave";
    case "contraindicada": return "potencialmente_critica";
    case "informativa": case "atencao": case "potencialmente_critica": case "evidencia_insuficiente": return s as Severity;
    default: return "evidencia_insuficiente";
  }
}
/** Escala usada pelos motores herdados. */
export function severityToLegacy(s: string): "desconhecida" | "leve" | "moderada" | "grave" | "contraindicada" {
  switch (s) {
    case "informativa": case "atencao": return "leve";
    case "moderada": return "moderada";
    case "grave": return "grave";
    case "potencialmente_critica": return "contraindicada";
    default: return "desconhecida";
  }
}

export const INTERACTION_TYPES = [
  "Farmacocinética", "Farmacodinâmica", "Mista", "Metabólica", "Receptorial", "Transportadores",
  "Cardiovascular", "Hemodinâmica", "Respiratória", "Neurológica", "Serotoninérgica", "Dopaminérgica",
  "Noradrenérgica", "Sedativa", "Autonômica",
];

export const REVIEW_STATUS = [
  { value: "rascunho", label: "Rascunho" },
  { value: "em_revisao", label: "Em revisão" },
  { value: "revisado", label: "Revisado" },
  { value: "desatualizado", label: "Desatualizado" },
] as const;

export const EVIDENCE_QUALITY = ["alta", "moderada", "baixa", "muito limitada", "teórica ou mecanística", "não identificada"];

export const RELEASE_TYPES = ["IR", "XR", "ER", "SR", "CR", "DR", "OROS", "Depot", "Transdérmica", "Sublingual", "Entérica", "Prolongada", "Controlada"];

export const ROUTES = ["Oral", "Sublingual", "Bucal", "Intranasal", "Inalatória", "Intravenosa", "Intramuscular", "Subcutânea", "Transdérmica", "Retal", "Tópica", "Outra"];

export const UNITS = ["mg", "µg", "ug", "mcg", "g", "mL", "gotas", "comprimido(s)", "cápsula(s)", "UI", "adesivo(s)", "dose(s)", "outro"];

export const POSITIONS = [
  { value: "deitado", label: "Deitado" },
  { value: "sentado", label: "Sentado" },
  { value: "em_pe", label: "Em pé" },
  { value: "nao_informado", label: "Não informado" },
] as const;
export const positionLabel = (p: string) => POSITIONS.find((x) => x.value === p)?.label ?? (p || "Não informado");

export const DATA_NATURES = [
  { value: "relatado", label: "Relatado" },
  { value: "observado", label: "Observado" },
  { value: "medido", label: "Medido" },
  { value: "calculado", label: "Calculado" },
  { value: "estimado", label: "Estimado" },
  { value: "inferido", label: "Inferido" },
  { value: "nao_confirmado", label: "Não confirmado" },
] as const;
export type DataNature = (typeof DATA_NATURES)[number]["value"];

export const SOURCE_NATURES = [
  { value: "bula", label: "Bula / rotulagem regulatória" },
  { value: "diretriz", label: "Diretriz clínica" },
  { value: "revisao_sistematica", label: "Revisão sistemática" },
  { value: "estudo_controlado", label: "Estudo controlado" },
  { value: "estudo_pkpd", label: "Estudo PK/PD" },
  { value: "revisao_narrativa", label: "Revisão narrativa" },
  { value: "observacao_clinica", label: "Observação clínica" },
  { value: "relato_comunitario", label: "Relato comunitário (secundário)" },
  { value: "estimativa", label: "Estimativa" },
  { value: "nao_classificado", label: "Não classificado" },
] as const;
export const sourceNatureLabel = (v: string) => SOURCE_NATURES.find((x) => x.value === v)?.label ?? v;

export const QUALITY_STATUS = [
  { value: "completa", label: "Completa" },
  { value: "parcial", label: "Parcial" },
  { value: "nao_verificada", label: "Não verificada" },
  { value: "precisa_revisao", label: "Precisa revisão" },
  { value: "atualizada", label: "Atualizada" },
] as const;
export const qualityLabel = (v: string) => QUALITY_STATUS.find((x) => x.value === v)?.label ?? v;

export const SUBSTANCE_CATEGORIES = [
  "Antidepressivos", "Ansiolíticos", "Benzodiazepínicos", "Antipsicóticos", "Estabilizadores de humor", "Estimulantes",
  "Agonistas alfa-2", "Betabloqueadores", "Anti-hipertensivos", "Hipnóticos", "Analgésicos", "Opioides",
  "Anticonvulsivantes", "Anti-histamínicos", "Anticolinérgicos", "Substâncias serotoninérgicas", "Dopaminérgicas",
  "Noradrenérgicas", "Psicodélicos", "Dissociativos", "Canabinoides", "Álcool", "Outras substâncias",
];

export const PK_PARAMETERS: Array<{ key: string; label: string; category: string; unit: string }> = [
  { key: "absorption", label: "Absorção", category: "absorção", unit: "" },
  { key: "bioavailability", label: "Biodisponibilidade", category: "absorção", unit: "%" },
  { key: "tmax", label: "Tmax", category: "absorção", unit: "h" },
  { key: "cmax", label: "Cmax", category: "absorção", unit: "ng/mL" },
  { key: "absorption_half_life", label: "Meia-vida de absorção", category: "absorção", unit: "h" },
  { key: "elimination_half_life", label: "Meia-vida de eliminação", category: "eliminação", unit: "h" },
  { key: "vd", label: "Volume de distribuição", category: "distribuição", unit: "L/kg" },
  { key: "protein_binding", label: "Ligação proteica", category: "distribuição", unit: "%" },
  { key: "distribution", label: "Distribuição", category: "distribuição", unit: "" },
  { key: "metabolism", label: "Metabolismo", category: "metabolismo", unit: "" },
  { key: "enzymes", label: "Enzimas", category: "metabolismo", unit: "" },
  { key: "active_metabolites", label: "Metabólitos ativos", category: "metabolismo", unit: "" },
  { key: "inactive_metabolites", label: "Metabólitos inativos", category: "metabolismo", unit: "" },
  { key: "clearance", label: "Clearance", category: "eliminação", unit: "L/h" },
  { key: "elimination", label: "Eliminação", category: "eliminação", unit: "" },
  { key: "excretion", label: "Excreção", category: "eliminação", unit: "" },
  { key: "food_effect", label: "Influência alimentar", category: "absorção", unit: "" },
  { key: "hepatic_influence", label: "Influência hepática", category: "populações", unit: "" },
  { key: "renal_influence", label: "Influência renal", category: "populações", unit: "" },
  { key: "variability", label: "Variabilidade individual", category: "populações", unit: "" },
  { key: "accumulation", label: "Acúmulo", category: "acúmulo", unit: "" },
  { key: "steady_state", label: "Estado de equilíbrio", category: "acúmulo", unit: "dias" },
  { key: "pk_interferences", label: "Interferências farmacocinéticas", category: "interações", unit: "" },
];
export const pkParamLabel = (k: string) => PK_PARAMETERS.find((p) => p.key === k)?.label ?? k;

export const TARGET_TYPES = ["receptor", "transportador", "enzima", "canal iônico", "outro"];
export const PD_ACTIONS = [
  "agonista", "antagonista", "agonista parcial", "agonista inverso", "modulador alostérico positivo",
  "modulador alostérico negativo", "inibidor", "bloqueador", "liberador", "outro",
];
export const AFFINITY_METRICS = ["Ki", "Kd", "IC50", "EC50", "pKi", "pIC50", "outro"];

export const PD_PROFILE_FIELDS: Array<{ key: string; label: string }> = [
  { key: "molecular_mechanism", label: "Mecanismo molecular" },
  { key: "potency", label: "Potência (contexto experimental)" },
  { key: "efficacy", label: "Eficácia (intrínseca/clínica, separadas)" },
  { key: "selectivity", label: "Seletividade" },
  { key: "neuroadaptation", label: "Neuroadaptação" },
  { key: "tolerance", label: "Tolerância" },
  { key: "sensitization", label: "Sensibilização" },
  { key: "tachyphylaxis", label: "Taquifilaxia" },
  { key: "dependence", label: "Dependência" },
  { key: "withdrawal", label: "Abstinência" },
  { key: "paradoxical", label: "Reações paradoxais" },
];

export const SAFETY_FIELDS: Array<{ key: string; label: string }> = [
  { key: "precautions", label: "Precauções" },
  { key: "adverse_common", label: "Reações adversas comuns" },
  { key: "adverse_serious", label: "Reações adversas graves" },
  { key: "toxicity", label: "Toxicidade" },
  { key: "discontinuation", label: "Síndrome de descontinuação" },
  { key: "special_populations", label: "Populações especiais" },
  { key: "pregnancy", label: "Gestação" },
  { key: "lactation", label: "Lactação" },
  { key: "renal", label: "Insuficiência renal" },
  { key: "hepatic", label: "Insuficiência hepática" },
  { key: "monitoring", label: "Monitoramento" },
  { key: "cardiovascular_risk", label: "Risco cardiovascular" },
  { key: "respiratory_risk", label: "Risco respiratório" },
  { key: "neurological_risk", label: "Risco neurológico" },
  { key: "dependence_tolerance", label: "Dependência e tolerância" },
];

export const SYMPTOM_LEXICON = [
  "sonolência", "sedação", "tontura", "vertigem", "náusea", "enjoo", "vômito", "cefaleia", "dor de cabeça", "palpitação",
  "taquicardia", "dor torácica", "dor no peito", "falta de ar", "dispneia", "ansiedade", "agitação", "tremor", "sudorese",
  "confusão", "fraqueza", "desmaio", "síncope", "visão turva", "boca seca", "insônia", "euforia", "irritabilidade",
  "formigamento", "calafrio", "febre", "pré-síncope", "fadiga", "cansaço", "lentidão", "dificuldade de concentração",
];

/** Sinais que exigem destaque de emergência (não substituem avaliação clínica). */
export const EMERGENCY_SYMPTOMS = ["dor torácica", "dor no peito", "falta de ar", "dispneia", "desmaio", "síncope", "confusão", "convulsão"];

export const normalize = (value: string | null | undefined) =>
  (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR").replace(/\s+/g, " ");
