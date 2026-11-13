import type { Effect, Evidence, Interaction, PKEvent, RiskLevel, SafetyItem, Substance } from "./types";
import { PK_DEFAULT_EVENTS, PK_PROPS, SAFETY_KEYS } from "./constants";

const REVIEWED_AT = "2026-11-07";
const createdAt = "2026-11-07T14:00:00.000Z";
const ref = {
  cocaineReview: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9032145/",
  cocaineClinical: "https://www.ncbi.nlm.nih.gov/books/NBK576550/",
  cocaineToxicity: "https://www.ncbi.nlm.nih.gov/books/NBK430976/",
  cocaineLabel: "https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid=0fb0298f-9756-26e8-e063-6294a90ae8f2",
  cocainePK: "https://pubmed.ncbi.nlm.nih.gov/2688863/",
  asamStimulantGuideline: "https://downloads.asam.org/sitefinity-production-blobs/docs/default-source/guidelines/stimulant-gudie/stud_guideline_document_final.pdf",
  clonazepamLabel: "https://dailymed.nlm.nih.gov/dailymed/fda/fdaDrugXsl.cfm?setid=cfa0d79a-843c-4b88-95a1-e9511d649ca1&type=display",
  clonazepamStatPearls: "https://www.ncbi.nlm.nih.gov/books/NBK556010/",
  clonazepamIUPHAR: "https://www.guidetopharmacology.org/GRAC/LigandDisplayForward?ligandId=6963&tab=biology",
  clonidineLabel: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=0bde4636-7f34-467e-b9b9-8d281145177d",
  clonidineStatPearls: "https://www.ncbi.nlm.nih.gov/books/NBK459124/",
  niaaaAlcoholMeds: "https://www.niaaa.nih.gov/publications/brochures-and-fact-sheets/harmful-interactions-mixing-alcohol-with-medicines",
  niaaaAlcoholBody: "https://www.niaaa.nih.gov/alcohols-effects-health/alcohols-effects-body",
};

function evidenceItem(
  id: string,
  title: string,
  url: string,
  author: string,
  type: string,
  strength: Evidence["strength"],
  notes: string,
  status: Evidence["status"] = "parcial",
  extra: Partial<Evidence> = {},
): Evidence {
  return {
    id, title, url, author, accessedAt: REVIEWED_AT, type, strength, notes, status,
    ...extra,
  };
}

function effect(id: string, name: string, category: string, context: string, source: string, confidence: Effect["confidence"] = "moderada"): Effect {
  return {
    id, name, category, score: 0, context, onset: "", duration: "",
    confidence, source,
  };
}

function safetyMap(entries: Record<string, { level: RiskLevel; note: string; source: string }>): Record<string, SafetyItem> {
  const keys = [...SAFETY_KEYS, ...Object.keys(entries).filter((key) => !SAFETY_KEYS.includes(key))];
  return Object.fromEntries(keys.map((key) => [
    key,
    entries[key] ?? { level: "desconhecido", note: "Não cadastrado ou não aplicável; requer revisão específica.", source: "" },
  ]));
}

function makePK(id: string, values: Record<string, Partial<PKEvent>>): PKEvent[] {
  return PK_DEFAULT_EVENTS.map((item, index) => {
    const override = values[item.label] ?? {};
    return {
      id: `${id}-pk-${index + 1}`,
      label: item.label,
      min: null,
      max: null,
      unit: "horas",
      notes: "",
      ref: "",
      optional: item.optional,
      ...override,
    };
  });
}

function baseSubstance(
  id: string,
  name: string,
  generic: string,
  drugClass: string,
  extra: Partial<Substance>,
): Substance {
  return {
    id,
    demo: false,
    archived: false,
    sourceStatus: "parcial",
    name,
    generic,
    synonyms: [],
    brands: [],
    drugClass,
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
    pk: makePK(id, {}),
    pkProps: Object.fromEntries(PK_PROPS.map((key) => [key, { text: "", ref: "" }])),
    benefits: [],
    adverse: [],
    safety: safetyMap({}),
    contraindications: "",
    warnings: "",
    emergencySigns: "",
    allergies: "",
    interactions: [],
    evidence: [],
    tags: ["REFERÊNCIA INICIAL", "REVISÃO NECESSÁRIA"],
    notes: "",
    custom: [],
    history: [],
    createdAt,
    updatedAt: createdAt,
    ...extra,
  };
}

const cocaineEvidence = [
  evidenceItem("coc-ev-1", "Cocaine: An Updated Overview on Chemistry, Detection, Biokinetics, and Pharmacotoxicological Aspects including Abuse Pattern", ref.cocaineReview, "Revisão de literatura; PMID 35448887", "Revisão", "moderada", "Revisão ampla de química, transportadores monoaminérgicos, canais de sódio, metabolismo, toxicidade e vias. Os parâmetros PK por via variam entre estudos.", "parcial", { pmid: "35448887", population: "Literatura humana e experimental", limitations: "Revisão narrativa; heterogeneidade de via, formulação, pureza e desenho dos estudos." }),
  evidenceItem("coc-ev-2", "Treatment for Stimulant Use Disorders — Chapter 3: Medical Aspects of Stimulant Use Disorders", ref.cocaineClinical, "SAMHSA / NCBI Bookshelf", "Guia clínico", "moderada", "Fonte para manifestações clínicas, complicações cardiovasculares, neurológicas e curso de abstinência; tabela de via e duração deve ser interpretada como estimativa populacional.", "verificado", { population: "Contexto clínico de transtornos por uso de estimulantes", limitations: "Não fornece cronômetro individual nem limiar seguro." }),
  evidenceItem("coc-ev-3", "Cocaine Toxicity", ref.cocaineToxicity, "StatPearls / NCBI Bookshelf", "Revisão clínica", "moderada", "Mecanismos de toxicidade cardiovascular, vasoconstrição, trombose, canais de sódio e arritmias.", "parcial", { population: "Toxicologia clínica", limitations: "Revisão clínica secundária." }),
  evidenceItem("coc-ev-4", "COCAINE HYDROCHLORIDE nasal solution — Full Prescribing Information", ref.cocaineLabel, "DailyMed / rotulagem FDA; revisão indicada na bula: 2024-01", "Bula regulatória", "alta", "A bula descreve solução nasal farmacêutica usada como anestésico local em procedimentos nasais em adultos; não representa pó ilícito nem valida exposição recreativa.", "verificado", { population: "Adultos submetidos a procedimentos nasais com solução padronizada", publishedAt: "2024-01-25", limitations: "Formulação tópica padronizada e contexto cirúrgico; não extrapolar para pó, composição desconhecida ou outra exposição." }),
  evidenceItem("coc-ev-5", "Cocaine: pharmacokinetics and biotransformation in man", ref.cocainePK, "Inaba T. PMID 2688863", "Revisão PK", "baixa", "Revisão de parâmetros históricos, incluindo meia-vida dependente da via e metabólitos. Estimativas intranasais antigas não devem ser tratadas como universais.", "parcial", { pmid: "2688863", publishedAt: "1989-09-01", limitations: "Publicação antiga; métodos e formulações diferem dos atuais." }),
];

