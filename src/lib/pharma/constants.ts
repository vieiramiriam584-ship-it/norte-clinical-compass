import type { RiskLevel, SourceStatus } from "./types";

export const RELEASE_TYPES = [
  "Imediata (IR)",
  "Prolongada/estendida (ER/XR)",
  "Retardada (DR)",
  "Controlada",
  "Osmótica/OROS",
  "Depot/longa ação",
  "Transdérmica",
  "Sublingual",
  "Entérica",
  "Sedativa prolongada",
  "Outro",
];

export const EFFECT_CATEGORIES = [
  "Alerta/vigília", "Sono", "Sedação", "Ansiedade", "Humor", "Efeito antidepressivo",
  "Ruminação", "Obsessões/compulsões", "Atenção", "Impulsividade", "Analgesia", "Apetite",
  "Libido", "Dissociação", "Estimulação", "Efeitos autonômicos", "Embotamento emocional",
  "Lentificação/travamento cognitivo", "Náusea", "Efeitos motores",
];

export const DEFAULT_UNITS = ["mg", "mcg", "g", "mL", "gotas", "comprimido(s)", "cápsula(s)", "UI", "adesivo(s)", "outro"];

export const PK_DEFAULT_EVENTS: { label: string; optional: boolean }[] = [
  { label: "Início (onset)", optional: false },
  { label: "Subida (come-up)", optional: false },
  { label: "Pico", optional: false },
  { label: "Platô", optional: true },
  { label: "Declínio (offset)", optional: false },
  { label: "Duração total", optional: false },
  { label: "Meia-vida", optional: false },
  { label: "Estado estacionário", optional: true },
  { label: "Cauda residual", optional: true },
];

export const PK_PROPS = [
  "Biodisponibilidade por via", "Absorção", "Distribuição", "Ligação a proteínas", "Volume de distribuição", "Metabolismo", "Enzimas de fase I", "Conjugação / fase II", "Metabólitos ativos", "Clearance total", "Clearance renal", "Eliminação", "Efeito de alimentos", "Variabilidade interindividual",
];

export const SAFETY_KEYS = [
  "Prolongamento QT/QTc", "Arritmia", "Pressão arterial", "Frequência cardíaca", "Depressão respiratória",
  "Sedação", "Convulsões", "Síndrome serotoninérgica", "Síndrome neuroléptica maligna", "Hepatotoxicidade",
  "Nefrotoxicidade", "Sangramento", "Discrasias hematológicas", "Hiponatremia/SIADH", "Efeitos metabólicos", "Alterações endócrinas/prolactina", "Efeitos extrapiramidais/discinesia", "Carga anticolinérgica", "Risco de quedas/confusão", "Glaucoma/efeitos oculares", "Dependência/tolerância", "Abstinência", "Risco na gestação",
];

export const RISK_LABEL: Record<RiskLevel, string> = {
  desconhecido: "Desconhecido",
  baixo: "Baixo",
  moderado: "Moderado",
  alto: "Alto",
  nao_aplicavel: "Não aplicável",
};

export const STATUS_LABEL: Record<SourceStatus, string> = {
  verificado: "Verificado",
  parcial: "Parcialmente verificado",
  nao_verificado: "Não verificado",
};

export const TIME_UNITS = ["minutos", "horas", "dias", "semanas"] as const;
