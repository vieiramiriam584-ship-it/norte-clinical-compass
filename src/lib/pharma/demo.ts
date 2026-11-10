import type { AppData, Substance } from "./types";
import { buildReferenceSubstances } from "./catalog-seeds";
import { DEFAULT_UNITS, EFFECT_CATEGORIES, PK_DEFAULT_EVENTS, PK_PROPS, RELEASE_TYPES, SAFETY_KEYS } from "./constants";

const rid = () => Math.random().toString(36).slice(2, 10);

export function emptySubstance(): Substance {
  const now = new Date().toISOString();
  return {
    id: rid(),
    demo: false,
    archived: false,
    sourceStatus: "nao_verificado",
    name: "Nova substância",
    generic: "",
    synonyms: [],
    brands: [],
    drugClass: "",
    subclasses: [],
    mechanism: "",
    targets: [],
    indications: "",
    forms: [],
    routes: [],
    presentation: "",
    release: [],
    profileNotes: "",
    sourceLinks: [],
    targetActions: [],
    metabolicFactors: [],
    metabolites: [],
    pharmacogenomics: [],
    neuropsychopharm: [],
    formulations: [],
    clinicalUses: [],
    monitoring: [],
    exposureResponse: [],
    curveProfiles: [],
    populationNotes: [],
    pk: PK_DEFAULT_EVENTS.map((e) => ({ id: rid(), label: e.label, optional: e.optional, min: null, max: null, unit: "horas", notes: "", ref: "" })),
    pkProps: Object.fromEntries(PK_PROPS.map((k) => [k, { text: "", ref: "" }])),
    benefits: [],
    adverse: [],
    safety: Object.fromEntries(SAFETY_KEYS.map((k) => [k, { level: "desconhecido" as const, note: "", source: "" }])),
    contraindications: "",
    warnings: "",
    emergencySigns: "",
    allergies: "",
    interactions: [],
    evidence: [],
    tags: [],
    notes: "",
    custom: [],
    history: [],
    createdAt: now,
    updatedAt: now,
  };
}

function demoSub(name: string, cls: string, extra: Partial<Substance> = {}): Substance {
  return {
    ...emptySubstance(),
    demo: true,
    name,
    generic: `${name.toLowerCase()} (fictício)`,
    drugClass: cls,
    tags: ["DEMONSTRAÇÃO"],
    profileNotes: "Registro fictício de DEMONSTRAÇÃO. Nenhum dado farmacológico real; campos permanecem \"não informado\".",
    ...extra,
  };
}

export function buildDemoData(): AppData {
  const alfa = demoSub("Demo Alfa", "Classe fictícia A", {
    synonyms: ["Exemplo-A"],
    forms: ["Comprimido"],
    routes: ["Oral"],
    release: ["Imediata (IR)"],
    benefits: [{ id: rid(), name: "Efeito desejado de exemplo", category: "Sono", score: 40, context: "Exemplo fictício", onset: "", duration: "", confidence: "desconhecida", source: "" }],
    adverse: [{ id: rid(), name: "Efeito indesejado de exemplo", category: "Sedação", score: 30, context: "Exemplo fictício", onset: "", duration: "", confidence: "desconhecida", source: "" }],
  });
  const beta = demoSub("Demo Beta", "Classe fictícia B", { forms: ["Cápsula"], routes: ["Oral"], release: ["Prolongada/estendida (ER/XR)"] });
  const gama = demoSub("Demo Gama", "Classe fictícia A", { forms: ["Solução"], routes: ["Sublingual"] });
  beta.safety["Pressão arterial"] = { level: "moderado", note: "Valor ilustrativo de DEMONSTRAÇÃO — não é dado real.", source: "" };
  alfa.interactions = [{ id: rid(), with: "Demo Beta", type: "Exemplo", mechanism: "Fictício (DEMONSTRAÇÃO)", severity: "moderada", evidence: "nao_verificado", caution: "Exemplo de como uma interação seria registrada.", source: "", reviewedAt: "" }];

  const now = Date.now();
  const h = 3600_000;
  return {
    version: 1,
    sessions: [],
    substances: [...buildReferenceSubstances(), alfa, beta, gama],
    logs: [
      { id: rid(), demo: true, substanceId: alfa.id, substanceName: alfa.name, amount: "", unit: "", formulation: "Comprimido", route: "Oral", at: new Date(now - 2 * h).toISOString(), context: "Registro de DEMONSTRAÇÃO", notes: "Quantidade deixada em branco de propósito.", effects: "" },
      { id: rid(), demo: true, substanceId: beta.id, substanceName: beta.name, amount: "", unit: "", formulation: "Cápsula", route: "Oral", at: new Date(now - 20 * h).toISOString(), context: "Registro de DEMONSTRAÇÃO", notes: "", effects: "Exemplo de sintoma anotado" },
    ],
    vitals: [
      { id: rid(), demo: true, sys: 118, dia: 76, hr: 72, at: new Date(now - 50 * h).toISOString(), position: "Sentado", notes: "DEMONSTRAÇÃO" },
      { id: rid(), demo: true, sys: 124, dia: 80, hr: 78, at: new Date(now - 26 * h).toISOString(), position: "Sentado", notes: "DEMONSTRAÇÃO" },
      { id: rid(), demo: true, sys: 131, dia: 84, hr: 88, at: new Date(now - 3 * h).toISOString(), position: "Em pé", notes: "DEMONSTRAÇÃO" },
    ],
    settings: {
      displayName: "",
      units: DEFAULT_UNITS,
      effectCategories: EFFECT_CATEGORIES,
      tags: ["DEMONSTRAÇÃO"],
      releaseTypes: RELEASE_TYPES,
    },
  };
}