const cocaine = baseSubstance(
  "seed-cocaine-intranasal",
  "Cocaína (cloridrato; intranasal)",
  "Cloridrato de cocaína",
  "Alcaloide tropânico; psicoestimulante simpaticomimético indireto; anestésico local do tipo éster",
  {
    synonyms: ["Cocaína", "Cocaine", "Cocaine hydrochloride", "Cocaine HCl", "Cocaína intranasal"],
    brands: ["GOPRELTO (solução nasal tópica padronizada; uso médico procedimental nos EUA)"],
    subclasses: ["Inibidor de recaptação de monoaminas", "Bloqueador de canais de sódio", "Vasoconstritor simpaticomimético indireto"],
    mechanism: "Inibe os transportadores pré-sinápticos DAT/SLC6A3, NET/SLC6A2 e SERT/SLC6A4, reduzindo a recaptação de dopamina, noradrenalina e serotonina. O aumento de monoaminas eleva a sinalização pós-sináptica e a atividade simpática. Também bloqueia canais de sódio voltagem-dependentes (NaV), reduzindo a propagação do potencial de ação e produzindo anestesia local. A vasoconstrição decorre sobretudo do aumento da sinalização noradrenérgica; a cardiotoxicidade envolve aumento de demanda miocárdica, redução de oferta coronariana, vasoespasmo, pró-trombose e distúrbios de condução.",
    targets: ["DAT / SLC6A3", "NET / SLC6A2", "SERT / SLC6A4", "Canais de sódio voltagem-dependentes (NaV)", "Receptores adrenérgicos α e β (ativação indireta por noradrenalina aumentada)"],
    indications: "A solução farmacêutica padronizada de cloridrato de cocaína tem indicação regulatória nos EUA como anestésico local de mucosas para procedimentos diagnósticos/cirúrgicos nasais em adultos. Essa indicação não se aplica ao pó de composição/pureza desconhecidas nem constitui orientação para uso não médico.",
    forms: ["Pó/sal de cloridrato — composição e pureza não garantidas fora de produto farmacêutico", "Solução nasal tópica padronizada — formulação médica procedimental distinta"],
    routes: ["Intranasal (exposição ao pó; documentação farmacológica/toxicológica)", "Tópica intranasal em solução padronizada (uso anestésico procedimental)"],
    presentation: "Distinguir cloridrato de cocaína (sal hidrossolúvel) de cocaína base livre. A formulação medicinal nasal é uma solução tópica padronizada, de uso profissional em procedimento; não é intercambiável com pó. A composição de amostras não farmacêuticas pode variar e não deve ser inferida pelo nome da substância.",
    release: ["Não se aplica: substância de liberação imediata; absorção intranasal variável"],
    profileNotes: "Ficha restrita à farmacologia, toxicologia, riscos, evidência e documentação. Não contém dose, técnica, sequência de uso ou orientação de consumo. Os dados de absorção da via intranasal apresentam heterogeneidade entre estudos e não predizem segurança individual. A bula da solução nasal tópica se refere apenas ao produto farmacêutico usado em procedimentos.",
    sourceLinks: [ref.cocaineReview, ref.cocaineClinical, ref.cocaineToxicity, ref.cocaineLabel, ref.cocainePK],
    pk: makePK("seed-cocaine-intranasal", {
      "Início (onset)": { min: 3, max: 15, unit: "minutos", notes: "Estimativas de início subjetivo/efeito intranasal são heterogêneas; relatórios clínicos e estudos usam desfechos diferentes. Não usar como previsão individual.", ref: ref.cocaineClinical },
      "Pico": { label: "Pico plasmático / Tmax", min: 20, max: 60, unit: "minutos", notes: "Intervalo aproximado reportado em estudos de via nasal; vasoconstrição local pode retardar absorção. Há estudos com outros tempos. Não equivale necessariamente ao pico subjetivo.", ref: ref.cocaineReview },
      "Declínio (offset)": { min: 15, max: 30, unit: "minutos", notes: "Estimativa de duração dos efeitos percebidos para via intranasal em tabelas clínicas; efeitos cardiovasculares, cognitivos e complicações podem persistir além da sensação subjetiva.", ref: ref.cocaineClinical },
      "Duração total": { min: 15, max: 30, unit: "minutos", notes: "Duração média/estimada dos efeitos subjetivos referida em material clínico; não define janela sem risco nem duração da toxicidade.", ref: ref.cocaineClinical },
      "Meia-vida": { min: 0.9, max: 1.5, unit: "horas", notes: "Faixa histórica reportada para administração nasal/oral em humanos. Valores variam por estudo, método, padrão de exposição e condição fisiológica.", ref: ref.cocainePK },
    }),
    curveProfiles: [{
      id: "coc-curve-intranasal-powder",
      label: "Pó intranasal não padronizado",
      route: "Intranasal",
      formulation: "Pó",
      release: "Imediata; composição não padronizada",
      absorptionLagMin: null,
      absorptionLagMax: null,
      effectOnsetMin: 3,
      effectOnsetMax: 15,
      tmaxMin: 20,
      tmaxMax: 60,
      halfLifeMin: 54,
      halfLifeMax: 90,
      effectDurationMin: 15,
      effectDurationMax: 30,
      doseScaling: "shape_only",
      doseRangeMin: null,
      doseRangeMax: null,
      doseRangeUnit: "",
      referenceDose: null,
      confidence: "parcial",
      population: "Estimativas de literatura humana com heterogeneidade de via, formulação e amostras; não permitem predizer a exposição individual ao pó.",
      source: ref.cocaineReview + " | " + ref.cocainePK + " | " + ref.cocaineClinical,
      limitations: "A massa declarada não informa pureza, adulterantes ou dose ativa. Não aplicar Tmax da solução nasal médica padronizada ao pó. Os intervalos são apenas contexto populacional e não determinam janela segura.",
      notes: "Exibição retrospectiva qualitativa. A quantidade informada é apenas descritiva; não escala a curva nem estima concentração plasmática.",
    }],
    pkProps: {
      "Biodisponibilidade por via": { text: "Estimativas publicadas para via intranasal variam aproximadamente de 57% a 80% conforme estudo e método. Não é valor individual previsível; vasoconstrição, mucosa, formulação e composição alteram a absorção.", ref: ref.cocaineReview },
      "Absorção": { text: "Absorção através da mucosa nasal. A vasoconstrição causada pela própria cocaína pode retardar a absorção e deslocar o Tmax. Inflamação/lesão de mucosa e composição podem alterar a exposição.", ref: ref.cocaineReview },
      "Distribuição": { text: "Distribuição sistêmica rápida após absorção; atravessa barreira hematoencefálica. A concentração cerebral e efeitos não podem ser inferidos apenas da quantidade registrada.", ref: ref.cocaineToxicity },
      "Ligação a proteínas": { text: "Dados variam com matriz e método; registrar valor quantitativo apenas após revisão de fonte PK primária. Não informado nesta ficha.", ref: "" },
      "Volume de distribuição": { text: "Não informado nesta ficha; depende de modelo/estudo.", ref: "" },
      "Metabolismo": { text: "Hidrólise por esterases plasmáticas/hepáticas para metabólitos como benzoilecgonina e éster metílico de ecgonina; N-desmetilação oxidativa por CYP3A4 forma norcocaína (metabólito ativo/minoritário). Etanol pode formar cocaetileno por transesterificação.", ref: ref.cocaineReview },
      "Enzimas de fase I": { text: "CYP3A4 participa da N-desmetilação para norcocaína; esterases também contribuem para a biotransformação.", ref: ref.cocaineReview },
      "Eliminação": { text: "Predominantemente após metabolismo; metabólitos são eliminados por via renal. A concentração do composto original cai rapidamente, mas metabólitos podem persistir por mais tempo.", ref: ref.cocainePK },
      "Variabilidade interindividual": { text: "Pureza/composição, pH e condição da mucosa, vasoconstrição local, padrão de exposição, função hepática, atividade de esterases, interações e comorbidades podem alterar exposição e toxicidade.", ref: ref.cocaineReview },
    },
    targetActions: [
      { id: "coc-ta-1", target: "DAT / SLC6A3", system: "Dopaminérgico", action: "Inibidor de recaptação", affinityValue: "", affinityMetric: "", potencyValue: "", efficacy: "Bloqueio funcional do transportador; aumento de dopamina extracelular", selectivity: "Não seletiva para DAT; também atua em NET e SERT", functionalNotes: "Participa do reforço, saliência motivacional e potencial de dependência. Não inserir Ki/IC50 sem especificar ensaio e fonte primária.", experimentalContext: "Neurofarmacologia humana e experimental; os resultados variam por sistema de ensaio.", evidence: "Mecanismo bem estabelecido; parâmetros quantitativos específicos não cadastrados.", source: ref.cocaineReview },
      { id: "coc-ta-2", target: "NET / SLC6A2", system: "Noradrenérgico", action: "Inibidor de recaptação", affinityValue: "", affinityMetric: "", potencyValue: "", efficacy: "Aumento de noradrenalina extracelular e ativação simpática indireta", selectivity: "Não seletiva", functionalNotes: "Contribui para taquicardia, hipertensão, vasoconstrição e aumento de demanda miocárdica.", experimentalContext: "Neurofarmacologia e toxicologia cardiovascular.", evidence: "Mecanismo bem estabelecido.", source: ref.cocaineReview },
      { id: "coc-ta-3", target: "SERT / SLC6A4", system: "Serotonérgico", action: "Inibidor de recaptação", affinityValue: "", affinityMetric: "", potencyValue: "", efficacy: "Aumento de serotonina extracelular", selectivity: "Não seletiva", functionalNotes: "Contribui para efeitos centrais e perfil de interação serotoninérgica; magnitude clínica é dependente do contexto.", experimentalContext: "Neurofarmacologia experimental e humana.", evidence: "Mecanismo reconhecido; não implica síndrome serotoninérgica em toda coexposição.", source: ref.cocaineReview },
      { id: "coc-ta-4", target: "Canais de sódio voltagem-dependentes (NaV)", system: "Excitabilidade neuronal e cardíaca", action: "Bloqueador de canal", affinityValue: "", affinityMetric: "", potencyValue: "", efficacy: "Bloqueio reversível da condução de potenciais de ação", selectivity: "Ação em nervos periféricos e tecido cardíaco; não seletiva para o coração", functionalNotes: "Explica anestesia local e parte da lentificação de condução/QRS alargado e arritmogenicidade em toxicidade.", experimentalContext: "Farmacologia de anestésicos locais e toxicologia cardíaca.", evidence: "Mecanismo estabelecido.", source: ref.cocaineToxicity },
    ],
    metabolicFactors: [
      { id: "coc-mf-1", kind: "enzyme", name: "Butirilcolinesterase plasmática (BChE / pseudo-colinesterase)", role: "Hidrólise de éster", effect: "Contribui para formação de éster metílico de ecgonina", contribution: "Via importante de hidrólise plasmática; magnitude individual depende da atividade enzimática.", clinicalRelevance: "Atividade reduzida de colinesterase pode alterar a biotransformação; não extrapolar de forma quantitativa sem avaliação e fonte específica.", source: ref.cocainePK },
      { id: "coc-mf-2", kind: "enzyme", name: "Carboxilesterases hepáticas (incluindo CES1/CES2)", role: "Hidrólise de éster", effect: "Formação de benzoilecgonina e outros metabólitos hidrolíticos", contribution: "Contribui substancialmente para o metabolismo.", clinicalRelevance: "A contribuição relativa varia com matriz, tecido e desenho experimental.", source: ref.cocaineReview },
      { id: "coc-mf-3", kind: "enzyme", name: "CYP3A4", role: "N-desmetilação oxidativa", effect: "Formação de norcocaína", contribution: "Via minoritária em comparação à hidrólise; norcocaína apresenta atividade farmacológica.", clinicalRelevance: "Possível participação de metabolismo oxidativo; a relevância clínica quantitativa é incerta.", source: ref.cocaineReview },
    ],
    metabolites: [
      { id: "coc-met-1", name: "Benzoilecgonina (BE)", active: false, formationPathway: "Hidrólise de éster por esterases", pharmacologicalActivity: "Metabólito principal de detecção; geralmente considerado farmacologicamente inativo em relação aos efeitos estimulantes agudos do composto original.", elimination: "Predominantemente renal", relevance: "Marcador de exposição; janela de detecção depende de padrão, matriz e método.", source: ref.cocainePK },
      { id: "coc-met-2", name: "Éster metílico de ecgonina (EME)", active: false, formationPathway: "Hidrólise mediada por esterases plasmáticas", pharmacologicalActivity: "Metabólito hidrolítico sem contribuição estimulante central relevante conhecida.", elimination: "Renal", relevance: "Contribui para perfil metabólico e detecção.", source: ref.cocaineReview },
      { id: "coc-met-3", name: "Norcocaína", active: true, formationPathway: "N-desmetilação oxidativa mediada por CYP3A4", pharmacologicalActivity: "Metabólito minoritário com atividade farmacológica; há preocupação toxicológica em modelos experimentais.", elimination: "Metabolismo adicional e eliminação renal dos metabólitos", relevance: "Importante distinguir atividade experimental de magnitude clínica humana.", source: ref.cocaineReview },
      { id: "coc-met-4", name: "Cocaetileno", active: true, formationPathway: "Transesterificação na presença de etanol", pharmacologicalActivity: "Metabólito ativo com efeitos estimulantes e toxicidade cardiovascular; a coexposição com álcool aumenta complexidade e risco.", elimination: "Metabolismo e excreção renal", relevance: "Não interpretar a coexposição como segura; a presença de cocaetileno pode prolongar exposição tóxica.", source: ref.cocaineToxicity },
    ],
    neuropsychopharm: [
      { id: "coc-neuro-1", system: "Circuitos dopaminérgicos mesolímbicos", targetOrCircuit: "VTA–núcleo accumbens–córtex pré-frontal; DAT", acuteEffects: "Aumento de dopamina extracelular, saliência/recompensa, alerta e alterações de motivação; efeitos subjetivos variam e não medem toxicidade sistêmica.", chronicAdaptation: "Neuroadaptações em sinalização dopaminérgica, aprendizagem por pistas, saliência de estímulos associados e controle inibitório; magnitude depende de exposição e vulnerabilidade.", discontinuation: "Fadiga, disforia, anedonia, hipersonia ou insônia, irritabilidade, dificuldade de concentração e craving podem ocorrer após cessação de uso repetido.", clinicalTranslation: "Modelo explicativo de reforço e transtorno por uso; não é biomarcador individual nem diagnóstico.", limitations: "Grande heterogeneidade humana; associação não demonstra mecanismo único ou prognóstico individual.", source: ref.cocaineReview },
      { id: "coc-neuro-2", system: "Sistemas noradrenérgico e autonômico", targetOrCircuit: "NET e circuitos simpáticos centrais/periféricos", acuteEffects: "Aumento de sinalização noradrenérgica, vasoconstrição e ativação cardiovascular.", chronicAdaptation: "Tolerância subjetiva pode coexistir com risco cardiovascular persistente; não pressupor tolerância protetora.", discontinuation: "Astenia e redução de ativação podem ocorrer na abstinência.", clinicalTranslation: "Sintomas autonômicos podem coexistir com complicações graves; percepção subjetiva não substitui avaliação objetiva.", limitations: "Resposta depende de dose desconhecida, adulterantes, comorbidades e padrão de exposição.", source: ref.cocaineToxicity },
    ],
    formulations: [
      { id: "coc-form-1", presentation: "Cloridrato de cocaína — sal", releaseMechanism: "Não é formulação de liberação modificada; a absorção intranasal é variável.", absorptionNotes: "A mucosa nasal absorve o sal; vasoconstrição local pode retardar a absorção. A composição do pó não farmacêutico pode ser desconhecida.", foodEffect: "Não há parâmetro alimentar padronizado para esta via.", manipulationCautions: "Não há orientação de manipulação ou preparação. Não inferir equivalência entre produto farmacêutico e amostra não regulada.", source: ref.cocaineReview },
      { id: "coc-form-2", presentation: "Solução nasal tópica farmacêutica", releaseMechanism: "Solução de concentração padronizada usada como anestésico local em procedimento nasal adulto.", absorptionNotes: "Absorção por mucosa e exposição sistêmica são descritas em bula; contexto de procedimento e monitorização profissional.", foodEffect: "Não especificado como efeito relevante na bula consultada.", manipulationCautions: "Produto restrito a contexto profissional/procedimental; não extrapolar dose ou forma para pó ou outra situação.", source: ref.cocaineLabel },
    ],
    clinicalUses: [
      { id: "coc-use-1", indication: "Anestesia local de mucosas nasais durante procedimentos diagnósticos/cirúrgicos", regulatoryStatus: "Aprovado na jurisdição indicada", population: "Adultos; solução farmacêutica nasal padronizada nos EUA", evidenceLevel: "Bula regulatória", responseLatency: "Anestesia local descrita na bula; não extrapolar para outras formas", outcomeMeasures: "Anestesia local e condições do procedimento", limitations: "Não é indicação para uso recreativo nem valida segurança do pó não farmacêutico.", source: ref.cocaineLabel },
      { id: "coc-use-2", indication: "Uso não médico / exposição recreativa", regulatoryStatus: "Não aprovado; alto potencial de abuso e dependência", population: "Não é indicação clínica", evidenceLevel: "Evidência de dano e toxicologia clínica", responseLatency: "", outcomeMeasures: "Não aplicável", limitations: "Registro desta categoria serve apenas para diferenciar contexto e risco, não para sugerir utilização.", source: ref.cocaineClinical },
    ],
    monitoring: [
      { id: "coc-mon-1", parameter: "Pressão arterial, frequência cardíaca e temperatura", rationale: "Simpaticomimese, vasoconstrição e risco de hipertermia.", baseline: "Avaliação clínica no contexto assistencial", followup: "Conforme gravidade e evolução clínica", frequency: "Definida por avaliação clínica aguda; não é protocolo autoguiado", referenceContext: "Sinais vitais e exame clínico", interpretationLimits: "Sinais aparentemente normalizados não excluem isquemia, arritmia ou complicação tardia.", source: ref.cocaineClinical },
      { id: "coc-mon-2", parameter: "ECG e avaliação de isquemia miocárdica quando clinicamente indicados", rationale: "Vasoespasmo, aumento de demanda, bloqueio de canais de sódio e arritmias.", baseline: "ECG e investigação conforme sintomas/contexto", followup: "Conforme suspeita clínica e evolução", frequency: "Individualizada em serviço de saúde", referenceContext: "Avaliação cardiovascular de urgência", interpretationLimits: "ECG inicial normal não exclui evolução posterior; exames devem ser interpretados no contexto.", source: ref.cocaineToxicity },
      { id: "coc-mon-3", parameter: "Estado mental, convulsões e sinais neurológicos focais", rationale: "Agitação, delirium, psicose, convulsões e eventos cerebrovasculares são complicações possíveis.", baseline: "Exame neurológico e estado mental", followup: "Conforme sintomas", frequency: "Conforme avaliação clínica", referenceContext: "Emergência/toxicologia clínica", interpretationLimits: "Não usar ausência de agitação como sinal de ausência de toxicidade.", source: ref.cocaineClinical },
      { id: "coc-mon-4", parameter: "Integridade da mucosa nasal", rationale: "Vasoconstrição local e lesão crônica podem causar ulceração, isquemia e perfuração septal.", baseline: "História e exame quando houver sintomas/lesão", followup: "Avaliação otorrinolaringológica se persistente ou grave", frequency: "Conforme queixa e achados", referenceContext: "Exame local", interpretationLimits: "A avaliação é clínica; não há escala universal de acompanhamento.", source: ref.cocaineReview },
    ],
    exposureResponse: [
      { id: "coc-er-1", exposureMetric: "Concentração plasmática de cocaína", concentrationWindow: "Tmax intranasal variável entre estudos; aproximadamente 20–60 min em algumas séries", responseMeasure: "Efeitos subjetivos e parâmetros cardiovasculares", relationship: "Dependente do tempo e da via; não linearidade/heterogeneidade entre estudos", timeCourse: "A vasoconstrição nasal pode atrasar absorção; efeitos percebidos e concentração plasmática não são necessariamente sincronizados.", population: "Estudos humanos com formulações e métodos variados", confounders: "Pureza, formulação, condição da mucosa, padrão de exposição, tolerância, comedicações e comorbidades.", limitations: "Não permite estimar dose segura nem prever risco individual; não usar como janela para repetir exposição.", source: ref.cocaineReview },
    ],
    populationNotes: [
      { id: "coc-pop-1", population: "Doença cardiovascular / hipertensão / doença coronariana", pharmacokinetics: "Comorbidades podem alterar resposta e tolerância fisiológica; parâmetros plasmáticos não predizem segurança.", pharmacodynamics: "Aumento de atividade simpática, vasoconstrição e demanda miocárdica podem precipitar isquemia e arritmia.", risks: "Risco cardiovascular potencialmente grave.", evidenceLimitations: "Risco individual não pode ser quantificado a partir de registro de quantidade isolado.", source: ref.cocaineToxicity },
      { id: "coc-pop-2", population: "Gestação", pharmacokinetics: "Pode haver exposição placentária/fetal; dados por padrão de exposição são heterogêneos.", pharmacodynamics: "Vasoconstrição e efeitos materno-fetais são preocupações relevantes.", risks: "Potencial dano fetal e complicações maternas.", evidenceLimitations: "Não inferir limiar seguro.", source: ref.cocaineLabel },
      { id: "coc-pop-3", population: "Hepatopatia / atividade reduzida de esterases", pharmacokinetics: "Metabolismo e eliminação podem ser alterados.", pharmacodynamics: "A exposição pode diferir do esperado.", risks: "Possível prolongamento/maior toxicidade.", evidenceLimitations: "Dados dependem da etiologia e gravidade; avaliação individual.", source: ref.cocaineLabel },
    ],
    benefits: [
      effect("coc-ben-1", "Aumento de alerta/ativação", "Alerta/vigília", "Efeito farmacológico agudo descrito; não representa benefício terapêutico nem segurança.", ref.cocaineReview),
      effect("coc-ben-2", "Anestesia local", "Analgesia", "Efeito periférico por bloqueio de canais de sódio; aplicação médica restrita a solução tópica padronizada.", ref.cocaineLabel),
      effect("coc-ben-3", "Vasoconstrição local", "Efeitos autonômicos", "Efeito farmacológico relevante em uso médico procedimental; pode causar isquemia e não é benefício geral.", ref.cocaineLabel),
    ],
    adverse: [
      effect("coc-adv-1", "Taquicardia, hipertensão e vasoconstrição", "Efeitos autonômicos", "Estimulação simpática indireta.", ref.cocaineToxicity, "alta"),
      effect("coc-adv-2", "Vasoespasmo coronariano, isquemia e infarto", "Cardiovascular", "Redução de oferta de oxigênio e aumento de demanda miocárdica.", ref.cocaineToxicity, "alta"),
      effect("coc-adv-3", "Arritmias e distúrbios de condução", "Cardiovascular", "Catecolaminas e bloqueio de canais de sódio podem atuar em conjunto.", ref.cocaineToxicity, "alta"),
      effect("coc-adv-4", "Ansiedade, pânico, paranoia e psicose", "Neuropsiquiátrico", "Efeitos centrais e toxicidade dependem de exposição e vulnerabilidade.", ref.cocaineClinical, "alta"),
      effect("coc-adv-5", "Convulsões, hipertermia e AVC", "Neurológico", "Complicações agudas descritas em toxicologia clínica.", ref.cocaineClinical, "alta"),
      effect("coc-adv-6", "Ulceração/isquemia nasal e perfuração do septo", "Otorrinolaringológico", "Associadas à vasoconstrição local e lesão repetida da mucosa.", ref.cocaineReview, "moderada"),
      effect("coc-adv-7", "Tolerância, craving e transtorno por uso", "Dependência", "Potencial de abuso e dependência explicitado em bula e literatura.", ref.cocaineLabel, "alta"),
      effect("coc-adv-8", "Disforia, fadiga e dificuldade de concentração após cessação", "Abstinência", "Síndrome de abstinência de estimulantes; curso varia entre pessoas.", ref.cocaineClinical, "moderada"),
    ],
    safety: safetyMap({
      "Prolongamento QT/QTc": { level: "desconhecido", note: "Não registrar como risco quantitativo universal. Distúrbios de condução, QRS e arritmias são preocupações melhor estabelecidas.", source: ref.cocaineToxicity },
      "Arritmia": { level: "alto", note: "Risco de taquiarritmias, inclusive ventriculares, associado à catecolaminas e bloqueio de canais de sódio.", source: ref.cocaineToxicity },
      "Pressão arterial": { level: "alto", note: "Aumento de pressão e vasoconstrição sistêmica podem ocorrer.", source: ref.cocaineLabel },
      "Frequência cardíaca": { level: "alto", note: "Taquicardia e aumento de demanda miocárdica.", source: ref.cocaineToxicity },
      "Convulsões": { level: "alto", note: "Convulsões são complicação reconhecida de toxicidade por cocaína.", source: ref.cocaineLabel },
      "Dependência/tolerância": { level: "alto", note: "Bula da solução farmacêutica traz advertência de alto potencial de abuso e dependência.", source: ref.cocaineLabel },
      "Risco na gestação": { level: "alto", note: "Bula alerta para potencial dano fetal; não há limiar seguro documentado para exposição não médica.", source: ref.cocaineLabel },
      "Isquemia miocárdica": { level: "alto", note: "Vasoespasmo coronariano, aumento de demanda e mecanismos pró-trombóticos.", source: ref.cocaineToxicity },
      "Condução intraventricular / QRS": { level: "alto", note: "Bloqueio de canais de sódio pode alargar QRS e favorecer arritmias.", source: ref.cocaineToxicity },
      "Hipertermia": { level: "alto", note: "Complicação de toxicidade simpaticomimética.", source: ref.cocaineClinical },
      "Lesão/isquemia nasal": { level: "moderado", note: "Vasoconstrição local e dano crônico da mucosa.", source: ref.cocaineReview },
    }),
    contraindications: "A solução nasal medicinal é contraindicada em hipersensibilidade a cocaína ou anestésicos locais do tipo éster (conforme bula). Para exposição não médica, esta ficha não substitui avaliação de risco individual.",
    warnings: "Alto potencial de abuso e dependência. A ausência de euforia ou a queda dos efeitos subjetivos não excluem toxicidade cardiovascular/neurovascular. Bula medicinal alerta para aumentos de PA/FC e convulsões. Não confundir solução farmacêutica procedimental com pó não padronizado.",
    emergencySigns: "Dor/pressão torácica, dispneia, síncope, palpitações intensas, convulsão, hipertermia, confusão/agitação extrema, déficit neurológico focal, cefaleia súbita intensa, cianose ou perda de consciência exigem avaliação emergencial.",
    allergies: "Hipersensibilidade a cocaína/cloridrato ou anestésicos locais do tipo éster (bula da solução nasal).",
    interactions: [
      { id: "coc-int-1", with: "Etanol / álcool", type: "Metabólica e farmacodinâmica", mechanism: "Formação de cocaetileno por transesterificação; cocaetileno é ativo e associa-se a maior preocupação cardiotóxica.", severity: "grave", evidence: "parcial", caution: "Coexposição não neutraliza efeitos; aumenta complexidade e risco tóxico. Não há combinação segura inferível.", source: ref.cocaineToxicity, reviewedAt: REVIEWED_AT, possibleHarms: "Exposição a metabólito ativo e potencial aumento de cardiotoxicidade.", evidenceSummary: "Literatura toxicológica descreve formação de cocaetileno.", limitations: "Magnitude de risco individual depende de padrões, dose, timing e comorbidades." },
      { id: "coc-int-2", with: "Outros simpaticomiméticos / vasoconstritores (ex.: epinefrina, fenilefrina)", type: "Farmacodinâmica aditiva", mechanism: "Aumento adicional de sinalização adrenérgica e vasoconstrição; bula da solução nasal descreve isquemia miocárdica, infarto e arritmias em coadministração perioperatória com vasoconstritores.", severity: "grave", evidence: "verificado", caution: "A bula da solução medicinal recomenda evitar vasoconstritores adicionais; isso se refere ao contexto procedural e não deve ser extrapolado como protocolo de automanejo.", source: ref.cocaineLabel, reviewedAt: REVIEWED_AT, possibleHarms: "Isquemia miocárdica e arritmias ventriculares.", evidenceSummary: "Advertência regulatória.", limitations: "Interação documentada em contexto de cirurgia nasal com produto padronizado." },
      { id: "coc-int-3", with: "Disulfiram", type: "Farmacocinética", mechanism: "A bula da solução nasal registra aumento da exposição à cocaína com disulfiram.", severity: "moderada", evidence: "verificado", caution: "Interação descrita em bula; risco de aumento de exposição.", source: ref.cocaineLabel, reviewedAt: REVIEWED_AT, evidenceSummary: "Seção de interações da bula.", limitations: "Dados relativos à formulação e contexto estudados." },
      { id: "coc-int-clonidine", with: "Clonidina", type: "Contexto de coexposição; farmacodinâmica/autonômica", mechanism: "A diretriz ASAM/AAAP descreve agonistas alfa-2, incluindo clonidina, como possíveis adjuvantes clínicos sob supervisão para sintomas hiperadrenérgicos selecionados. Isso não demonstra segurança da coexposição nem neutralização de vasoconstrição, isquemia, arritmia ou outros mecanismos tóxicos da cocaína.", severity: "desconhecida", evidence: "parcial", caution: "Não interpretar a clonidina como antídoto ou proteção. A resposta de PA/FC pode não refletir toda a toxicidade; sintomas cardiovasculares ou neurológicos exigem avaliação emergencial.", source: ref.asamStimulantGuideline, reviewedAt: REVIEWED_AT, evidenceSummary: "Diretriz de manejo clínico de intoxicação por estimulantes; não é estudo de segurança da coexposição não supervisionada.", limitations: "Evidência limitada e contexto de assistência monitorada; não há modelo quantitativo de interação para esta ficha." },
      { id: "coc-int-clonazepam", with: "Clonazepam", type: "Contexto de coexposição; farmacodinâmica", mechanism: "Benzodiazepínicos são descritos como agentes GABAérgicos usados por profissionais no manejo agudo de toxicidade por estimulantes. Esse contexto terapêutico supervisionado não comprova segurança da coexposição nem proteção contra toxicidade cardiovascular da cocaína.", severity: "desconhecida", evidence: "parcial", caution: "Não interpretar clonazepam como proteção ou antídoto, nem extrapolar protocolos de urgência para automanejo. Sedação e prejuízo psicomotor podem coexistir com riscos cardiovasculares.", source: ref.asamStimulantGuideline, reviewedAt: REVIEWED_AT, evidenceSummary: "Diretriz ASAM/AAAP para manejo clínico de intoxicação por estimulantes.", limitations: "Não é ensaio de coadministração recreativa; não há coeficiente quantitativo de interação validado." },
    ],
    evidence: cocaineEvidence,
    tags: ["cocaína", "intranasal", "DAT", "NET", "SERT", "anestésico local", "toxicologia"],
    notes: "Ficha de referência farmacológica e toxicológica. Não inclui doses para consumo, instruções de administração, nem inferência de dose a partir de registros pessoais. Os tempos são estimativas de estudos e não devem ser usados para decidir nova exposição ou concluir ausência de risco.",
    custom: [],
  },
);

const clonazepamEvidence = [
  evidenceItem("clz-ev-1", "KLONOPIN (clonazepam) — Prescribing Information", ref.clonazepamLabel, "DailyMed / H-Pharma; rotulagem oficial consultada", "Bula regulatória", "alta", "Fonte principal para absorção, biodisponibilidade, Tmax, ligação proteica, metabolismo, meia-vida, advertências e interações.", "verificado", { population: "Populações e indicações descritas em bula", limitations: "Rotulagem dos EUA; conferir bula ANVISA/produto específico no Brasil." }),
  evidenceItem("clz-ev-2", "Clonazepam", ref.clonazepamStatPearls, "StatPearls / NCBI Bookshelf", "Revisão clínica", "moderada", "Mecanismo GABA-A, farmacologia, contraindicações, dependência e interações.", "parcial", { population: "Revisão clínica", limitations: "Fonte secundária; detalhes devem ser confrontados com bula e literatura primária." }),
  evidenceItem("clz-ev-3", "Clonazepam — IUPHAR/BPS Guide to Pharmacology", ref.clonazepamIUPHAR, "IUPHAR/BPS", "Base farmacológica de receptores", "moderada", "Dados de modulação alostérica positiva do receptor GABA-A no sítio benzodiazepínico em ensaios recombinantes.", "parcial", { population: "Receptores humanos recombinantes", limitations: "Afinidade in vitro depende da composição de subunidades; não é concentração clínica ou resposta individual." }),
];

const clonazepam = baseSubstance(
  "seed-clonazepam",
  "Clonazepam",
  "Clonazepam",
  "Benzodiazepínico; modulador alostérico positivo do receptor GABA-A; anticonvulsivante e ansiolítico",
  {
    synonyms: ["Clonazepam", "Klonopin", "Rivotril"],
    brands: ["Rivotril (marca comercial; disponibilidade depende da jurisdição)"],
    drugClass: "Benzodiazepínico de ação prolongada",
    subclasses: ["Modulador alostérico positivo GABA-A", "Benzodiazepínico 1,4"],
    mechanism: "Liga-se ao sítio benzodiazepínico alostérico do receptor GABA-A, na interface de subunidades α e γ em receptores sensíveis, potencializando a ação do GABA. Aumenta a frequência de abertura do canal de cloreto na presença de GABA, favorecendo hiperpolarização e inibição neuronal. Não substitui o GABA nem abre o canal na ausência do neurotransmissor. A tradução das subunidades em efeitos clínicos é simplificada e não deve ser tratada como seletividade clínica absoluta.",
    targets: ["Receptor GABA-A; sítio benzodiazepínico", "Subunidades α1/α2/α3 em combinações receptoras sensíveis a benzodiazepínicos"],
    indications: "A bula norte-americana descreve indicação para determinados transtornos convulsivos e transtorno do pânico. Usos adicionais dependem da jurisdição, avaliação clínica e evidência específica; não presumir aprovação regulatória universal.",
    forms: ["Comprimido oral", "Comprimido de desintegração oral (ODT; conforme apresentação comercial)"],
    routes: ["Oral"],
    presentation: "Comprimidos de liberação imediata; apresentações, excipientes e disponibilidade dependem do fabricante e país. Não há formulação de liberação prolongada padrão nesta ficha.",
    release: ["Imediata (IR)"],
    profileNotes: "Benzodiazepínico de meia-vida longa. O pico plasmático (Tmax) não equivale ao pico de efeito clínico. Dependência física pode surgir com uso continuado; interrupção abrupta após uso regular pode causar abstinência grave, inclusive convulsões. Evitar interpretar sedação como melhora funcional.",
    sourceLinks: [ref.clonazepamLabel, ref.clonazepamStatPearls, ref.clonazepamIUPHAR],
    pk: makePK("seed-clonazepam", {
      "Pico": { label: "Pico plasmático (Tmax)", min: 1, max: 4, unit: "horas", notes: "Bula: concentração plasmática máxima em 1–4 horas após administração oral. Não é equivalente ao pico clínico.", ref: ref.clonazepamLabel },
      "Meia-vida": { min: 30, max: 40, unit: "horas", notes: "Meia-vida de eliminação típica relatada em bula. Pode haver variabilidade por função hepática, idade e contexto clínico.", ref: ref.clonazepamLabel },
    }),
    curveProfiles: [{
      id: "clz-curve-oral-ir",
      label: "Comprimido oral IR",
      route: "Oral",
      formulation: "Comprimido",
      release: "Imediata (IR)",
      absorptionLagMin: null,
      absorptionLagMax: null,
      effectOnsetMin: null,
      effectOnsetMax: null,
      tmaxMin: 60,
      tmaxMax: 240,
      halfLifeMin: 1800,
      halfLifeMax: 2400,
      effectDurationMin: null,
      effectDurationMax: null,
      doseScaling: "shape_only",
      doseRangeMin: null,
      doseRangeMax: null,
      doseRangeUnit: "",
      referenceDose: null,
      confidence: "verificado",
      population: "Dados de bula para administração oral; tempo de efeito clínico não equivale ao Tmax.",
      source: ref.clonazepamLabel,
      limitations: "Modelo temporal populacional simplificado; não calcula concentração individual, sedação clínica, ocupação GABA-A ou clearance específico. Não escalar amplitude pela dose sem faixa de dose–exposição documentada no perfil.",
      notes: "Tmax plasmático 1–4h; meia-vida típica 30–40h. A cauda do modelo não significa efeito clínico constante nem ausência de risco após o horizonte exibido.",
    }],
    pkProps: {
      "Biodisponibilidade por via": { text: "Biodisponibilidade absoluta oral em torno de 90%.", ref: ref.clonazepamLabel },
      "Absorção": { text: "Absorção oral rápida e praticamente completa; Tmax plasmático 1–4 horas.", ref: ref.clonazepamLabel },
      "Distribuição": { text: "Ligação às proteínas plasmáticas aproximada de 85%. Dados quantitativos de volume de distribuição não cadastrados nesta ficha.", ref: ref.clonazepamLabel },
      "Ligação a proteínas": { text: "Aproximadamente 85%.", ref: ref.clonazepamLabel },
      "Metabolismo": { text: "Metabolismo hepático extenso; redução do grupo 7-nitro para derivado 4-amino (7-amino-clonazepam), seguida por acetilação, hidroxilação e glucuronidação. CYP3A pode participar das reações de redução/oxidação.", ref: ref.clonazepamLabel },
      "Enzimas de fase I": { text: "CYP3A pode ter papel na biotransformação; magnitude de cada via depende do contexto.", ref: ref.clonazepamLabel },
      "Conjugação / fase II": { text: "Derivados podem sofrer acetilação, hidroxilação e glucuronidação.", ref: ref.clonazepamLabel },
      "Eliminação": { text: "Menos de 2% é excretado na urina como clonazepam inalterado; metabólitos são eliminados principalmente por via renal.", ref: ref.clonazepamLabel },
      "Clearance renal": { text: "A excreção renal do composto inalterado é mínima; metabólitos são renais. Cautela em insuficiência renal por possível acúmulo de metabólitos.", ref: ref.clonazepamLabel },
      "Variabilidade interindividual": { text: "Doença hepática pode prejudicar eliminação. Indutores enzimáticos podem reduzir concentrações; inibidores de CYP3A podem elevar exposição. Dados específicos em idosos e insuficiência hepática variam.", ref: ref.clonazepamLabel },
    },
    targetActions: [
      { id: "clz-ta-1", target: "Receptor GABA-A (sítio benzodiazepínico; α1β1γ2)", system: "GABAérgico", action: "Modulador alostérico positivo", affinityValue: "Ki aproximado 1,27 nM (pKi 8,9) no ensaio consultado", affinityMetric: "Ki", potencyValue: "Ensaios recombinantes; valor não traduz diretamente concentração terapêutica", efficacy: "Potencialização alostérica da ação do GABA", selectivity: "Afinidade observada em subtipos GABA-A sensíveis a benzodiazepínicos; não seletivo clinicamente para α1", functionalNotes: "Subtipo α1 está associado em modelos a sedação e amnésia; não interpretar como relação exclusiva ou previsão individual.", experimentalContext: "Receptor humano recombinante α1β1γ2; IUPHAR/BPS.", evidence: "Afinidade in vitro; dependente da composição de subunidades.", source: ref.clonazepamIUPHAR },
      { id: "clz-ta-2", target: "Receptor GABA-A (sítio benzodiazepínico; α2β1γ2)", system: "GABAérgico", action: "Modulador alostérico positivo", affinityValue: "Ki aproximado 1,7 nM (pKi 8,8) no ensaio consultado", affinityMetric: "Ki", potencyValue: "Ensaios recombinantes; não é concentração plasmática clínica", efficacy: "Potencialização alostérica da ação do GABA", selectivity: "Afinidade semelhante aos outros subtipos sensíveis pesquisados", functionalNotes: "Subtipo α2 é associado em modelos a componentes ansiolíticos; tradução clínica é complexa.", experimentalContext: "Receptor humano recombinante α2β1γ2; IUPHAR/BPS.", evidence: "Afinidade in vitro; dependente da composição de subunidades.", source: ref.clonazepamIUPHAR },
      { id: "clz-ta-3", target: "Receptor GABA-A (sítio benzodiazepínico; α3β1γ2)", system: "GABAérgico", action: "Modulador alostérico positivo", affinityValue: "Ki aproximado 2,0 nM (pKi 8,7) no ensaio consultado", affinityMetric: "Ki", potencyValue: "Ensaios recombinantes; não é concentração plasmática clínica", efficacy: "Potencialização alostérica da ação do GABA", selectivity: "Não seletivo para um subtipo único", functionalNotes: "Subtipo α3 participa de hipóteses de efeitos ansiolíticos e motores; não prediz resposta individual.", experimentalContext: "Receptor humano recombinante α3β1γ2; IUPHAR/BPS.", evidence: "Afinidade in vitro; dependente da composição de subunidades.", source: ref.clonazepamIUPHAR },
    ],
    metabolicFactors: [
      { id: "clz-mf-1", kind: "enzyme", name: "CYP3A (inclui CYP3A4)", role: "Participação no metabolismo oxidativo/redução do grupo nitro", effect: "Pode modificar exposição quando fortemente inibido/induzido", contribution: "Bula descreve possível papel importante; contribuição quantitativa exata não definida.", clinicalRelevance: "Indutores enzimáticos podem reduzir níveis plasmáticos; inibidores de CYP3A podem aumentar exposição e efeitos. Revisar fármacos concomitantes.", source: ref.clonazepamLabel },
      { id: "clz-mf-2", kind: "enzyme", name: "Enzimas de acetilação/hidroxilação e UGT", role: "Biotransformação e conjugação de metabólitos", effect: "Formação de derivados conjugados", contribution: "Bula descreve acetilação, hidroxilação e glucuronidação do derivado 4-amino.", clinicalRelevance: "A ficha não atribui polimorfismo ou magnitude clínica sem fonte específica.", source: ref.clonazepamLabel },
    ],
    metabolites: [
      { id: "clz-met-1", name: "7-amino-clonazepam (derivado 4-amino)", active: false, formationPathway: "Redução hepática do grupo 7-nitro", pharmacologicalActivity: "Metabólito de biotransformação; atividade clínica relevante não presumida nesta ficha.", elimination: "Metabolismo adicional/conjugação e eliminação renal", relevance: "Bula identifica como produto da biotransformação; atividade clínica deve ser avaliada separadamente.", source: ref.clonazepamLabel },
      { id: "clz-met-2", name: "Derivados acetilados/hidroxilados/glucuronidados", active: false, formationPathway: "Metabolismo subsequente do derivado 4-amino", pharmacologicalActivity: "Metabólitos conjugados; sem atividade clinicamente relevante presumida nesta ficha.", elimination: "Renal", relevance: "Menos de 2% do clonazepam é excretado inalterado.", source: ref.clonazepamLabel },
    ],
    neuropsychopharm: [
      { id: "clz-neuro-1", system: "Inibição GABAérgica", targetOrCircuit: "Receptores GABA-A sensíveis a benzodiazepínicos em circuitos corticolímbicos e redes de excitabilidade", acuteEffects: "Potencializa transmissão inibitória; efeitos ansiolíticos, anticonvulsivantes, sedativos e relaxantes musculares.", chronicAdaptation: "Exposição continuada pode levar a tolerância e neuroadaptação dos sistemas GABAérgicos; a resposta clínica pode mudar ao longo do tempo.", discontinuation: "Abstinência pode incluir ansiedade, insônia, tremor, sintomas autonômicos, alterações perceptivas e convulsões; interrupção abrupta após uso continuado pode ser perigosa.", clinicalTranslation: "Separar resposta ansiolítica, sedação, prejuízo cognitivo e controle de crises. A meia-vida longa não elimina risco de dependência.", limitations: "Mecanismos de tolerância e retirada são multifatoriais; não há marcador individual validado de risco.", source: ref.clonazepamStatPearls },
      { id: "clz-neuro-2", system: "Redes cognitivas e motoras", targetOrCircuit: "Córtex, hipocampo, cerebelo e redes de atenção/coordenação", acuteEffects: "Pode comprometer atenção, memória anterógrada, julgamento, coordenação e tempo de reação.", chronicAdaptation: "Uso prolongado associa-se a tolerância e possível persistência de prejuízo cognitivo/psicomotor em alguns contextos; a causalidade e reversibilidade variam.", discontinuation: "Rebote de ansiedade/insônia e sintomas de retirada podem ocorrer.", clinicalTranslation: "Avaliar sedação diurna, quedas, memória, direção e funcionamento; ausência de sonolência não exclui comprometimento.", limitations: "Efeitos variam por idade, dose, duração, comedicações e vulnerabilidade.", source: ref.clonazepamLabel },
    ],
    formulations: [
      { id: "clz-form-1", presentation: "Comprimido oral de liberação imediata", releaseMechanism: "Liberação imediata; absorção oral rápida.", absorptionNotes: "Biodisponibilidade oral aproximada de 90%; Tmax 1–4 horas.", foodEffect: "Efeito alimentar não detalhado nesta ficha.", manipulationCautions: "Conferir apresentação e bula local; ODT não significa automaticamente administração sublingual.", source: ref.clonazepamLabel },
      { id: "clz-form-2", presentation: "Comprimido de desintegração oral (ODT; quando disponível)", releaseMechanism: "Desintegra na cavidade oral e é deglutido/absorvido pelo trato gastrointestinal.", absorptionNotes: "Não presumir que a via seja farmacocineticamente sublingual.", foodEffect: "Não informado.", manipulationCautions: "Conferir excipientes e orientações específicas do fabricante.", source: ref.clonazepamLabel },
    ],
    clinicalUses: [
      { id: "clz-use-1", indication: "Determinados transtornos convulsivos", regulatoryStatus: "Aprovado na jurisdição indicada", population: "Conforme bula; inclui grupos etários específicos para síndromes convulsivas", evidenceLevel: "Bula regulatória", responseLatency: "Variável conforme síndrome e desfecho; não é definida por Tmax isoladamente.", outcomeMeasures: "Controle de crises e tolerabilidade", limitations: "Indicação e faixa etária dependem da bula e jurisdição.", source: ref.clonazepamLabel },
      { id: "clz-use-2", indication: "Transtorno do pânico", regulatoryStatus: "Aprovado na jurisdição indicada", population: "Adultos conforme bula consultada", evidenceLevel: "Ensaios clínicos e bula", responseLatency: "Resposta clínica não equivale ao Tmax; avaliação longitudinal.", outcomeMeasures: "Frequência de ataques, gravidade e funcionamento", limitations: "Revisar comorbidades, risco de dependência e duração planejada.", source: ref.clonazepamLabel },
    ],
    monitoring: [
      { id: "clz-mon-1", parameter: "Sedação, alerta, atenção e coordenação", rationale: "Depressão do SNC e prejuízo psicomotor/cognitivo.", baseline: "Estado cognitivo/funcional e sedação basal", followup: "Reavaliação clínica durante tratamento e após alterações", frequency: "Individualizada", referenceContext: "Avaliação clínica e funcional", interpretationLimits: "Tolerância à sonolência não assegura ausência de prejuízo cognitivo ou motor.", source: ref.clonazepamLabel },
      { id: "clz-mon-2", parameter: "Respiração e risco de depressão respiratória", rationale: "Risco maior com opioides, álcool, outros depressores do SNC e doença respiratória.", baseline: "História respiratória, apneia do sono e coexposições", followup: "Conforme risco e sinais clínicos", frequency: "Individualizada; maior vigilância em coexposição", referenceContext: "Bula e avaliação clínica", interpretationLimits: "Não há um único parâmetro isolado que exclua risco.", source: ref.clonazepamLabel },
      { id: "clz-mon-3", parameter: "Uso problemático, tolerância e dependência física", rationale: "Benzodiazepínicos podem causar dependência mesmo em uso terapêutico.", baseline: "História de uso, substâncias concomitantes e fatores de risco", followup: "Revisão longitudinal de benefício/risco e sintomas de retirada", frequency: "Revisão clínica periódica", referenceContext: "Bula / avaliação clínica", interpretationLimits: "Não interromper abruptamente após uso continuado; planejamento de retirada é individual.", source: ref.clonazepamLabel },
    ],
    populationNotes: [
      { id: "clz-pop-1", population: "Idosos", pharmacokinetics: "Dados controlados de influência de idade são limitados na bula.", pharmacodynamics: "Maior sensibilidade a sedação, confusão, prejuízo psicomotor e quedas pode ocorrer.", risks: "Quedas, delirium e prejuízo funcional.", evidenceLimitations: "Avaliação individual; não assumir equivalência com adultos jovens.", source: ref.clonazepamLabel },
      { id: "clz-pop-2", population: "Hepatopatia significativa", pharmacokinetics: "Metabolismo hepático extenso; doença hepática pode prejudicar eliminação.", pharmacodynamics: "Possível maior exposição e sedação.", risks: "Acúmulo e depressão do SNC.", evidenceLimitations: "Dados formais em doença hepática são limitados; bula contraindica evidência clínica/bioquímica de doença hepática significativa.", source: ref.clonazepamLabel },
      { id: "clz-pop-3", population: "Insuficiência renal", pharmacokinetics: "Metabólitos são eliminados pelos rins e podem acumular.", pharmacodynamics: "Possível maior carga de efeitos adversos.", risks: "Sedação e efeitos de metabólitos.", evidenceLimitations: "Dados específicos são limitados.", source: ref.clonazepamLabel },
      { id: "clz-pop-4", population: "Gestação e lactação", pharmacokinetics: "Clonazepam atravessa a placenta e pode passar para leite.", pharmacodynamics: "Exposição tardia na gestação pode associar-se a sedação/hipotonia/abstinência neonatal; lactente pode apresentar sedação.", risks: "Risco neonatal e sedação do lactente.", evidenceLimitations: "Decisão exige avaliação especializada e balanço benefício/risco.", source: ref.clonazepamLabel },
    ],
    exposureResponse: [
      { id: "clz-er-1", exposureMetric: "Concentração plasmática", concentrationWindow: "Tmax 1–4 h; meia-vida típica 30–40 h", responseMeasure: "Efeito anticonvulsivante/ansiolítico, sedação e tolerabilidade", relationship: "Não linearmente inferível do pico plasmático; resposta clínica depende de sensibilidade e tolerância.", timeCourse: "Acúmulo potencial com administração repetida por meia-vida longa.", population: "População descrita em bula; variação interindividual", confounders: "Idade, função hepática, indutores/inibidores CYP3A, tolerância, comedicações e indicação.", limitations: "Não há alvo plasmático universal para todos os usos; não converter em prescrição.", source: ref.clonazepamLabel },
    ],
    benefits: [
      effect("clz-ben-1", "Modulação ansiolítica", "Ansiedade", "Efeito clínico descrito em transtorno do pânico; sedação não é sinônimo de ansiólise.", ref.clonazepamLabel),
      effect("clz-ben-2", "Atividade anticonvulsivante", "Efeitos motores", "Indicação regulatória para síndromes convulsivas específicas.", ref.clonazepamLabel, "alta"),
      effect("clz-ben-3", "Redução de hiperexcitabilidade neuronal", "Outros", "Efeito farmacológico coerente com modulação GABA-A; desfecho depende da condição clínica.", ref.clonazepamStatPearls),
    ],
    adverse: [
      effect("clz-adv-1", "Sonolência e sedação", "Sedação", "Efeitos comuns de benzodiazepínicos.", ref.clonazepamLabel, "alta"),
      effect("clz-adv-2", "Lentificação cognitiva, amnésia e prejuízo de atenção", "Lentificação/travamento cognitivo", "Pode prejudicar memória, julgamento e desempenho psicomotor.", ref.clonazepamLabel, "alta"),
      effect("clz-adv-3", "Ataxia, tontura e prejuízo de coordenação", "Efeitos motores", "Risco de quedas e acidentes.", ref.clonazepamLabel, "alta"),
      effect("clz-adv-4", "Depressão respiratória", "Respiratório", "Risco relevante em vulnerabilidade respiratória e coexposição com opioides/depressores.", ref.clonazepamLabel, "alta"),
      effect("clz-adv-5", "Dependência física e síndrome de abstinência", "Dependência", "Risco cresce com duração e exposição; retirada abrupta pode ser grave.", ref.clonazepamLabel, "alta"),
      effect("clz-adv-6", "Reações paradoxais (agitação, irritabilidade, desinibição)", "Psiquiátrico", "Descritas em bula; maior atenção em crianças e idosos.", ref.clonazepamLabel),
      effect("clz-adv-7", "Hipotonia/sedação neonatal quando exposição tardia na gestação", "Gestação", "Risco fetal/neonatal descrito em bula.", ref.clonazepamLabel),
    ],
    safety: safetyMap({
      "Sedação": { level: "alto", note: "Pode comprometer consciência, memória, coordenação e função psicomotora.", source: ref.clonazepamLabel },
      "Depressão respiratória": { level: "moderado", note: "Risco grave em combinação com opioides, álcool ou outros depressores do SNC e em doença respiratória.", source: ref.clonazepamLabel },
      "Dependência/tolerância": { level: "alto", note: "Dependência física, abuso/misuse e abstinência potencialmente grave estão explicitados em bula.", source: ref.clonazepamLabel },
      "Abstinência": { level: "alto", note: "Interrupção abrupta/rápida pode precipitar reação aguda, incluindo convulsões.", source: ref.clonazepamLabel },
      "Convulsões": { level: "moderado", note: "Paradoxalmente, retirada abrupta após uso continuado pode precipitar convulsões.", source: ref.clonazepamLabel },
      "Risco na gestação": { level: "moderado", note: "Uso tardio pode causar sedação, depressão respiratória, hipotonia e abstinência neonatal.", source: ref.clonazepamLabel },
      "Quedas / prejuízo psicomotor": { level: "moderado", note: "Risco por sedação, ataxia, coordenação e julgamento prejudicados.", source: ref.clonazepamLabel },
      "Reações paradoxais": { level: "desconhecido", note: "Agitação, irritabilidade, agressividade, pesadelos, alucinações e psicose podem ocorrer.", source: ref.clonazepamLabel },
    }),
    contraindications: "Bula consultada: hipersensibilidade a benzodiazepínicos, evidência clínica/bioquímica de doença hepática significativa e glaucoma agudo de ângulo fechado. Conferir bula da apresentação/jurisdição utilizada.",
    warnings: "Benzodiazepínico de ação prolongada. Risco de abuso, uso problemático, dependência física e abstinência. Associação com opioides pode causar sedação profunda, depressão respiratória, coma e morte. Álcool e outros depressores do SNC também aumentam prejuízo. Não suspender abruptamente após uso continuado.",
    emergencySigns: "Respiração lenta/superficial, dificuldade de despertar, inconsciência, confusão intensa, queda com trauma, reação paradoxal grave ou convulsão — sobretudo após interrupção abrupta — exigem avaliação urgente.",
    allergies: "Hipersensibilidade a clonazepam ou outros benzodiazepínicos.",
    interactions: [
      { id: "clz-int-1", with: "Opioides", type: "Farmacodinâmica aditiva", mechanism: "Depressão do SNC e dos centros respiratórios por mecanismos distintos.", severity: "contraindicada", evidence: "verificado", caution: "Bula adverte para sedação profunda, depressão respiratória, coma e morte; associação deve ser evitada salvo situações excepcionais com justificativa e supervisão clínica rigorosa.", source: ref.clonazepamLabel, reviewedAt: REVIEWED_AT, possibleHarms: "Sedação profunda, depressão respiratória, coma e morte.", evidenceSummary: "Advertência em destaque na bula.", limitations: "O risco varia conforme opioide, dose, comorbidades e outros depressores." },
      { id: "clz-int-2", with: "Álcool e outros depressores do SNC", type: "Farmacodinâmica aditiva", mechanism: "Potencialização de sedação, prejuízo psicomotor e depressão do SNC.", severity: "grave", evidence: "verificado", caution: "Evitar coexposição; avaliar todos os depressores concomitantes.", source: ref.clonazepamLabel, reviewedAt: REVIEWED_AT, possibleHarms: "Sedação excessiva, acidentes e depressão respiratória.", evidenceSummary: "Bula descreve riscos de uso conjunto com álcool/outros medicamentos.", limitations: "Magnitude depende do agente e da exposição." },
      { id: "clz-int-3", with: "Inibidores de CYP3A", type: "Farmacocinética", mechanism: "Redução do metabolismo de clonazepam pode elevar concentrações e efeitos.", severity: "moderada", evidence: "parcial", caution: "Revisar medicamentos que inibem CYP3A; bula recomenda cautela para inibidores relevantes.", source: ref.clonazepamLabel, reviewedAt: REVIEWED_AT, evidenceSummary: "Metabolismo envolve CYP3A; inferência farmacocinética e relatos.", limitations: "Dados clínicos quantitativos são limitados para muitos inibidores." },
      { id: "clz-int-4", with: "Indutores enzimáticos (ex.: carbamazepina, fenitoína, fenobarbital)", type: "Farmacocinética", mechanism: "Indução do metabolismo e redução de concentrações plasmáticas.", severity: "moderada", evidence: "verificado", caution: "A bula relata redução aproximada dos níveis com alguns indutores; avaliar resposta e controle clínico.", source: ref.clonazepamLabel, reviewedAt: REVIEWED_AT, evidenceSummary: "Dados de bula.", limitations: "Magnitude depende do indutor e da população." },
    ],
    evidence: clonazepamEvidence,
    tags: ["benzodiazepínico", "GABA-A", "ansiolítico", "anticonvulsivante", "meia-vida longa"],
    notes: "Não há dose ou esquema de titulação nesta ficha. O campo PK descreve parâmetros populacionais e não recomenda prescrição. A meia-vida longa não elimina risco de abstinência nem de prejuízo cognitivo/psicomotor.",
    custom: [],
  },
);

const clonidineEvidence = [
  evidenceItem("clo-ev-1", "CLONIDINE HYDROCHLORIDE tablet — Drug Label", ref.clonidineLabel, "DailyMed / NCS HealthCare; atualização indicada na página: 2024-06-11", "Bula regulatória", "alta", "Fonte principal para mecanismo central α-adrenérgico, redução de efluxo simpático, início de ação, Tmax, biodisponibilidade e eliminação.", "verificado", { population: "Rotulagem de comprimidos orais de clonidina", publishedAt: "2024-06-11", limitations: "A bula é de comprimido IR específico; outras formulações têm PK diferente." }),
  evidenceItem("clo-ev-2", "Clonidine", ref.clonidineStatPearls, "StatPearls / NCBI Bookshelf", "Revisão clínica", "moderada", "Complemento para distribuição, ligação proteica, função renal e CYP2D6; algumas informações requerem confirmação por estudos primários.", "parcial", { population: "Revisão clínica", limitations: "Fonte secundária; a participação de CYP2D6 no clearance requer leitura contextual." }),
];

const clonidine = baseSubstance(
  "seed-clonidine",
  "Clonidina",
  "Cloridrato de clonidina",
  "Agonista α2-adrenérgico central; derivado imidazólico; simpaticolítico",
  {
    synonyms: ["Clonidina", "Clonidine", "Clonidine hydrochloride", "Atensina", "Catapres"],
    brands: ["Atensina (marca comercial em alguns mercados)", "Catapres (marca comercial em alguns mercados)"],
    subclasses: ["Agonista α2-adrenérgico", "Agonista imidazólico", "Anti-hipertensivo de ação central"],
    mechanism: "Estimula receptores α2-adrenérgicos no tronco encefálico, reduzindo a descarga simpática central. Isso diminui resistência vascular periférica e renal, frequência cardíaca e pressão arterial. A relação exata entre cada ação farmacológica e o efeito anti-hipertensivo não é totalmente elucidada. Pode também interagir com sítios imidazólicos; a contribuição relativa depende do modelo.",
    targets: ["Receptores α2-adrenérgicos centrais (com participação de subtipos α2)", "Sítios/receptores imidazólicos (contribuição farmacológica contextual)"],
    indications: "A formulação oral imediata consultada tem indicação anti-hipertensiva. Formulações de liberação prolongada têm rotulagens e indicações próprias, incluindo TDAH em algumas jurisdições. Outros usos dependem de evidência, formulação, jurisdição e julgamento clínico; não presumir aprovação universal.",
    forms: ["Comprimido oral de liberação imediata (IR)", "Comprimido oral de liberação prolongada (ER; produto específico)", "Sistema transdérmico (adesivo; produto específico)"],
    routes: ["Oral", "Transdérmica"],
    presentation: "A clonidina IR e ER têm perfis farmacocinéticos distintos; a substituição miligrama por miligrama pode alterar exposição. Adesivo transdérmico é uma apresentação separada com absorção lenta e contínua.",
    release: ["Imediata (IR)", "Prolongada/estendida (ER/XR)", "Transdérmica"],
    profileNotes: "Simpaticolítico central. A retirada abrupta pode causar hipertensão de rebote e hiperatividade simpática. Monitorar sedação, hipotensão, bradicardia e ortostatismo conforme contexto. Não confundir Tmax plasmático com máximo efeito pressórico.",
    sourceLinks: [ref.clonidineLabel, ref.clonidineStatPearls],
    pk: makePK("seed-clonidine", {
      "Início (onset)": { min: 30, max: 60, unit: "minutos", notes: "Bula de comprimido oral IR: redução da pressão arterial pode iniciar em 30–60 minutos; este é efeito pressórico, não uma medida universal para todos os desfechos.", ref: ref.clonidineLabel },
      "Pico": { label: "Máximo efeito pressórico (não confundir com Tmax)", min: 2, max: 4, unit: "horas", notes: "Bula IR descreve máxima queda pressórica em 2–4 h; pico plasmático ocorre antes, aproximadamente 1–3 h.", ref: ref.clonidineLabel },
      "Duração total": { min: null, max: null, unit: "horas", notes: "Duração depende de formulação, dose clínica, função renal e desfecho; não fixada nesta ficha.", ref: ref.clonidineLabel },
      "Meia-vida": { min: 12, max: 16, unit: "horas", notes: "Faixa da bula consultada; pode prolongar-se até aproximadamente 41 h em insuficiência renal grave.", ref: ref.clonidineLabel },
    }),
    curveProfiles: [{
      id: "clo-curve-oral-ir",
      label: "Comprimido oral IR",
      route: "Oral",
      formulation: "Comprimido",
      release: "Imediata (IR)",
      absorptionLagMin: null,
      absorptionLagMax: null,
      effectOnsetMin: 30,
      effectOnsetMax: 60,
      tmaxMin: 60,
      tmaxMax: 180,
      halfLifeMin: 720,
      halfLifeMax: 960,
      effectDurationMin: null,
      effectDurationMax: null,
      doseScaling: "proportional_in_range",
      doseRangeMin: 0.1,
      doseRangeMax: 0.6,
      doseRangeUnit: "mg",
      referenceDose: 0.3,
      confidence: "verificado",
      population: "Comprimido oral IR; bula informa PK dose-proporcional no intervalo de 100–600 mcg.",
      source: ref.clonidineLabel,
      limitations: "A proporcionalidade só é aplicada dentro do intervalo publicado e nesta formulação/via. Não extrapolar para ER, adesivo, doses fora da faixa, insuficiência renal ou concentrações clínicas individuais.",
      notes: "Tmax plasmático 1–3h. O início de 30–60 min refere-se ao efeito pressórico; não é Tmax. Meia-vida típica 12–16h; pode aumentar muito em insuficiência renal grave.",
    }],
    pkProps: {
      "Biodisponibilidade por via": { text: "Biodisponibilidade oral absoluta aproximada de 70–80% para comprimido IR consultado.", ref: ref.clonidineLabel },
      "Absorção": { text: "Absorção oral rápida; pico plasmático em aproximadamente 1–3 h na bula IR. Formulação ER possui Tmax diferente e menor Cmax relativo; não substituir mg por mg sem considerar formulação.", ref: ref.clonidineLabel },
      "Distribuição": { text: "Distribuição no SNC facilitada pela lipossolubilidade; volume de distribuição reportado em revisão secundária ao redor de 2,1 L/kg; ligação proteica aproximada 20–40% em fonte secundária.", ref: ref.clonidineStatPearls },
      "Ligação a proteínas": { text: "Aproximadamente 20–40% em referência secundária; confirmar em fonte primária antes de uso quantitativo.", ref: ref.clonidineStatPearls },
      "Volume de distribuição": { text: "Aproximadamente 2,1 ± 0,4 L/kg em referência secundária; estimativa dependente de estudo.", ref: ref.clonidineStatPearls },
      "Metabolismo": { text: "Aproximadamente metade da fração absorvida é metabolizada no fígado, segundo a bula consultada.", ref: ref.clonidineLabel },
      "Enzimas de fase I": { text: "CYP2D6 é apontado em revisão como contribuinte predominante do clearance não renal; a própria revisão ressalta necessidade de mais validação. Não assumir impacto farmacogenético estabelecido.", ref: ref.clonidineStatPearls },
      "Eliminação": { text: "Cerca de 40–60% da dose absorvida é recuperada na urina inalterada em 24 h; meia-vida aumenta em insuficiência renal grave.", ref: ref.clonidineLabel },
      "Clearance renal": { text: "Função renal influencia meia-vida; até aproximadamente 41 h em insuficiência renal grave na bula consultada.", ref: ref.clonidineLabel },
      "Variabilidade interindividual": { text: "Formulação IR vs ER, função renal, idade, coadministração de depressores do SNC e fármacos que afetam frequência cardíaca/pressão arterial podem alterar efeito e tolerabilidade.", ref: ref.clonidineLabel },
    },
    targetActions: [
      { id: "clo-ta-1", target: "Receptores α2-adrenérgicos centrais", system: "Noradrenérgico / autonômico", action: "Agonista", affinityValue: "", affinityMetric: "", potencyValue: "", efficacy: "Redução de efluxo simpático central", selectivity: "Preferência por α2 em relação a α1; seletividade por subtipo não quantificada nesta ficha", functionalNotes: "Reduz liberação/atividade noradrenérgica central e reduz resistência vascular, frequência cardíaca e pressão arterial.", experimentalContext: "Farmacologia central e rotulagem anti-hipertensiva.", evidence: "Mecanismo descrito em bula.", source: ref.clonidineLabel },
      { id: "clo-ta-2", target: "Sítios imidazólicos", system: "Imidazólico / autonômico", action: "Agonista / ligante (dependente do modelo)", affinityValue: "", affinityMetric: "", potencyValue: "", efficacy: "Contribuição possível para efeitos centrais", selectivity: "Não quantificada nesta ficha", functionalNotes: "A clonidina é um derivado imidazólico; contribuição dos sítios imidazólicos à resposta clínica não deve ser superestimada.", experimentalContext: "Farmacologia de derivados imidazólicos.", evidence: "Mecanismo complementar; menor definição clínica que α2.", source: ref.clonidineLabel },
    ],
    metabolicFactors: [
      { id: "clo-mf-1", kind: "enzyme", name: "Metabolismo hepático (enzimas não totalmente caracterizadas na bula)", role: "Biotransformação", effect: "Aproximadamente metade da fração absorvida é metabolizada no fígado", contribution: "Aproximadamente 50% segundo bula consultada.", clinicalRelevance: "Não atribuir enzima específica sem estudo primário de alta qualidade.", source: ref.clonidineLabel },
      { id: "clo-mf-2", kind: "enzyme", name: "CYP2D6", role: "Possível contribuição ao clearance não renal", effect: "Pode participar do metabolismo hepático", contribution: "Revisão secundária descreve papel predominante no clearance não renal, mas assinala necessidade de validação adicional.", clinicalRelevance: "Não utilizar genótipo CYP2D6 para ajustar clonidina sem fonte e recomendação farmacogenética específica.", source: ref.clonidineStatPearls },
    ],
    metabolites: [
      { id: "clo-met-1", name: "Metabólitos hepáticos de clonidina", active: false, formationPathway: "Biotransformação hepática; perfil detalhado não especificado na bula usada", pharmacologicalActivity: "Atividade individual dos metabólitos não descrita nesta ficha.", elimination: "Metabólitos e fármaco inalterado por via renal", relevance: "Não inventar metabólitos nominais sem fonte primária confirmada.", source: ref.clonidineLabel },
    ],
    neuropsychopharm: [
      { id: "clo-neuro-1", system: "Noradrenérgico central", targetOrCircuit: "Receptores α2 no tronco encefálico e circuitos de controle autonômico; locus coeruleus", acuteEffects: "Diminui efluxo simpático, atividade noradrenérgica e sinais autonômicos; pode produzir sedação e redução da vigilância.", chronicAdaptation: "Pode ocorrer tolerância a parte do efeito anti-hipertensivo; adaptação dos sistemas autonômicos pode contribuir para fenômeno de rebote após interrupção.", discontinuation: "Retirada abrupta pode causar hiperatividade simpática e hipertensão de rebote.", clinicalTranslation: "Separar redução de sintomas autonômicos de tratamento da causa subjacente; queda de PA/FC não prova resolução de toxicidade coexistente.", limitations: "O mecanismo exato de cada desfecho não está totalmente elucidado.", source: ref.clonidineLabel },
      { id: "clo-neuro-2", system: "Atenção / controle executivo (formulação ER em TDAH)", targetOrCircuit: "Circuitos pré-frontais e sinalização noradrenérgica α2", acuteEffects: "Modulação noradrenérgica central pode influenciar hiperatividade/impulsividade e alerta.", chronicAdaptation: "Resposta clínica depende da formulação ER, população e uso concomitante.", discontinuation: "Interrupção de formulação de ação central pode causar retorno de sintomas e efeitos autonômicos conforme contexto.", clinicalTranslation: "Não extrapolar indicações de formulação ER para IR sem considerar bula e PK.", limitations: "Mecanismo para TDAH não é plenamente definido na rotulagem ER.", source: ref.clonidineStatPearls },
    ],
    formulations: [
      { id: "clo-form-1", presentation: "Comprimido de liberação imediata (IR)", releaseMechanism: "Liberação imediata oral.", absorptionNotes: "Biodisponibilidade oral 70–80%; pico plasmático 1–3 h; início de efeito pressórico 30–60 min e máximo efeito pressórico 2–4 h.", foodEffect: "Bula consultada informa que alimento não altera farmacocinética.", manipulationCautions: "Não tratar como equivalente a formulação ER.", source: ref.clonidineLabel },
      { id: "clo-form-2", presentation: "Comprimido de liberação prolongada (ER)", releaseMechanism: "Absorção mais lenta e Cmax menor que IR em comparações entre estudos.", absorptionNotes: "Tmax e exposição diferem da apresentação IR; substituição miligrama por miligrama pode alterar exposição.", foodEffect: "Consultar rotulagem própria do produto ER.", manipulationCautions: "Não triturar/manipular sem verificar bula específica.", source: ref.clonidineLabel },
      { id: "clo-form-3", presentation: "Sistema transdérmico", releaseMechanism: "Liberação lenta e contínua através da pele.", absorptionNotes: "Pico plasmático pode levar dias; não intercambiável com dose oral em equivalência direta.", foodEffect: "Não aplicável.", manipulationCautions: "Consultar instruções específicas do sistema transdérmico.", source: ref.clonidineStatPearls },
    ],
    clinicalUses: [
      { id: "clo-use-1", indication: "Hipertensão arterial", regulatoryStatus: "Aprovado na jurisdição indicada", population: "Adultos conforme bula do comprimido IR", evidenceLevel: "Bula regulatória", responseLatency: "Redução de PA pode começar em 30–60 min; máximo efeito pressórico em 2–4 h.", outcomeMeasures: "Pressão arterial e tolerabilidade hemodinâmica", limitations: "Indicações e uso variam por país e produto.", source: ref.clonidineLabel },
      { id: "clo-use-2", indication: "TDAH — formulação de liberação prolongada", regulatoryStatus: "Aprovado em algumas jurisdições para formulações ER específicas", population: "População descrita na bula do produto ER; não extrapolar automaticamente para IR", evidenceLevel: "Bula de formulação específica / estudos clínicos", responseLatency: "Resposta clínica longitudinal; Tmax não é início de benefício.", outcomeMeasures: "Sintomas de TDAH e funcionamento", limitations: "Mecanismo para TDAH não é totalmente conhecido; conferir faixa etária e bula local.", source: "https://www.dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=36bd0f0e-5569-466a-ab1b-90eb39efdd68" },
      { id: "clo-use-3", indication: "Outros usos adjuvantes descritos na literatura (ex.: sintomas autonômicos/abstinência)", regulatoryStatus: "Off-label / dependente da jurisdição", population: "Variável; requer avaliação clínica", evidenceLevel: "Variável por condição; não classificado nesta ficha", responseLatency: "Depende do desfecho", outcomeMeasures: "Desfechos específicos da condição", limitations: "Não inferir eficácia para abstinência de cocaína ou craving a partir do mecanismo simpaticolítico; não é antídoto para toxicidade por estimulantes.", source: ref.clonidineStatPearls },
    ],
    monitoring: [
      { id: "clo-mon-1", parameter: "Pressão arterial (incluindo ortostatismo quando pertinente)", rationale: "Efeito anti-hipertensivo e risco de hipotensão.", baseline: "PA e contexto clínico", followup: "Reavaliação conforme resposta e sintomas", frequency: "Individualizada", referenceContext: "Avaliação clínica", interpretationLimits: "Medida isolada não descreve perfusão nem exclui toxicidade coexistente.", source: ref.clonidineLabel },
      { id: "clo-mon-2", parameter: "Frequência cardíaca e sintomas de bradicardia", rationale: "Clonidina reduz frequência cardíaca e pode causar bradicardia.", baseline: "FC, história cardiovascular e coexposições", followup: "Conforme sintomas e mudanças clínicas", frequency: "Individualizada", referenceContext: "Avaliação clínica", interpretationLimits: "Considerar bloqueadores AV, betabloqueadores e outros fármacos cronotrópicos negativos.", source: ref.clonidineLabel },
      { id: "clo-mon-3", parameter: "Sedação, sonolência e tontura", rationale: "Efeitos centrais podem prejudicar alerta e coordenação.", baseline: "Nível de alerta e outros depressores do SNC", followup: "Revisão clínica", frequency: "Individualizada", referenceContext: "Avaliação funcional", interpretationLimits: "Sedação subjetiva não é medida direta da intensidade do efeito anti-hipertensivo.", source: ref.clonidineStatPearls },
      { id: "clo-mon-4", parameter: "Função renal", rationale: "Meia-vida pode aumentar significativamente em insuficiência renal grave.", baseline: "Função renal disponível no contexto clínico", followup: "Conforme condição clínica", frequency: "Individualizada", referenceContext: "Creatinina/eGFR e estado clínico", interpretationLimits: "A relação com a exposição varia com a gravidade e outros fatores.", source: ref.clonidineLabel },
    ],
    populationNotes: [
      { id: "clo-pop-1", population: "Insuficiência renal", pharmacokinetics: "Meia-vida pode aumentar até cerca de 41 h em insuficiência renal grave.", pharmacodynamics: "Maior persistência de efeitos hipotensores/bradicárdicos pode ocorrer.", risks: "Hipotensão, bradicardia e sedação prolongadas.", evidenceLimitations: "Dados dependem da gravidade e do produto.", source: ref.clonidineLabel },
      { id: "clo-pop-2", population: "Gestação", pharmacokinetics: "Clonidina atravessa a placenta.", pharmacodynamics: "Efeitos maternos hemodinâmicos e exposição fetal devem ser considerados.", risks: "Decisão depende de contexto obstétrico e indicação.", evidenceLimitations: "Não extrapolar dados de animais para resultado humano.", source: ref.clonidineLabel },
      { id: "clo-pop-3", population: "Idosos", pharmacokinetics: "Depuração e sensibilidade podem diferir; avaliar função renal.", pharmacodynamics: "Maior risco de hipotensão, bradicardia, sedação e quedas.", risks: "Síncope e quedas.", evidenceLimitations: "Individualizar.", source: ref.clonidineStatPearls },
    ],
    exposureResponse: [
      { id: "clo-er-1", exposureMetric: "Concentração plasmática", concentrationWindow: "Tmax 1–3 h (comprimido IR); efeito pressórico máximo 2–4 h", responseMeasure: "Pressão arterial, frequência cardíaca e sedação", relationship: "Dose-proporcional no intervalo descrito em bula (100–600 mcg); resposta clínica não deve ser extrapolada linearmente fora dele.", timeCourse: "Efeito pressórico 30–60 min; máximo 2–4 h; meia-vida 12–16 h.", population: "Pacientes descritos na bula do comprimido IR", confounders: "Função renal, formulação IR/ER, estado autonômico, outros anti-hipertensivos e depressores do SNC.", limitations: "Não há conversão direta IR↔ER; concentração e resposta variam com formulação.", source: ref.clonidineLabel },
    ],
    benefits: [
      effect("clo-ben-1", "Redução do efluxo simpático central", "Efeitos autonômicos", "Ação farmacológica central descrita em bula.", ref.clonidineLabel, "alta"),
      effect("clo-ben-2", "Redução da pressão arterial", "Cardiovascular", "Efeito anti-hipertensivo da formulação oral IR.", ref.clonidineLabel, "alta"),
      effect("clo-ben-3", "Redução de frequência cardíaca", "Cardiovascular", "Efeito farmacodinâmico; pode representar risco em bradicardia/hipotensão.", ref.clonidineLabel, "alta"),
      effect("clo-ben-4", "Modulação de sintomas de hiperatividade/impulsividade (formulação ER em contextos específicos)", "Atenção", "Não extrapolar mecanismo/indicação entre formulações.", ref.clonidineStatPearls),
    ],
    adverse: [
      effect("clo-adv-1", "Hipotensão", "Cardiovascular", "Efeito farmacológico dose/contexto dependente.", ref.clonidineLabel, "alta"),
      effect("clo-adv-2", "Bradicardia", "Cardiovascular", "Redução de frequência cardíaca descrita em bula.", ref.clonidineLabel, "alta"),
      effect("clo-adv-3", "Sonolência e sedação", "Sedação", "Efeito central conhecido.", ref.clonidineStatPearls),
      effect("clo-adv-4", "Boca seca", "Outros", "Reação adversa comum descrita em rotulagem de clonidina.", ref.clonidineLabel),
      effect("clo-adv-5", "Tontura e hipotensão ortostática", "Efeitos autonômicos", "Pode comprometer estabilidade postural.", ref.clonidineLabel),
      effect("clo-adv-6", "Hipertensão de rebote após retirada abrupta", "Cardiovascular", "Hiperatividade simpática após interrupção repentina.", ref.clonidineLabel, "alta"),
      effect("clo-adv-7", "Constipação", "Gastrointestinal", "Reação adversa descrita em uso clínico.", ref.clonidineLabel),
    ],
    safety: safetyMap({
      "Pressão arterial": { level: "alto", note: "Pode causar hipotensão; retirada abrupta pode causar hipertensão de rebote.", source: ref.clonidineLabel },
      "Frequência cardíaca": { level: "moderado", note: "Bradicardia e redução de frequência cardíaca descritas.", source: ref.clonidineLabel },
      "Sedação": { level: "moderado", note: "Sonolência pode aumentar com outros depressores centrais.", source: ref.clonidineStatPearls },
      "Abstinência": { level: "alto", note: "Interrupção abrupta pode causar hiperatividade simpática/hipertensão de rebote.", source: ref.clonidineLabel },
      "Hipotensão ortostática": { level: "moderado", note: "Tontura e hipotensão postural podem ocorrer.", source: ref.clonidineLabel },
    }),
    contraindications: "Hipersensibilidade à clonidina ou componentes da formulação. Outras contraindicações e cautelas dependem de produto e bula local; avaliar bradicardia, distúrbios de condução, hipotensão e coexposições.",
    warnings: "A retirada abrupta pode provocar hipertensão de rebote e sintomas adrenérgicos. IR e ER têm perfis farmacocinéticos diferentes; não são substituíveis miligrama por miligrama. Cautela com depressores do SNC, anti-hipertensivos e fármacos que reduzem frequência cardíaca.",
    emergencySigns: "Síncope, bradicardia sintomática, hipotensão importante, alteração de consciência, dor torácica, palpitações importantes ou cefaleia intensa/hipertensão após interrupção requerem avaliação urgente.",
    allergies: "Hipersensibilidade à clonidina ou excipientes.",
    interactions: [
      { id: "clo-int-1", with: "Outros anti-hipertensivos", type: "Farmacodinâmica aditiva", mechanism: "Redução adicional da pressão arterial.", severity: "moderada", evidence: "parcial", caution: "Avaliar hipotensão e sintomas ortostáticos; magnitude depende dos fármacos associados.", source: ref.clonidineLabel, reviewedAt: REVIEWED_AT, possibleHarms: "Hipotensão, tontura e síncope.", limitations: "Interação depende do agente e contexto clínico." },
      { id: "clo-int-2", with: "Betabloqueadores e outros fármacos cronotrópicos negativos", type: "Farmacodinâmica aditiva", mechanism: "Redução combinada da frequência cardíaca e possível comprometimento de condução.", severity: "moderada", evidence: "parcial", caution: "Monitorar bradicardia, hipotensão e sintomas; retirada de clonidina em uso conjunto requer planejamento clínico específico.", source: ref.clonidineLabel, reviewedAt: REVIEWED_AT, limitations: "Risco depende de dose, fármaco e condição cardíaca." },
      { id: "clo-int-3", with: "Álcool e depressores do SNC", type: "Farmacodinâmica aditiva", mechanism: "Potencialização de sonolência/sedação e prejuízo de alerta.", severity: "moderada", evidence: "parcial", caution: "Rever coexposições e risco de sedação/queda.", source: ref.clonidineStatPearls, reviewedAt: REVIEWED_AT, limitations: "Magnitude depende dos depressores concomitantes." },
      { id: "clo-int-clonazepam", with: "Clonazepam", type: "Farmacodinâmica aditiva", mechanism: "A clonidina pode potencializar efeitos depressores do SNC de fármacos sedativos; clonazepam é benzodiazepínico depressor do SNC. A relevância clínica depende do contexto e não é quantificada por esta ficha.", severity: "moderada", evidence: "verificado", caution: "Revisar sedação, nível de alerta, tontura, hipotensão, bradicardia e risco de síncope. Não presumir que os efeitos se compensem nem calcular uma dose combinada segura.", source: ref.clonidineLabel, reviewedAt: REVIEWED_AT, evidenceSummary: "Rotulagem oficial da clonidina descreve potencialização de depressores do SNC por álcool e outros sedativos; a ficha de clonazepam documenta seus efeitos benzodiazepínicos.", limitations: "Regra qualitativa; não há relação concentração–efeito conjunta ou limiar de dose cadastrado." },
    ],
    evidence: clonidineEvidence,
    tags: ["agonista alfa-2", "simpaticolítico", "anti-hipertensivo", "locus coeruleus", "IR", "ER"],
    notes: "Não contém posologia. Distinguir efeito pressórico, concentração plasmática e efeito subjetivo. A formulação ER não deve ser substituída miligrama por miligrama pela IR. A ficha não classifica clonidina como antídoto para cocaína nem como tratamento comprovado de craving.",
    custom: [],
  },
);

const alcohol = baseSubstance(
  "seed-alcohol-ethanol",
  "Álcool (etanol)",
  "Etanol",
  "Álcool; depressor do sistema nervoso central",
  {
    synonyms: ["Etanol", "Álcool etílico", "Álcool", "Bebida alcoólica", "Ethanol", "Ethyl alcohol"],
    subclasses: ["Depressor do sistema nervoso central", "Substância psicoativa"],
    mechanism: "O etanol atua em múltiplos alvos neurobiológicos, modulando canais iônicos e sistemas neurotransmissores. Seus efeitos centrais são dependentes da concentração, velocidade de exposição e contexto fisiológico; não deve ser descrito como agonista seletivo de um único receptor.",
    indications: "Ficha destinada exclusivamente à documentação de exposição a bebidas alcoólicas e revisão farmacológica. Não contém posologia ou recomendação de consumo.",
    forms: ["Cerveja", "Vinho", "Espumante", "Destilado", "Sidra", "Coquetel/bebida mista", "Outra bebida alcoólica"],
    routes: ["Oral"],
    presentation: "Bebidas são misturas cuja concentração de etanol varia. Registrar o teor alcoólico (% vol) conforme rótulo ou informação disponível; não inferir o teor pelo tipo de bebida.",
    release: ["Absorção oral; perfil variável conforme bebida, alimentação e contexto"],
    profileNotes: "Não há uma curva única aplicável a todas as bebidas ou pessoas. Absorção e efeitos variam com teor, volume, velocidade de ingestão, alimentação e fatores individuais. Os tempos PK permanecem não parametrizados nesta ficha; não estimar alcoolemia, grau de comprometimento ou aptidão para dirigir.",
    sourceLinks: [ref.niaaaAlcoholMeds, ref.niaaaAlcoholBody],
    benefits: [],
    adverse: [
      effect("eth-adv-1", "Prejuízo de julgamento, coordenação e tempo de reação", "Neurológico", "Efeitos agudos variam com a exposição e a pessoa; não permitem inferir aptidão individual.", ref.niaaaAlcoholBody, "alta"),
      effect("eth-adv-2", "Sedação e alteração do nível de consciência", "Sedação", "Pode se intensificar com coexposição a depressores do SNC.", ref.niaaaAlcoholMeds, "alta"),
    ],
    safety: safetyMap({
      "Sedação": { level: "alto", note: "Pode ocorrer depressão do SNC; coexposição a sedativos aumenta a preocupação clínica.", source: ref.niaaaAlcoholMeds },
      "Respiração": { level: "alto", note: "A associação com opioides e outros depressores pode aumentar o risco de depressão respiratória.", source: ref.niaaaAlcoholMeds },
      "Coordenação": { level: "alto", note: "Pode prejudicar coordenação, julgamento e tempo de reação.", source: ref.niaaaAlcoholBody },
    }),
    warnings: "A quantidade calculada no diário é uma estimativa de etanol ingerido baseada no teor informado. Não equivale à alcoolemia e não permite estimar intoxicação individual, segurança ou tempo para dirigir. Cautela especial com benzodiazepínicos, opioides, hipnóticos e outros depressores do SNC.",
    emergencySigns: "Alteração importante do nível de consciência, dificuldade para despertar, respiração lenta ou irregular, convulsão, vômitos com rebaixamento de consciência ou colapso exigem avaliação de emergência.",
    contraindications: "Esta ficha não estabelece indicação terapêutica nem limite individual de consumo. A associação com depressores do SNC pode ser perigosa.",
    interactions: [
      { id: "eth-int-benzodiazepines", with: "Benzodiazepínicos (incluindo clonazepam)", type: "Farmacodinâmica aditiva", mechanism: "A combinação pode intensificar sedação, prejuízo psicomotor e depressão do sistema nervoso central; em situações graves pode comprometer a respiração.", severity: "grave", evidence: "verificado", caution: "Registrar coexposição e considerar risco aumentado de sedação profunda e depressão respiratória. Esta ficha não calcula uma combinação segura.", source: ref.niaaaAlcoholMeds, reviewedAt: REVIEWED_AT, evidenceSummary: "Material institucional do NIAAA alerta para interações potencialmente perigosas entre álcool e medicamentos sedativos, incluindo benzodiazepínicos.", limitations: "Regra qualitativa; risco individual depende de dose, tempo, tolerância, via e outros fatores." },
      { id: "eth-int-opioids", with: "Opioides", type: "Farmacodinâmica aditiva", mechanism: "A associação pode aumentar depressão do SNC e depressão respiratória.", severity: "grave", evidence: "verificado", caution: "Coexposição requer atenção especial; não há limiar combinado seguro calculado nesta plataforma.", source: ref.niaaaAlcoholMeds, reviewedAt: REVIEWED_AT, limitations: "Regra qualitativa; não estima probabilidade ou magnitude individual." },
      { id: "eth-int-cns-depressants", with: "Outros depressores do SNC e hipnóticos", type: "Farmacodinâmica aditiva", mechanism: "Efeitos sedativos e prejuízo de alerta podem ser aditivos.", severity: "grave", evidence: "parcial", caution: "Revisar cada substância, dose, horário e estado clínico; ausência de regra específica não significa ausência de risco.", source: ref.niaaaAlcoholMeds, reviewedAt: REVIEWED_AT, limitations: "Categoria ampla; não substitui avaliação da combinação concreta." },
      { id: "eth-int-clonidine", with: "Clonidina", type: "Farmacodinâmica potencialmente aditiva", mechanism: "Pode haver intensificação de sonolência, tontura e prejuízo de alerta; magnitude combinada não está quantificada nesta ficha.", severity: "moderada", evidence: "parcial", caution: "Considerar sedação, hipotensão, tontura e contexto de outras coexposições.", source: ref.niaaaAlcoholMeds, reviewedAt: REVIEWED_AT, limitations: "Regra qualitativa; não há modelo quantitativo específico para esta dupla." },
    ],
    evidence: [
      evidenceItem("eth-ev-1", "Harmful Interactions: Mixing Alcohol with Medicines", ref.niaaaAlcoholMeds, "National Institute on Alcohol Abuse and Alcoholism (NIAAA)", "Material institucional", "alta", "Fonte institucional sobre interações potencialmente perigosas entre álcool e medicamentos, incluindo depressores do SNC.", "verificado", { population: "Orientação geral de saúde pública", limitations: "Não fornece uma previsão quantitativa para uma pessoa ou combinação específica." }),
      evidenceItem("eth-ev-2", "Alcohol's Effects on the Body", ref.niaaaAlcoholBody, "National Institute on Alcohol Abuse and Alcoholism (NIAAA)", "Material institucional", "moderada", "Visão geral de efeitos do álcool em sistemas orgânicos e funções neurológicas.", "parcial", { population: "Informação geral", limitations: "Material de divulgação; não é um modelo individual de farmacocinética." }),
    ],
    tags: ["etanol", "álcool", "bebida alcoólica", "depressor do SNC", "exposição oral"],
    notes: "O cálculo de etanol no Diário usa volume consumido (mL) × teor (% vol) ÷ 100; a conversão para gramas usa densidade aproximada de 0,789 g/mL. É uma estimativa do etanol ingerido, não uma estimativa de alcoolemia. Sem doses, limites de segurança ou recomendação de consumo.",
  },
);


// Perfil de referência de metadona oral racêmica: intervalos populacionais, sem extrapolação individual.
// Os valores são preservados como dados científicos para revisão, nunca como recomendação posológica.
const methadoneLabel = "https://www.dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=8f4cf84e-165c-489d-a668-0f715053f196";
const methadoneCPIC = "https://pmc.ncbi.nlm.nih.gov/articles/PMC11587193/";
const methadoneSAMHSA = "https://www.ncbi.nlm.nih.gov/books/NBK574918/";
const methadoneEvidence = [
  evidenceItem("mdn-ev-1","Methadone Hydrochloride tablets — prescribing information",methadoneLabel,
    "DailyMed / U.S. National Library of Medicine","Bula regulatória","alta",
    "Rotulagem de comprimidos: absorção, eliminação, reações adversas, riscos de depressão respiratória, QTc e interações. Formato de liberação e jurisdição devem ser conferidos na embalagem utilizada.",
    "parcial",{population:"Dados agregados de PK em adultos de diferentes estudos",limitations:"Faixas não constituem um modelo PK individual; proporcionalidade de dose não estabelecida."}),
  evidenceItem("mdn-ev-2","Clinical Pharmacogenetics Implementation Consortium Guideline for CYP2B6 Genotype and Methadone Therapy",methadoneCPIC,
    "Robinson et al., Clinical Pharmacology & Therapeutics 2024","Diretriz de farmacogenética","alta",
    "CYP2B6 principal determinante metabólico in vivo; estereosseletividade e diferenças de enantiômeros. O genótipo CYP2B6 isolado não justifica alteração de dose de metadona.",
    "parcial",{pmid:"38863207",publishedAt:"2024-06-11",population:"Predominantemente tratamento de transtorno por uso de opioides",limitations:"Informações genéticas não predizem de maneira confiável resposta individual nem QTc."}),
  evidenceItem("mdn-ev-3","TIP 63 — Medications for Opioid Use Disorder, Chapter 3B: Methadone",methadoneSAMHSA,
    "SAMHSA / NCBI Bookshelf","Diretriz clínica","alta",
    "Contexto clínico da manutenção com metadona, acúmulo, diferenças entre analgesia e supressão de abstinência e monitoramento.",
    "parcial",{population:"Tratamento de transtorno por uso de opioides",limitations:"A cronologia terapêutica não é equivalente a uma curva PK da primeira dose."}),
];
const methadone = baseSubstance(
  "seed-methadone-oral",
  "Metadona",
  "Cloridrato de metadona",
  "Opioide sintético; agonista completo do receptor μ-opioide",
  {
    synonyms:["Methadone","Methadone hydrochloride","Metadona HCl","Metadona racêmica","DL-metadona"],
    brands:["Mytedom (Brasil — conferir apresentação e bula local)"],
    subclasses:["Agonista MOR","Analgésico opioide","Farmacoterapia do transtorno por uso de opioides"],
    mechanism:"A metadona racêmica é um agonista completo de receptores μ-opioides (MOR/OPRM1), acoplados a Gi/o; reduz sinalização por AMPc e transmissão nociceptiva. R-metadona é responsável pela maior parte da atividade opioide; S-metadona contribui mais para bloqueio cardíaco hERG. Antagonismo NMDA e modulação monoaminérgica foram demonstrados experimentalmente, porém sua magnitude clínica é incerta.",
    targets:["Receptor μ-opioide (MOR; OPRM1)","hERG/Kv11.1 (KCNH2) — efeito adverso","NMDA (mecanismo experimental não opioide)","SERT e NET (atividade experimental)"],
    indications:"Dor que requer analgesia opioide continuada em pacientes selecionados; tratamento farmacológico do transtorno por uso de opioides/abstinência e manutenção em contextos regulamentados. As indicações dependem da formulação e legislação.",
    forms:["Comprimido convencional"],
    routes:["Oral"],
    presentation:"Cloridrato de metadona em comprimido oral; 5 mg e 10 mg em determinadas apresentações brasileiras; conferir produto e bula.",
    release:["IR — comprimido convencional, sem mecanismo de liberação prolongada"],
    sourceLinks:[methadoneLabel,methadoneCPIC,methadoneSAMHSA],
    profileNotes:"Perfil exclusivamente para comprimido oral convencional (mistura racêmica). Tmax plasmático, duração analgésica, supressão de abstinência, sedação e depressão respiratória não compartilham uma curva única. A meia-vida longa pode resultar em acúmulo; não inferir dose segura, concentração individual ou intensidade do efeito.",
    pk:makePK("seed-methadone-oral",{
      "Pico":{label:"Pico plasmático (Tmax)",min:1,max:7.5,unit:"horas",notes:"Bula: 1–7,5 h por via oral; heterogeneidade de estudos. Não é pico subjetivo ou clínico.",ref:methadoneLabel},
      "Meia-vida":{min:8,max:59,unit:"horas",notes:"Bula: meia-vida terminal de 8–59 horas; ampla variabilidade populacional, incluindo diferenças interindividuais e entre enantiômeros.",ref:methadoneLabel},
    }),
    curveProfiles:[{
      id:"mdn-curve-oral-tablet",label:"Comprimido oral convencional — PK populacional",
      route:"Oral",formulation:"Comprimido",release:"IR",
      absorptionLagMin:null,absorptionLagMax:null,
      effectOnsetMin:null,effectOnsetMax:null,
      tmaxMin:60,tmaxMax:450,halfLifeMin:480,halfLifeMax:3540,
      effectDurationMin:null,effectDurationMax:null,
      doseScaling:"shape_only",doseRangeMin:null,doseRangeMax:null,doseRangeUnit:"",referenceDose:null,
      confidence:"parcial",population:"Adultos de diferentes estudos em bula; variação entre perfis agudos e de manutenção",
      source:methadoneLabel,model:"temporal_proxy",
      limitations:"Curva PK adimensional ilustrativa. Não se dispõe de Ka validada nem de distribuição/clearance individuais; sem escala proporcional por dose e sem superposição quantitativa validada. O tempo de efeito analgésico não acompanha a meia-vida.",
      notes:"Tmax oral 1–7,5h; t1/2 terminal 8–59h. Não usar para prever depressão respiratória, QTc, sedação ou segurança.",
    }],
    pkProps:{
      "Biodisponibilidade por via":{text:"Via oral: ampla faixa publicada 36–100%. Variação de formulação e indivíduo; sem fator de dose único.",ref:methadoneLabel},
      "Absorção":{text:"Tmax oral 1–7,5h; efeito de alimentos na biodisponibilidade não avaliado na bula consultada.",ref:methadoneLabel},
      "Distribuição":{text:"Lipofílica; Vd no estado estacionário de aproximadamente 1–8 L/kg, variável entre populações.",ref:methadoneLabel},
      "Ligação a proteínas":{text:"85–90%, predominantemente alfa-1-glicoproteína ácida.",ref:methadoneLabel},
      "Metabolismo":{text:"N-desmetilação estereosseletiva a EDDP inativo, com papel dominante de CYP2B6 in vivo segundo CPIC; bulas também citam CYP3A4, CYP2C19, CYP2C9, CYP2D6.",ref:methadoneCPIC},
      "Eliminação":{text:"Meia-vida terminal relatada entre 8 e 59h; eliminação renal e fecal após metabolismo; excreção renal pode depender do pH urinário.",ref:methadoneLabel},
      "Estado estacionário":{text:"Acúmulo e steady state alcançados apenas após várias meias-vidas; podem exigir mais dias em metabolizadores lentos. Sem tempo universal.",ref:methadoneSAMHSA},
    },
    formulations:[
      {id:"mdn-form-5",presentation:"Cloridrato de metadona — comprimido oral 5 mg (produto específico a confirmar)",releaseMechanism:"Liberação convencional, não estendida.",absorptionNotes:"Parâmetros de faixa oral em bula; não há constante Ka específica universal.",foodEffect:"Efeito de alimentos sobre biodisponibilidade não avaliado na bula consultada.",manipulationCautions:"Conferir rótulo, excipientes e orientações do fabricante; não presumir equivalência entre apresentações.",source:methadoneLabel},
      {id:"mdn-form-10",presentation:"Cloridrato de metadona — comprimido oral 10 mg (produto específico a confirmar)",releaseMechanism:"Liberação convencional, não estendida.",absorptionNotes:"Parâmetros de faixa oral em bula; formulação e população condicionam absorção.",foodEffect:"Não caracterizado com segurança no material consultado.",manipulationCautions:"Conferir a bula do produto utilizado.",source:methadoneLabel},
    ],
    targetActions:[
      {id:"mdn-ta-1",target:"Receptor μ-opioide (OPRM1/MOR)",system:"Opioide endógeno",action:"Agonista completo",affinityValue:"",affinityMetric:"",potencyValue:"Depende do enantiômero e sistema experimental; sem número universal",efficacy:"Agonismo μ de elevada eficácia intrínseca",selectivity:"R-metadona responde pela maior parte dos efeitos opioides",functionalNotes:"Sinalização Gi/o, redução de AMPc e modulação de canais iônicos, com analgesia e depressão respiratória possíveis.",experimentalContext:"Evidência farmacológica e clínica",evidence:"Mecanismo qualitativo bem documentado",source:methadoneLabel},
      {id:"mdn-ta-2",target:"Canal hERG/Kv11.1 (KCNH2)",system:"Cardíaco",action:"Inibição de IKr",affinityValue:"",affinityMetric:"",potencyValue:"Dependente do enantiômero",efficacy:"Prolongamento da repolarização/QTc em suscetíveis",selectivity:"Contribuição estereosseletiva relativamente maior da S-metadona",functionalNotes:"Risco de prolongamento QTc e torsades de pointes; não calcular QTc pela dose.",experimentalContext:"Mecanismo eletrofisiológico e risco clínico",evidence:"Documentado",source:methadoneCPIC},
      {id:"mdn-ta-3",target:"Receptor NMDA",system:"Glutamatérgico",action:"Antagonismo experimental",affinityValue:"",affinityMetric:"",potencyValue:"Dependente do ensaio",efficacy:"Relevância clínica não estabelecida",selectivity:"Mecanismo secundário",functionalNotes:"Não atribuir efeito dissociativo individual como consequência previsível da metadona.",experimentalContext:"Ensaios experimentais",evidence:"Parcial para tradução clínica",source:methadoneCPIC},
    ],
    metabolicFactors:[
      {id:"mdn-mf-1",kind:"enzyme",name:"CYP2B6",role:"Metabolismo estereosseletivo e N-desmetilação a EDDP",effect:"Determinante importante da exposição aos enantiômeros",contribution:"Principal papel in vivo conforme CPIC",clinicalRelevance:"Variações genéticas alteram PK, mas CPIC não recomenda titulação guiada exclusivamente por CYP2B6.",source:methadoneCPIC},
      {id:"mdn-mf-2",kind:"enzyme",name:"CYP3A4 e outras CYPs",role:"Vias adicionais de metabolismo descritas em rotulagem",effect:"Possível influência de indutores/inibidores conforme fármaco e contexto",contribution:"Não equiparar participação in vitro ao clearance quantitativo in vivo",clinicalRelevance:"Interações metabólicas requerem evidência específica; alterações podem persistir após início/suspensão.",source:methadoneLabel},
    ],
    metabolites:[
      {id:"mdn-met-1",name:"EDDP (2-etilideno-1,5-dimetil-3,3-difenilpirrolidina)",active:false,formationPathway:"N-desmetilação hepática estereosseletiva",pharmacologicalActivity:"Metabólito opioide inativo; não presumir efeito clínico.",elimination:"Excreção principalmente urinária após metabolismo",relevance:"Marcador metabólico de exposição; não constitui perfil PK ativo para estimar efeitos.",source:methadoneCPIC},
    ],
    pharmacogenomics:[
      {id:"mdn-pgx-1",gene:"CYP2B6",variant:"Alelos de função variável",phenotype:"Metabolização diferenciada, especialmente de S-metadona",functionalEffect:"Alteração de exposição enantiomérica; relevância clínica não suficientemente estabelecida",evidence:"Diretriz CPIC 2024",clinicalContext:"CPIC recomenda regime e monitoramento padrão, sem ajuste isoladamente baseado no genótipo.",source:methadoneCPIC},
    ],
    clinicalUses:[
      {id:"mdn-use-1",indication:"Tratamento do transtorno por uso de opioides",regulatoryStatus:"Regulamentação conforme país e serviço",population:"Pacientes selecionados conforme avaliação clínica",evidenceLevel:"Diretriz SAMHSA",responseLatency:"Supressão de abstinência difere de Tmax plasmático",outcomeMeasures:"Controle de abstinência, adesão, segurança e evolução clínica",limitations:"Não determina esquema de dose individual.",source:methadoneSAMHSA},
      {id:"mdn-use-2",indication:"Analgesia em indicações selecionadas",regulatoryStatus:"Indicação regulatória dependente da apresentação",population:"Pacientes que necessitam analgesia opioide segundo critérios clínicos",evidenceLevel:"Bula regulatória",responseLatency:"Duração analgésica difere de meia-vida terminal",outcomeMeasures:"Dor, funcionamento, eventos adversos e segurança",limitations:"Não utilizar a curva PK para estabelecer dose ou intervalo.",source:methadoneLabel},
    ],
    monitoring:[
      {id:"mdn-mon-1",parameter:"Vigilância respiratória e sedação",rationale:"Risco de depressão respiratória tardia, acúmulo e interações com depressores",baseline:"Função respiratória e uso concomitante de sedativos",followup:"Após alterações ou em circunstâncias de risco",frequency:"Individualizada",referenceContext:"Avaliação clínica e vigilância conforme condição do paciente",interpretationLimits:"Estimativa gráfica de fase não é monitorização respiratória.",source:methadoneLabel},
      {id:"mdn-mon-2",parameter:"ECG/QTc e fatores predisponentes",rationale:"Bloqueio hERG e risco de arritmia",baseline:"Avaliar fatores de risco, medicamentos e eletrólitos",followup:"Conforme risco e diretrizes",frequency:"Individualizada",referenceContext:"Avaliação eletrocardiográfica e diretrizes de segurança",interpretationLimits:"Não estimar QTc a partir do gráfico PK.",source:methadoneCPIC},
    ],
    benefits:[
      effect("mdn-ben-1","Analgesia opioide","Analgésico","Efeito terapêutico mediado por agonismo μ; duração não equivale à meia-vida terminal.",methadoneLabel,"alta"),
      effect("mdn-ben-2","Supressão de abstinência opioide","Tratamento","Pode sustentar cobertura em manutenção estabilizada; exige avaliação clínica individual.",methadoneSAMHSA,"alta"),
    ],
    adverse:[
      effect("mdn-adv-1","Depressão respiratória","Respiratório","Potencialmente fatal, pode ser retardada e agravada por outros depressores do SNC.",methadoneLabel,"alta"),
      effect("mdn-adv-2","Prolongamento QTc","Cardíaco","Risco documentado de arritmias incluindo torsades de pointes.",methadoneLabel,"alta"),
      effect("mdn-adv-3","Sedação e comprometimento psicomotor","Neurológico","Respostas individuais variam; não inferir intensidade 0–100.",methadoneLabel,"alta"),
      effect("mdn-adv-4","Constipação, náusea e sudorese","Autonômico","Efeitos opioides usuais, dependentes de contexto e exposição.",methadoneLabel,"alta"),
    ],
    contraindications:"Depressão respiratória significativa, asma aguda/grave em ambiente não monitorado, obstrução gastrointestinal/íleo paralítico e hipersensibilidade à formulação. Conferir rotulagem brasileira.",
    warnings:"Risco de depressão respiratória potencialmente fatal, acúmulo, QTc prolongado/torsades, uso com benzodiazepínicos ou álcool, interações metabólicas, dependência, abstinência e síndrome serotoninérgica em associações específicas.",
    emergencySigns:"Bradipneia/apneia, incapacidade de despertar, cianose, síncope, palpitações com instabilidade, convulsões e colapso hemodinâmico.",
    interactions:[
      {id:"mdn-int-1",with:"Benzodiazepínicos",type:"Farmacodinâmica aditiva",mechanism:"Depressão conjunta do SNC e dos mecanismos ventilatórios.",severity:"grave",evidence:"verificado",caution:"Associar apenas conforme indicação e protocolo com acompanhamento clínico, avaliando risco de overdose.",source:methadoneLabel,reviewedAt:REVIEWED_AT,possibleHarms:"Sedação profunda, depressão respiratória, coma e morte.",limitations:"Sem previsão de intensidade a partir de tempos de pico individuais."},
      {id:"mdn-int-2",with:"Álcool",type:"Farmacodinâmica aditiva",mechanism:"Depressão central e respiratória cumulativa.",severity:"grave",evidence:"verificado",caution:"Risco de hipoventilação e prejuízo do nível de consciência; estimulantes não neutralizam toxicidade.",source:methadoneLabel,reviewedAt:REVIEWED_AT,possibleHarms:"Depressão respiratória, sedação intensa, hipotensão e perda de consciência.",limitations:"Sem estimativa quantitativa individual da exposição sistêmica."},
      {id:"mdn-int-3",with:"Indutores ou inibidores enzimáticos",type:"Farmacocinética",mechanism:"Alterações de biotransformação e exposição, incluindo efeitos após início ou suspensão do agente concomitante.",severity:"moderada",evidence:"parcial",caution:"Verificar fármaco específico, isoenzima, histórico e evolução clínica.",source:methadoneLabel,reviewedAt:REVIEWED_AT,possibleHarms:"Perda de efeito/abstinência ou aumento de exposição/toxicidade.",limitations:"Não inferir magnitude ou tempo de interação a partir de mera participação de uma CYP."},
    ],
    evidence:methadoneEvidence,
    tags:["metadona","opioide","MOR","CYP2B6","EDDP","hERG","QTc","depressão respiratória","revisão necessária"],
    notes:"Entrada de referência revisável, sem aprovação automática nem posologia; parâmetros populacionais e descrição qualitativa de riscos não equivalem a recomendação para um paciente.",
  },
);


// EXPANSÃO DE REFERÊNCIA, 2026-11-13: somente dados de rotulagem regulatória identificada.
// Cada perfil é parcial e editável. Tmax PK não é pico de efeito ou receptor occupancy.
interface AdditionalSpec {
  id:string;name:string;generic:string;drugClass:string;aliases:string[];mechanism:string;
  targets:string[];indications:string;notes:string;warnings:string;adverse:string[];
  source:string; tmax?:[number,number]; halfLife?:[number,number];
  release?:string; form?:string; metabolic:string; interaction:string;
}
const ADDITIONAL_SPECS:AdditionalSpec[] = [
  {
    id:"seed-sertraline-oral",name:"Sertralina",generic:"Sertralina",drugClass:"Antidepressivo ISRS",
    aliases:["Sertraline","Zoloft","Cloridrato de sertralina"],
    mechanism:"Inibição seletiva do transportador de serotonina (SERT/SLC6A4); o efeito antidepressivo clínico é tardio e não acompanha diretamente o Tmax plasmático.",
    targets:["SERT"],indications:"Depressão maior, transtorno obsessivo-compulsivo, pânico, TEPT, ansiedade social e transtorno disfórico pré-menstrual conforme bula e jurisdição.",
    notes:"Bula: concentração máxima após 4,5–8,4 h de administrações orais repetidas; meia-vida terminal média de aproximadamente 26 h. Não projetar a resposta antidepressiva por curva PK.",
    warnings:"Síndrome serotoninérgica; interações com IMAO/outros serotoninérgicos; risco de sangramento, hiponatremia, ativação de mania/hipomania, ideação suicida em faixas etárias específicas.",
    adverse:["Náusea","Diarreia","Alterações do sono","Disfunção sexual","Tremor"],
    source:"https://dailymed.nlm.nih.gov/dailymed/fda/fdaDrugXsl.cfm?setid=c614be38-cb45-44a1-b78e-0cdfc0691618&type=display",
    tmax:[270,504],halfLife:[1560,1560],form:"Comprimido",release:"Imediata (IR)",
    metabolic:"Metabolismo hepático extensivo e formação de N-desmetilsertralina. Não atribuir fração de clearance a uma CYP sem dados da formulação.",
    interaction:"IMAO e outros serotoninérgicos: risco de síndrome serotoninérgica; antiagregantes e anticoagulantes: aumento de risco de sangramento.",
  },
  {
    id:"seed-fluoxetine-oral",name:"Fluoxetina",generic:"Fluoxetina",drugClass:"Antidepressivo ISRS",
    aliases:["Fluoxetine","Prozac","Cloridrato de fluoxetina"],
    mechanism:"Inibição do SERT. Norfluoxetina é metabólito farmacologicamente ativo; persistência e inibição de CYP2D6 podem manter interações durante semanas após suspensão.",
    targets:["SERT","CYP2D6 (inibição/interações)"],indications:"Depressão maior, TOC, bulimia nervosa e transtorno do pânico, entre outros usos conforme jurisdição.",
    notes:"Bula: Tmax de 6–8 h após dose oral única; t1/2 da fluoxetina 1–3 dias após dose aguda e 4–6 dias com uso crônico, e da norfluoxetina 4–16 dias. Não é válido representar todos estes estados por curva única.",
    warnings:"Síndrome serotoninérgica; longa persistência após suspensão; interação com IMAO, CYP2D6, risco de ativação de mania e ideação suicida em grupos etários específicos.",
    adverse:["Insônia ou sonolência","Náusea","Agitação","Disfunção sexual","Alterações do apetite"],
    source:"https://www.dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=97960730-432e-4e94-bb4e-62a3157270a8",
    metabolic:"CYP2D6 e outras vias; norfluoxetina ativa. Meia-vida muito diferente entre exposição aguda e estado de equilíbrio.",
    interaction:"IMAO, linezolida e outros serotoninérgicos: síndrome serotoninérgica. Inibição de CYP2D6 pode aumentar exposição de substratos clínicos relevantes.",
  },
  {
    id:"seed-quetiapine-ir-oral",name:"Quetiapina",generic:"Quetiapina",drugClass:"Antipsicótico atípico",
    aliases:["Quetiapine","Seroquel","Fumarato de quetiapina"],
    mechanism:"Antagonismo de receptores dopaminérgicos e serotoninérgicos, histamínicos e adrenérgicos; norquetiapina possui perfil farmacodinâmico distinto. Ocupação D2 ou sedação não podem ser deduzidas de uma curva PK simplificada.",
    targets:["D2","5-HT2A","H1","α1-adrenérgico"],indications:"Esquizofrenia, transtorno bipolar e outros usos conforme formulação/rotulagem.",
    notes:"Perfil oral IR: Tmax cerca de 1,5 h, meia-vida terminal média de 6 h. Formulação XR tem farmacocinética diferente e NÃO deve ser inferida a partir de registro sem apresentação.",
    warnings:"Sedação, hipotensão ortostática, ganho de peso e alterações metabólicas; QTc em contextos de risco, síndrome neuroléptica maligna; atenção a outros depressores e CYP3A4.",
    adverse:["Sedação","Hipotensão ortostática","Boca seca","Aumento de apetite e peso","Alterações lipídicas e glicêmicas"],
    source:"https://www.dailymed.nlm.nih.gov/dailymed/fda/fdaDrugXsl.cfm?setid=cb989abf-7d73-4ab9-a07f-a8c9de50389f&type=display",
    tmax:[90,90],halfLife:[360,360],form:"Comprimido IR",release:"Imediata (IR)",
    metabolic:"Metabolismo hepático predominante por CYP3A4, com formação de metabólitos, incluindo norquetiapina.",
    interaction:"Inibidores/indutores potentes de CYP3A4 podem modificar exposição. Depressores do SNC potencializam comprometimento psicomotor e sedação.",
  },
  {
    id:"seed-olanzapine-oral",name:"Olanzapina",generic:"Olanzapina",drugClass:"Antipsicótico atípico",
    aliases:["Olanzapine","Zyprexa"],
    mechanism:"Antagonismo multimodal de receptores dopaminérgicos D2, serotoninérgicos 5-HT2A, histamínicos H1, muscarínicos e adrenérgicos. Efeito antipsicótico não é diretamente proporcional ao nível PK relativo.",
    targets:["D2","5-HT2A","H1","M1-M5","α1-adrenérgico"],indications:"Esquizofrenia e episódios maníacos/mistos do transtorno bipolar, conforme formulação e legislação.",
    notes:"Bula: Tmax oral ~6 h, meia-vida de 21–54 h (5º–95º percentil). A tabagismo, idade e outros fatores modificam depuração; curva não é previsão individual.",
    warnings:"Ganho de peso, alterações metabólicas e hiperglicemia; sedação, hipotensão, síndrome neuroléptica maligna; maior mortalidade em idosos com psicose associada à demência.",
    adverse:["Sedação","Aumento de apetite","Ganho de peso","Resistência à insulina","Hipotensão ortostática"],
    source:"https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=96165590-b287-0ed9-3723-752af59aedad",
    tmax:[360,360],halfLife:[1260,3240],form:"Comprimido",release:"Imediata (IR)",
    metabolic:"Biotransformação hepática por glucuronidação e oxidação; CYP1A2 contribui, e tabagismo pode aumentar depuração. Dependente de paciente e formulação.",
    interaction:"Depressores do SNC: possível sedação aditiva. Tabagismo, inibidores e indutores de CYP1A2 podem modificar exposição.",
  },
  {
    id:"seed-diazepam-oral",name:"Diazepam",generic:"Diazepam",drugClass:"Benzodiazepínico de ação prolongada",
    aliases:["Diazepam","Valium","Dienpax"],
    mechanism:"Modulador alostérico positivo GABA-A em receptores sensíveis ao sítio benzodiazepínico; aumenta ação do GABA, com efeitos ansiolíticos, anticonvulsivantes, relaxantes musculares e sedativos.",
    targets:["Receptor GABA-A (sítio benzodiazepínico)"],indications:"Ansiedade em situações específicas, espasticidade, convulsões e outros usos sob protocolos e legislação.",
    notes:"Bula: Tmax oral médio 1–1,5 h (intervalo 0,25–2,5 h); t1/2 terminal pode chegar a 48 h e desmetildiazepam ativo a 100 h. A bula não fornece uma faixa inferior geral válida; não gerar curva PK individual.",
    warnings:"Sedação, prejuízo cognitivo, dependência e abstinência; associação com opioides e álcool pode causar depressão respiratória grave, coma ou morte.",
    adverse:["Sonolência","Amnésia","Ataxia","Prejuízo psicomotor","Depressão respiratória em coexposições"],
    source:"https://www.dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=41d6e67d-3ae5-6aba-e054-00144ff8d46c",
    metabolic:"CYP3A4/CYP2C19 → N-desmetildiazepam e temazepam ativos; formação de oxazepam e glucuronidação; a meia-vida dos metabólitos difere da molécula precursora.",
    interaction:"Opioides, etanol e outros depressores do SNC podem amplificar depressão respiratória, sedação e prejuízo psicomotor.",
  },
];
function additionalReference(s: AdditionalSpec):Substance {
  const pkEntries:Record<string,Partial<PKEvent>> = {};
  if(s.tmax)pkEntries["Pico"]={label:"Pico plasmático (Tmax)",min:s.tmax[0]/60,max:s.tmax[1]/60,unit:"horas",ref:s.source,notes:"Rotulagem populacional, não pico clínico."};
  if(s.halfLife)pkEntries["Meia-vida"]={min:s.halfLife[0]/60,max:s.halfLife[1]/60,unit:"horas",ref:s.source,notes:"Intervalos populacionais; não especificam resposta individual nem metabólitos ativos."};
  const curve:Substance["curveProfiles"]=s.tmax&&s.halfLife?[{
    id:s.id+"-oral-profile",label:s.form+" — perfil PK de referência",route:"Oral",formulation:s.form||"Comprimido",
    release:s.release||"Imediata (IR)",absorptionLagMin:null,absorptionLagMax:null,
    effectOnsetMin:null,effectOnsetMax:null,tmaxMin:s.tmax[0],tmaxMax:s.tmax[1],
    halfLifeMin:s.halfLife[0],halfLifeMax:s.halfLife[1],effectDurationMin:null,effectDurationMax:null,
    doseScaling:"shape_only",doseRangeMin:null,doseRangeMax:null,doseRangeUnit:"",referenceDose:null,
    confidence:"parcial",population:"População estudada conforme bula; várias comorbidades e formulações exigem revisão",
    source:s.source,model:"temporal_proxy",
    limitations:"Exposição relativa adimensional (PK); não estima receptores, ação terapêutica, sedação, concentração individual ou segurança.",
    notes:s.notes,
  }]:[];
  if(s.name==="Quetiapina"&&curve)curve.push({
    id:s.id+"-xr-unparameterized",label:"Comprimido de liberação prolongada (XR) — sem modelo nesta ficha",
    route:"Oral",formulation:"Comprimido XR",release:"Prolongada (XR)",absorptionLagMin:null,absorptionLagMax:null,
    effectOnsetMin:null,effectOnsetMax:null,tmaxMin:null,tmaxMax:null,halfLifeMin:null,halfLifeMax:null,
    effectDurationMin:null,effectDurationMax:null,doseScaling:"not_estimable",doseRangeMin:null,doseRangeMax:null,
    doseRangeUnit:"",referenceDose:null,confidence:"parcial",population:"XR — não parametrizada nesta referência",
    source:s.source,limitations:"Evita inferência incorreta de formulação IR em registro sem apresentação.",notes:"Checar bula XR específica."});
  return baseSubstance(s.id,s.name,s.generic,s.drugClass,{
    synonyms:s.aliases,brands:[],subclasses:[],routes:["Oral"],forms:[s.form||"Comprimido oral"],
    presentation:s.form||"Apresentação oral específica a confirmar",release:[s.release||"Conforme rotulagem"],
    mechanism:s.mechanism,targets:s.targets,indications:s.indications,
    targetActions:s.targets.map((target,i)=>({
      id:s.id+"-target-"+i,target,system:"Sistema farmacodinâmico",action:"Alvo de ação descrito em bula",
      affinityValue:"",affinityMetric:"",potencyValue:"",efficacy:"",
      selectivity:"Não quantificada",functionalNotes:s.mechanism,
      experimentalContext:"Descrição qualitativa de mecanismo, não medição de ocupação",
      evidence:"Bula regulatória; não fornece curva de resposta no alvo",source:s.source,
    })),
    clinicalUses:[{
      id:s.id+"-use",indication:s.indications,regulatoryStatus:"Verificar bula específica e jurisdição",
      population:"Segundo indicação da rotulagem",evidenceLevel:"Bula regulatória",
      responseLatency:"Não determinada pelo Tmax; depende de desfecho e regime clínico",
      outcomeMeasures:"Resposta clínica e tolerabilidade conforme doença",
      limitations:"Descrição resumida; não constitui recomendação posológica nem substitui avaliação individual.",
      source:s.source,
    }],
    profileNotes:s.notes,notes:"Ficha de referência em revisão. Parâmetros verificados na fonte indicada, porém o conjunto dos campos não está auditado para uso clínico automatizado.",
    sourceLinks:[s.source],pk:makePK(s.id,pkEntries),curveProfiles:curve,
    pkProps:{
      "Absorção":{text:s.tmax?"Tmax documentado: "+(s.tmax[0]/60)+"–"+(s.tmax[1]/60)+" horas.":s.notes,ref:s.source},
      "Meia-vida de eliminação":{text:s.halfLife?(s.halfLife[0]/60)+"–"+(s.halfLife[1]/60)+" horas (da molécula precursora).":"Variabilidade incompatível com um perfil simplificado universal.",ref:s.source},
      "Metabolismo":{text:s.metabolic,ref:s.source},
      "Interações":{text:s.interaction,ref:s.source},
    },
    benefits:[],adverse:s.adverse.map((v,i)=>effect(s.id+"-adverse-"+i,v,"Efeitos adversos","Eventos possíveis documentados em bula; intensidade individual desconhecida.",s.source,"moderada")),
    contraindications:"Revisar bula atual e histórico clínico, especialmente hipersensibilidade e associações formalmente contraindicadas.",
    warnings:s.warnings,emergencySigns:"Sintomas graves, alterações de consciência, crises convulsivas, dificuldade respiratória, arritmia ou síndrome sistêmica exigem avaliação imediata.",
    interactions:[{id:s.id+"-rule",with:"Outros medicamentos e substâncias concomitantes",type:"Revisão de interação específica",mechanism:s.interaction,
      severity:"moderada",evidence:"parcial",caution:"Consultar interações específicas e diretrizes; a descrição genérica não quantifica gravidade.",source:s.source,reviewedAt:"2026-11-13",limitations:"Não é regra específica de par; não converter automaticamente em alerta individual."}],
    evidence:[evidenceItem(s.id+"-label","Prescribing information — "+s.name,s.source,"DailyMed / FDA",
      "Bula regulatória","alta",s.notes,"parcial",{population:"Conforme estudos e indicação da bula",limitations:"Variáveis individuais, formulação e outros medicamentos podem modificar PK/PD."})],
    monitoring:[{id:s.id+"-monitor",parameter:"Eficácia, eventos adversos e interações",rationale:"Monitoramento individual e contextual",
      baseline:"Sintomas, função orgânica e medicamentos concomitantes",
      followup:"Conforme indicação e reavaliação clínica",frequency:"Individualizada",referenceContext:"Informações de segurança em bula",
      interpretationLimits:"A curva de exposição relativa não prediz desfecho clínico.",source:s.source}],
    tags:["REFERÊNCIA", "BULA", "REVISÃO NECESSÁRIA"],
  });
}

const catalog = [cocaine, clonazepam, clonidine, alcohol, methadone, ...ADDITIONAL_SPECS.map(additionalReference)];

/** Cria cópias imutáveis para que editar uma ficha não altere o seed em memória. */
export function buildReferenceSubstances(): Substance[] {
  return structuredClone(catalog);
}

/** Normalização para reconhecer aliases importados do Piru sem alterar o texto original do evento. */
export function normalizeSubstanceAlias(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR").replace(/\s+/g, " ");
}

export function seedAliases(substance: Substance): string[] {
  return [substance.name, substance.generic, ...substance.synonyms].map(normalizeSubstanceAlias).filter(Boolean);
}
