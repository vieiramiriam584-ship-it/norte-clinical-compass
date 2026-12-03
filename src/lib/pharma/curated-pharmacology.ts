import type { Severity } from "@/lib/domain";
import type { Substance } from "./types";
import type { QualitativeEffect } from "./qualitative-effects";

/** Identities are stable across revisions; a new version never overwrites a personal copy. */
export const CLINICAL_KNOWLEDGE_VERSION = "2026-12-02.1";
export const CLINICAL_KNOWLEDGE_REVIEWED_AT = "2026-12-02";
export const CLINICAL_KNOWLEDGE_SOURCE = "norte_curadoria";
export type CuratedSubstanceId = "clonazepam" | "clonidina" | "cocaina" | "metadona" | "metilfenidato" | "venlafaxina";

export interface KnowledgeSource {
  id: string; title: string; url: string; kind: string; population: string; limitations: string;
}
export const KNOWLEDGE_SOURCES: KnowledgeSource[] = [
  { id: "clonazepam-label", title: "KLONOPIN — clonazepam tablets, prescribing information", url: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=cfa0d79a-843c-4b88-95a1-e9511d649ca1", kind: "Bula regulatória", population: "Uso oral conforme indicação", limitations: "Rotulagem não oferece intensidade individual nem cronologia de cada efeito." },
  { id: "clonidine-label", title: "Clonidine hydrochloride tablets — prescribing information", url: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=e446d576-3588-4c1f-90ad-45ccf2a40e47", kind: "Bula regulatória", population: "Clonidina oral de liberação imediata", limitations: "Tempos de resposta pressórica não descrevem sedação, atenção ou outras vias." },
  { id: "cocaine-label", title: "GOPRELTO — cocaine hydrochloride nasal solution", url: "https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid=0f897764-fe30-090a-e063-6294a90af106", kind: "Bula regulatória", population: "Solução tópica padronizada em procedimentos nasais", limitations: "Não extrapolar dose, absorção ou segurança para pó de composição desconhecida." },
  { id: "methadone-label", title: "Methadone hydrochloride tablets — prescribing information", url: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=8f4cf84e-165c-489d-a668-0f715053f196", kind: "Bula regulatória", population: "Metadona oral", limitations: "Grande variabilidade; analgesia, respiração e eliminação têm cronologias diferentes." },
  { id: "methylphenidate-label", title: "RITALIN — prescribing information, FDA 2025", url: "https://www.accessdata.fda.gov/drugsatfda_docs/label/2025/010187s094lbl.pdf", kind: "Bula regulatória", population: "Comprimidos orais IR", limitations: "Não identifica uma curva intranasal de comprimido triturado." },
  { id: "venlafaxine-label", title: "Venlafaxine hydrochloride extended-release capsules — prescribing information", url: "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=22980b32-cbae-4f37-9fc0-b47221b2c32e", kind: "Bula regulatória", population: "Cápsulas orais de liberação prolongada", limitations: "Resposta antidepressiva longitudinal não corresponde ao pico plasmático de uma dose." },
  { id: "clonazepam-panic-1994", title: "Clonazepam in the treatment of panic disorder: a double-blind, placebo-controlled trial", url: "https://pubmed.ncbi.nlm.nih.gov/8195451/", kind: "Ensaio humano randomizado", population: "Adultos com transtorno de pânico", limitations: "Ensaio pequeno; desfecho longitudinal, sem curva diária de ansiólise." },
  { id: "clonidine-mph-2008", title: "Clonidine for ADHD: II. ECG changes and adverse events analysis", url: "https://pubmed.ncbi.nlm.nih.gov/18182964/", kind: "Ensaio humano randomizado", population: "Crianças com TDAH; clonidina, metilfenidato, combinação e placebo", limitations: "Resultado em população pediátrica monitorada; não abrange outras vias nem todos os riscos raros." },
  { id: "clonidine-mph-efficacy-2008", title: "Clonidine for ADHD: I. Efficacy and tolerability outcomes", url: "https://pubmed.ncbi.nlm.nih.gov/18182963/", kind: "Ensaio humano randomizado", population: "Crianças com TDAH", limitations: "Benefício depende de desfecho e regime; não significa compensação cardiovascular." },
  { id: "clonidine-craving-2011", title: "Clonidine blocks stress-induced craving in cocaine users", url: "https://pubmed.ncbi.nlm.nih.gov/21399902/", kind: "Experimento humano controlado", population: "Usuários de cocaína expostos a roteiros de estresse/pistas", limitations: "Não estudou tratamento de intoxicação nem antagonismo de uma dose concomitante de cocaína." },
  { id: "cocaine-clonazepam-rats-2020", title: "Combined cocaine and clonazepam administration induces REM sleep loss and anxiety-like withdrawal behaviors in rats", url: "https://pubmed.ncbi.nlm.nih.gov/32795565/", kind: "Experimento animal", population: "Ratos", limitations: "Não estima risco, proteção, dose ou magnitude em humanos." },
  { id: "cocaine-mph-2005", title: "Response to cocaine, alone and in combination with methylphenidate, in cocaine abusers with ADHD", url: "https://pubmed.ncbi.nlm.nih.gov/16213109/", kind: "Experimento humano controlado", population: "Adultos; metilfenidato oral de liberação sustentada e cocaína intravenosa", limitations: "Protocolo selecionado e formulações específicas; não extrapolar para duas exposições intranasais." },
  { id: "cocaine-mph-2006", title: "Methylphenidate and cocaine: a placebo-controlled drug interaction study", url: "https://pubmed.ncbi.nlm.nih.gov/16916538/", kind: "Experimento humano cruzado", population: "Pequena amostra; metilfenidato oral e cocaína intravenosa", limitations: "Poder limitado para eventos graves; ausência de alteração significativa não comprova segurança universal." },
  { id: "cocaine-venlafaxine-methadone-2003", title: "The effects of venlafaxine on the subjective, reinforcing, and cardiovascular effects of cocaine in opioid-dependent and non-opioid-dependent humans", url: "https://pubmed.ncbi.nlm.nih.gov/12755456/", kind: "Experimento humano controlado", population: "Cocaína fumada; venlafaxina; subgrupo em manutenção com metadona", limitations: "Amostra pequena em laboratório; não estabelece segurança de doses, vias ou intervalos diferentes." },
  { id: "methadone-mph-2006", title: "Treatment of methadone-maintained patients with adult ADHD: double-blind comparison of methylphenidate, bupropion and placebo", url: "https://pubmed.ncbi.nlm.nih.gov/16102908/", kind: "Ensaio humano randomizado", population: "Adultos em manutenção com metadona; metilfenidato oral sustentado", limitations: "Estudo de tratamento, não ensaio PK de interação nem teste de proteção respiratória." },
  { id: "methadone-interactions-medsafe", title: "Medicines interacting with methadone — Medsafe", url: "https://www.medsafe.govt.nz/profs/PUArticles/June2018/Methadone.htm", kind: "Comunicação regulatória", population: "Uso clínico de metadona com outros medicamentos", limitations: "Advertência por mecanismo/classe, sem probabilidade individual ou intervalo seguro." },
  { id: "opioid-transporters-2018", title: "Opioid-induced inhibition of the human 5-HT and noradrenaline transporters in vitro: link to clinical reports of serotonin syndrome", url: "https://pubmed.ncbi.nlm.nih.gov/29210063/", kind: "Experimento in vitro e análise de relatos", population: "Transportadores humanos em células; relatos clínicos", limitations: "Afinidade/inibição in vitro não é intensidade clínica nem curva dose–resposta individual." },
  { id: "mph-venlafaxine-label", title: "RITALIN LA — prescribing information, FDA 2025", url: "https://www.accessdata.fda.gov/drugsatfda_docs/label/2025/021514s043lbl.pdf", kind: "Bula regulatória / relato de farmacovigilância", population: "Relato de síndrome semelhante à neuroléptica maligna com metilfenidato e venlafaxina", limitations: "Causalidade incerta; relato não demonstra interação PK nem autoriza transferir cinética LA para IR." },
  { id: "mph-dat-1998", title: "Dopamine transporter occupancies in the human brain induced by therapeutic doses of oral methylphenidate", url: "https://pubmed.ncbi.nlm.nih.gov/9766762/", kind: "Estudo humano PET", population: "Voluntários saudáveis; metilfenidato oral", limitations: "Ocupação de DAT não equivale a atenção, eficácia ou intensidade subjetiva de 0–100." },
  { id: "venlafaxine-net-2019", title: "Venlafaxine ER blocks the norepinephrine transporter in the brain of patients with major depressive disorder: a PET study", url: "https://pubmed.ncbi.nlm.nih.gov/30649319/", kind: "Estudo humano PET", population: "Pacientes com depressão em resposta à venlafaxina ER", limitations: "Amostra pequena; relação contínua exposição–ocupação, sem limiar universal de mudança de mecanismo." },
  { id: "mph-intranasal-2003", title: "Reinforcing, subject-rated, and physiological effects of intranasal methylphenidate in humans: a dose-response analysis", url: "https://pubmed.ncbi.nlm.nih.gov/12927656/", kind: "Experimento humano controlado", population: "Pequena amostra com uso recreativo prévio", limitations: "Não é conversão oral–intranasal nem modelo PK de uma apresentação pessoal." },
];
const sourcesById = new Map(KNOWLEDGE_SOURCES.map(s => [s.id, s]));
export function knowledgeSources(ids: readonly string[]): KnowledgeSource[] {
  return ids.map(id => sourcesById.get(id)).filter((s): s is KnowledgeSource => Boolean(s));
}
export const knowledgeSourceText = (ids: readonly string[]) => knowledgeSources(ids).map(s => `${s.title} — ${s.url}`).join("\n");

export interface CuratedMonograph {
  id: CuratedSubstanceId; name: string; aliases: string[]; drugClass: string; mechanism: string;
  routeContext: string; sourceIds: string[]; effects: QualitativeEffect[];
}
type EffectInput = [id: string, name: string, domain: string, direction: string, role: string, extra?: Partial<QualitativeEffect>];
function monograph(base: Omit<CuratedMonograph, "effects">, effects: EffectInput[]): CuratedMonograph {
  return { ...base, effects: effects.map(([id, name, domain, direction, role, extra]) => ({
    id: `${base.id}:${id}`, name, domain, direction, role, mechanism: base.mechanism,
    evidence: "Descrição qualitativa em rotulagem regulatória; frequência e intensidade não individualizadas.",
    temporal: "Cronologia específica deste efeito não quantificada no pacote.",
    doseRelation: "Não há modelo individual dose–efeito cadastrado.", routeContext: base.routeContext,
    routes: base.id === "cocaina" ? ["Intranasal", "Inalatória", "Intravenosa", "Tópica"] : ["Oral"],
    limitations: "Efeito possível de referência, não achado presente nem previsão da resposta individual.",
    intensity: null, sourceIds: base.sourceIds, source: knowledgeSourceText(base.sourceIds),
    provenance: { catalogId: base.id, version: CLINICAL_KNOWLEDGE_VERSION, reviewedAt: CLINICAL_KNOWLEDGE_REVIEWED_AT, status: "referencia_curada" },
    ...extra,
    ...(extra?.sourceIds ? { source: knowledgeSourceText(extra.sourceIds) } : {}),
  })) };
}

export const CURATED_MONOGRAPHS: CuratedMonograph[] = [
  monograph({ id: "clonazepam", name: "Clonazepam", aliases: ["clonazepam", "rivotril", "klonopin"], drugClass: "Benzodiazepínico",
    mechanism: "Modulação alostérica positiva de GABA-A; efeitos dependem do circuito e do contexto.", routeContext: "Clonazepam oral; não transferir cronologia a outras vias.", sourceIds: ["clonazepam-label"] }, [
    ["anxiolysis", "Ansiólise", "Ansiedade", "redução", "terapêutico", { sourceIds: ["clonazepam-panic-1994"], evidence: "Ensaio controlado em transtorno de pânico.", temporal: "Resposta clínica avaliada ao longo do tratamento; Tmax não define pico de ansiólise." }],
    ["anticonvulsant", "Efeito anticonvulsivante", "Neurológico", "redução", "terapêutico"],
    ["sedation", "Sedação", "Vigília", "aumento", "contextual"], ["somnolence", "Sonolência", "Sono", "aumento", "adverso"],
    ["psychomotor", "Lentificação psicomotora", "Psicomotricidade", "aumento", "adverso"],
    ["memory", "Comprometimento de memória", "Cognição", "aumento", "adverso"], ["ataxia", "Ataxia", "Coordenação", "aumento", "adverso"],
    ["respiration", "Depressão respiratória em coexposição", "Respiratório", "aumento", "adverso", { limitations: "Advertência especialmente relevante com opioides e outros depressores; não quantifica o risco isolado.", sourceIds: ["clonazepam-label", "methadone-interactions-medsafe"] }],
    ["paradoxical", "Agitação paradoxal", "Comportamento", "variável", "adverso"],
    ["dependence", "Dependência física", "Neuroadaptação", "aumento", "adaptação", { temporal: "Relacionada à exposição continuada; não caracteriza, sozinha, transtorno por uso." }],
    ["withdrawal", "Sintomas de retirada", "Abstinência", "aumento", "retirada", { temporal: "Após redução/suspensão; a curva de uma dose não representa o processo de retirada." }],
  ]),
  monograph({ id: "clonidina", name: "Clonidina IR", aliases: ["clonidina", "clonidina ir", "clonidine", "clonidine hydrochloride", "cloridrato de clonidina", "atensina", "catapres"], drugClass: "Agonista adrenérgico alfa-2",
    mechanism: "Redução do efluxo simpático central por agonismo alfa-2.", routeContext: "Comprimido oral IR; resultado de XR/transdérmica não é transferido automaticamente.", sourceIds: ["clonidine-label"] }, [
    ["blood-pressure", "Redução da pressão arterial", "Cardiovascular", "redução", "terapêutico", { temporal: "Resposta pressórica oral: início 30–60 minutos; máximo em 2–4 horas. Faixa de horário do máximo, não platô de 2 horas." }],
    ["bradycardia", "Bradicardia", "Cardiovascular", "aumento", "adverso"], ["sedation", "Sedação", "Vigília", "aumento", "contextual"],
    ["somnolence", "Sonolência", "Sono", "aumento", "adverso"], ["dry-mouth", "Boca seca", "Autonômico", "aumento", "adverso"],
    ["dizziness", "Tontura", "Neurológico", "aumento", "adverso"], ["orthostasis", "Sintomas ortostáticos", "Cardiovascular", "aumento", "adverso"],
    ["constipation", "Constipação", "Gastrointestinal", "aumento", "adverso"],
    ["adhd", "Redução de sintomas de TDAH", "Atenção/comportamento", "redução", "terapêutico", { sourceIds: ["clonidine-mph-efficacy-2008"], evidence: "Ensaio pediátrico; resposta depende do desfecho e da associação.", temporal: "Desfecho longitudinal; sem pico diário de atenção estabelecido aqui." }],
    ["stress-craving", "Redução de fissura associada a estresse", "Fissura", "redução", "experimental", { sourceIds: ["clonidine-craving-2011"], evidence: "Sinal em experimento humano com pistas/estresse; não demonstra eficácia geral para uso de cocaína.", limitations: "Não é antagonismo da intoxicação nem proteção cardiovascular." }],
    ["rebound", "Rebote pressórico na retirada", "Abstinência", "aumento", "retirada", { temporal: "Associado à suspensão abrupta; não inferido apenas pelo término de uma janela diária." }],
  ]),
  monograph({ id: "cocaina", name: "Cocaína", aliases: ["cocaína", "cocaina", "cocaine", "cocaine hydrochloride", "cloridrato de cocaína", "cocaína intranasal", "cocaína (cloridrato; intranasal)"], drugClass: "Psicoestimulante e anestésico local",
    mechanism: "Inibição da recaptação monoaminérgica; bloqueio de canais de sódio na anestesia local.", routeContext: "Separar solução médica tópica, exposição intravenosa, fumada e pó intranasal de composição desconhecida.", sourceIds: ["cocaine-label"] }, [
    ["stimulation", "Estimulação", "Vigília", "aumento", "contextual", { sourceIds: ["cocaine-mph-2005", "cocaine-mph-2006"] }],
    ["euphoria", "Euforia / efeitos subjetivos positivos", "Recompensa", "aumento", "contextual", { sourceIds: ["cocaine-venlafaxine-methadone-2003"], evidence: "Efeito medido em experimento humano; não traduzido em escore pessoal." }],
    ["reinforcement", "Reforço comportamental", "Recompensa", "aumento", "contextual", { sourceIds: ["cocaine-venlafaxine-methadone-2003"], limitations: "Reforço laboratorial não é diagnóstico individual de dependência." }],
    ["anxiety", "Ansiedade / agitação", "Comportamento", "aumento", "adverso"], ["tachycardia", "Taquicardia", "Cardiovascular", "aumento", "adverso"],
    ["hypertension", "Hipertensão", "Cardiovascular", "aumento", "adverso"], ["vasoconstriction", "Vasoconstrição", "Vascular", "aumento", "contextual"],
    ["arrhythmia", "Arritmias", "Cardiovascular", "aumento", "adverso"], ["seizures", "Convulsões", "Neurológico", "aumento", "adverso"],
    ["anesthesia", "Anestesia local", "Sensitivo", "redução", "terapêutico", { limitations: "Indicação da solução padronizada em procedimento; não representa benefício terapêutico de pó não padronizado." }],
    ["hyperthermia", "Hipertermia", "Autonômico", "aumento", "adverso", { evidence: "Manifestação de toxicidade descrita na rotulagem; não pressuposta em toda exposição." }],
    ["withdrawal", "Disforia / fadiga na retirada", "Abstinência", "aumento", "retirada", { temporal: "Estado após interrupção; sem duração individual estimada neste pacote." }],
  ]),
  monograph({ id: "metadona", name: "Metadona", aliases: ["metadona", "methadone", "methadone hydrochloride", "cloridrato de metadona", "mytedom"], drugClass: "Opioide",
    mechanism: "Agonismo opioide mu; outros mecanismos exigem interpretação específica por desfecho.", routeContext: "Referência oral; não estabelece equivalência entre vias ou esquemas individuais.", sourceIds: ["methadone-label"] }, [
    ["analgesia", "Analgesia", "Dor", "redução", "terapêutico", { temporal: "Analgesia após dose oral única descrita por 4–8 horas; não é meia-vida nem janela de proteção respiratória." }],
    ["withdrawal-suppression", "Supressão de abstinência opioide", "Abstinência", "redução", "terapêutico", { temporal: "Depende de manutenção e regime; não deduzir da duração analgésica isolada." }],
    ["sedation", "Sedação", "Vigília", "aumento", "contextual"], ["somnolence", "Sonolência", "Sono", "aumento", "adverso"],
    ["respiration", "Depressão respiratória", "Respiratório", "aumento", "adverso", { temporal: "O máximo respiratório pode ser mais tardio e persistir além da analgesia; duração numérica não preenchida.", sourceIds: ["methadone-label", "methadone-interactions-medsafe"] }],
    ["constipation", "Constipação", "Gastrointestinal", "aumento", "adverso"], ["nausea", "Náusea", "Gastrointestinal", "aumento", "adverso"],
    ["sweating", "Sudorese", "Autonômico", "aumento", "adverso"], ["miosis", "Miose", "Autonômico", "aumento", "contextual"],
    ["hypotension", "Hipotensão", "Cardiovascular", "aumento", "adverso"], ["qt", "Prolongamento do QT", "Eletrofisiologia", "aumento", "adverso", { limitations: "Possibilidade documentada; não converter dose em QTc sem dados individuais." }],
    ["serotonin", "Toxicidade serotoninérgica em coexposição", "Serotoninérgico", "aumento", "adverso", { sourceIds: ["methadone-interactions-medsafe", "opioid-transporters-2018"], mechanism: "Inibição de transportadores monoaminérgicos demonstrada in vitro; advertência clínica em coexposições.", limitations: "Mecanismo não determina incidência, diagnóstico ou curva clínica." }],
    ["physical-dependence", "Dependência física / retirada", "Neuroadaptação", "variável", "adaptação", { temporal: "Processo longitudinal; não equivale isoladamente a transtorno por uso." }],
  ]),
  monograph({ id: "metilfenidato", name: "Metilfenidato IR", aliases: ["metilfenidato", "metilfenidato ir", "methylphenidate", "methylphenidate hydrochloride", "cloridrato de metilfenidato", "ritalina", "ritalin"], drugClass: "Psicoestimulante",
    mechanism: "Inibição de DAT/NET; ocupação de alvo não é escore de atenção.", routeContext: "Bula de comprimido oral IR; manipulação e via intranasal exigem evidência própria.", sourceIds: ["methylphenidate-label"] }, [
    ["attention", "Melhora de atenção", "Cognição", "aumento", "terapêutico", { sourceIds: ["methylphenidate-label", "mph-dat-1998"], doseRelation: "PET demonstra relação dose–ocupação de DAT; isso não fornece uma relação linear dose–benefício." }],
    ["impulsivity", "Redução de hiperatividade / impulsividade", "Comportamento", "redução", "terapêutico"],
    ["stimulation", "Estimulação / alerta", "Vigília", "aumento", "contextual"],
    ["appetite", "Redução do apetite", "Apetite", "redução", "adverso"], ["insomnia", "Insônia", "Sono", "aumento", "adverso"],
    ["anxiety", "Ansiedade", "Ansiedade", "aumento", "adverso"], ["tachycardia", "Taquicardia", "Cardiovascular", "aumento", "adverso"],
    ["blood-pressure", "Elevação da pressão arterial", "Cardiovascular", "aumento", "adverso"], ["headache", "Cefaleia", "Dor", "aumento", "adverso"],
    ["nausea", "Náusea", "Gastrointestinal", "aumento", "adverso"], ["psychotic-manic", "Sintomas psicóticos / maniformes", "Comportamento", "aumento", "adverso", { evidence: "Advertência de bula; presença deve ser avaliada clinicamente, sem pressupor ocorrência." }],
    ["reinforcement-in", "Efeitos reforçadores pela via intranasal", "Recompensa", "aumento", "experimental", { routes: ["Intranasal"], sourceIds: ["mph-intranasal-2003"], routeContext: "Experimento intranasal humano, amostra pequena e selecionada.", doseRelation: "Relação dose–efeito observada no protocolo; não é modelo pessoal nem conversão da dose oral.", limitations: "Via fora da prescrição não diagnostica, sozinha, transtorno por uso; não transferir PK oral." }],
  ]),
  monograph({ id: "venlafaxina", name: "Venlafaxina XR", aliases: ["venlafaxina", "venlafaxina xr", "venlafaxina er", "venlafaxine", "venlafaxine hydrochloride", "cloridrato de venlafaxina", "efexor", "effexor", "effexor xr"], drugClass: "Inibidor de recaptação de serotonina e noradrenalina",
    mechanism: "Venlafaxina e metabólito ativo inibem recaptação monoaminérgica; resposta clínica depende de adaptação longitudinal.", routeContext: "Uso oral XR; não transferir absorção para IR ou apresentação manipulada.", sourceIds: ["venlafaxine-label"] }, [
    ["antidepressant", "Resposta antidepressiva", "Humor", "melhora", "terapêutico", { temporal: "Resposta avaliada longitudinalmente; não equivale à concentração após uma tomada.", sourceIds: ["venlafaxine-label", "venlafaxine-net-2019"], doseRelation: "Ocupação de NET varia com exposição; não há chave universal de mudança de mecanismo em uma dose fixa." }],
    ["anxiolysis", "Redução de sintomas ansiosos", "Ansiedade", "redução", "terapêutico", { temporal: "Desfecho de tratamento; não quantificado como ansiólise aguda por dose." }],
    ["nausea", "Náusea", "Gastrointestinal", "aumento", "adverso"], ["appetite", "Redução do apetite", "Apetite", "redução", "adverso"],
    ["insomnia", "Insônia", "Sono", "aumento", "adverso"], ["somnolence", "Sonolência", "Sono", "aumento", "adverso"],
    ["sexual", "Disfunção sexual", "Sexual", "aumento", "adverso"], ["sweating", "Sudorese", "Autonômico", "aumento", "adverso"],
    ["blood-pressure", "Elevação da pressão arterial", "Cardiovascular", "aumento", "adverso", { doseRelation: "Bula descreve relação com dose; magnitude pessoal permanece desconhecida." }],
    ["hyponatremia", "Hiponatremia", "Hidroeletrolítico", "aumento", "adverso"], ["bleeding", "Sangramento", "Hemostasia", "aumento", "adverso"],
    ["activation", "Ativação maniforme", "Humor", "aumento", "adverso"],
    ["discontinuation", "Sintomas de descontinuação", "Retirada", "aumento", "retirada", { temporal: "Após alteração/interrupção do tratamento; não é simples fim da curva plasmática diária." }],
    ["serotonin", "Toxicidade serotoninérgica em coexposição", "Serotoninérgico", "aumento", "adverso", { limitations: "Advertência não implica síndrome presente; avaliar conjunto de sinais, temporalidade e outras causas." }],
  ]),
];

const normalize = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR").replace(/\s+/g, " ");
/** Exact ingredient aliases only. A combination name is never silently reduced to one ingredient. */
export function curatedMonographFor(subject: { name: string; generic?: string; synonyms?: string[]; library_slug?: string | null }): CuratedMonograph | undefined {
  const linked = subject.library_slug ? CURATED_MONOGRAPHS.find(m => m.id === normalize(subject.library_slug!)) : undefined;
  if (linked) return linked;
  const aliases = [subject.name ?? "", subject.generic ?? "", ...(subject.synonyms ?? [])].filter(v => typeof v === "string").map(normalize).filter(Boolean);
  const matches = CURATED_MONOGRAPHS.filter(m => m.aliases.some(alias => aliases.includes(normalize(alias))));
  return matches.length === 1 ? matches[0] : undefined;
}

/** Read-only fallback. An explicit personal array, including [], is authoritative. */
export function supplementCuratedEffects(substance: Substance): Substance {
  if (substance.demo || substance.archived || substance.qualitativeEffects !== undefined) return substance;
  const monograph = curatedMonographFor(substance);
  return monograph ? { ...substance, qualitativeEffects: structuredClone(monograph.effects), qualitativeEffectOrigin: "referencia_embutida" } : substance;
}

export interface CuratedInteraction {
  id: string; participants: CuratedSubstanceId[]; title: string; severity: Severity;
  evidenceQuality: string; evidenceSummary: string; mechanism: string; doseRelation: string; timeRelation: string;
  routeFormulationRelation: string; benefits: string; harms: string; cardiovascular: string; respiratory: string;
  neurological: string; limitations: string; sourceIds: string[];
}
type RuleInput = Pick<CuratedInteraction, "participants" | "severity" | "evidenceQuality" | "evidenceSummary" | "sourceIds"> & Partial<CuratedInteraction>;
const NO_MODEL = "Não há função quantitativa de dose, tolerância ou intervalo para este par. Dose real e via devem permanecer explícitas.";
const NO_INTERVAL = "Avaliar horários e janelas PK e de efeito separadamente. Ausência de sobreposição modelada não define intervalo seguro; persistência é específica do desfecho.";
function interaction(input: RuleInput): CuratedInteraction {
  const names = input.participants.map(id => CURATED_MONOGRAPHS.find(m => m.id === id)!.name);
  return {
    id: input.participants.slice().sort().join("+"), title: names.join(" + "), mechanism: "Mecanismo específico não estabelecido nas fontes selecionadas.",
    doseRelation: NO_MODEL, timeRelation: NO_INTERVAL,
    routeFormulationRelation: "Aplicabilidade limitada às vias e apresentações efetivamente estudadas; outras vias não herdam parâmetros quantitativos.",
    benefits: "Benefício específico da combinação não estabelecido neste pacote.", harms: "Magnitude adicional e probabilidade individual não quantificadas.",
    cardiovascular: "", respiratory: "", neurological: "", limitations: "Cobertura bibliográfica selecionada, não revisão sistemática exaustiva. Sem evidência identificada não significa ausência de interação.",
    ...input,
  };
}

/** All 15 distinct pairs of the six covered ingredients. Gaps are records, never invented risk estimates. */
export const CURATED_INTERACTIONS: CuratedInteraction[] = [
  interaction({ participants: ["clonazepam", "clonidina"], severity: "atencao", evidenceQuality: "teórica ou mecanística", sourceIds: ["clonidine-label", "clonazepam-label"],
    evidenceSummary: "Bula de clonidina adverte potencialização por sedativos; aplicação ao par é inferência de classe.", mechanism: "Depressão central pode coexistir; clonidina reduz o efluxo simpático.", harms: "Sedação, tontura e prejuízo funcional; magnitude específica desconhecida.", cardiovascular: "Avaliar pressão e frequência medidas, especialmente sintomas ortostáticos." }),
  interaction({ participants: ["clonazepam", "cocaina"], severity: "evidencia_insuficiente", evidenceQuality: "muito limitada", sourceIds: ["cocaine-clonazepam-rats-2020", "clonazepam-label", "cocaine-label"],
    evidenceSummary: "Estudo específico encontrado é em ratos e descreve sono REM e comportamento de retirada.", mechanism: "GABA-A e estimulação monoaminérgica coexistem; nenhum antagonismo clínico completo foi demonstrado.", neurological: "Menor ansiedade percebida não demonstra restauração de coordenação ou sono.", limitations: "Dados animais não estimam resposta humana. Não confundir este par com protocolos de benzodiazepínico monitorado em urgência." }),
  interaction({ participants: ["clonazepam", "metadona"], severity: "grave", evidenceQuality: "alta", sourceIds: ["methadone-interactions-medsafe", "clonazepam-label"],
    evidenceSummary: "Advertência regulatória explícita para opioides com benzodiazepínicos; clonazepam consta na comunicação sobre metadona.", mechanism: "Depressão do SNC e da respiração por mecanismos distintos.", harms: "Sedação profunda, depressão respiratória e coma são desfechos documentados para a associação de classes.", respiratory: "Tolerância relatada ou ausência de sedação intensa não quantifica proteção respiratória.",
    timeRelation: "A persistência de metadona pode exceder a analgesia percebida; horários diferentes não eliminam coexposição. Sobreposição respiratória não é calculada a partir do Tmax." }),
  interaction({ participants: ["clonazepam", "metilfenidato"], severity: "evidencia_insuficiente", evidenceQuality: "não identificada", sourceIds: ["clonazepam-label", "methylphenidate-label"],
    evidenceSummary: "Não foi identificada nestas fontes caracterização quantitativa direta do par.", mechanism: "Efeitos em vigília podem ter direções diferentes; isso não representa neutralização.", neurological: "Alerta percebido não mede recuperação de memória ou coordenação." }),
  interaction({ participants: ["clonazepam", "venlafaxina"], severity: "evidencia_insuficiente", evidenceQuality: "não identificada", sourceIds: ["clonazepam-label", "venlafaxine-label"],
    evidenceSummary: "As bulas descrevem efeitos individuais; não identificam magnitude específica da interação neste par.", mechanism: "Ansiólise e efeitos sobre vigília podem coexistir, com respostas individuais diferentes.", limitations: "Estudos de sertralina + clonazepam não foram transferidos para venlafaxina + clonazepam. Não se afirma alteração de depuração sem estudo específico." }),
  interaction({ participants: ["clonidina", "cocaina"], severity: "evidencia_insuficiente", evidenceQuality: "muito limitada", sourceIds: ["clonidine-craving-2011", "clonidine-label", "cocaine-label"],
    evidenceSummary: "O experimento humano avaliou fissura evocada por pistas/estresse, sem desafio concomitante de cocaína.", benefits: "Sinal limitado de redução de fissura ligada a estresse; não é benefício estabelecido da coadministração.", mechanism: "Efeitos simpáticos de direções distintas não estabelecem proteção contra isquemia ou arritmia.", cardiovascular: "Uma pressão menor não exclui outros mecanismos de cardiotoxicidade.", limitations: "Não usar o estudo de fissura como evidência de antagonismo de intoxicação ou como cálculo de intervalo." }),
  interaction({ participants: ["clonidina", "metadona"], severity: "atencao", evidenceQuality: "teórica ou mecanística", sourceIds: ["clonidine-label", "methadone-interactions-medsafe"],
    evidenceSummary: "Advertências de depressão central/hemodinâmica fundamentam cautela por classe; efeito exato do par não quantificado.", mechanism: "Sedação e redução de pressão podem se sobrepor.", cardiovascular: "Hipotensão e sintomas ortostáticos dependem do contexto.", respiratory: "Clonidina não é antagonista opioide e não demonstra proteção respiratória." }),
  interaction({ participants: ["clonidina", "metilfenidato"], severity: "atencao", evidenceQuality: "moderada", sourceIds: ["clonidine-mph-2008", "clonidine-mph-efficacy-2008"],
    evidenceSummary: "Ensaio pediátrico não sugeriu interação cardiovascular específica; bradicardia e sonolência associaram-se à clonidina.", benefits: "Combinação foi estudada em TDAH; benefício depende dos desfechos e da população.", mechanism: "Ações distintas sobre circuitos adrenérgicos; avaliação dos efeitos individuais permanece necessária.", cardiovascular: "O resultado do ensaio não comprova compensação entre redução e aumento de pressão/frequência.", routeFormulationRelation: "Evidência de esquemas orais estudados; não abrange metilfenidato intranasal." }),
  interaction({ participants: ["clonidina", "venlafaxina"], severity: "evidencia_insuficiente", evidenceQuality: "teórica ou mecanística", sourceIds: ["clonidine-label", "venlafaxine-label"],
    evidenceSummary: "Direções pressóricas diferentes são plausíveis; não foi identificado estudo direto suficiente do par.", mechanism: "Redução simpática central e inibição de recaptação noradrenérgica não permitem prever o saldo pressórico.", limitations: "A interação descrita entre clonidina e tricíclicos não foi transposta como prova para venlafaxina." }),
  interaction({ participants: ["cocaina", "metadona"], severity: "atencao", evidenceQuality: "teórica ou mecanística", sourceIds: ["methadone-label", "cocaine-label", "cocaine-venlafaxine-methadone-2003"],
    evidenceSummary: "As fontes descrevem riscos cardíacos distintos; experimento com cocaína incluiu manutenção com metadona.", mechanism: "Efeitos eletrofisiológicos, autonômicos e opioides coexistem; magnitude adicional específica não calculada.", cardiovascular: "Considerar QT, condução, ritmo e contexto clínico; nenhuma mudança de QTc é inferida da dose.", respiratory: "Estimulação percebida não exclui depressão respiratória opioide.", limitations: "Não se inferiu sinergia quantitativa nem proteção a partir do pequeno protocolo laboratorial." }),
  interaction({ participants: ["cocaina", "metilfenidato"], severity: "atencao", evidenceQuality: "baixa", sourceIds: ["cocaine-mph-2005", "cocaine-mph-2006"],
    evidenceSummary: "Experimentos pequenos divergem na resposta cardiovascular; redução de efeitos subjetivos positivos não significou segurança universal.", mechanism: "Sobreposição de ações monoaminérgicas, com relação não linear entre percepção e medidas cardiovasculares.", cardiovascular: "Um protocolo encontrou aumento da resposta cardiovascular; outro não encontrou alteração clinicamente significativa.", doseRelation: "As doses foram experimentais e selecionadas; não há multiplicador de intensidade ou regra de redosagem aplicável ao usuário.", routeFormulationRelation: "Metilfenidato oral, inclusive sustentado, e cocaína intravenosa. Não extrapolar para comprimido intranasal ou pó não padronizado." }),
  interaction({ participants: ["cocaina", "venlafaxina"], severity: "evidencia_insuficiente", evidenceQuality: "baixa", sourceIds: ["cocaine-venlafaxine-methadone-2003"],
    evidenceSummary: "No pequeno protocolo, venlafaxina reduziu modestamente efeitos subjetivos, sem mudança da resposta cardiovascular ou escolha de cocaína.", mechanism: "Convergência monoaminérgica não determina automaticamente amplificação clínica.", benefits: "Não houve evidência de redução do reforço comportamental no protocolo.", routeFormulationRelation: "Cocaína fumada e venlafaxina em regime experimental; não representa cocaína intranasal de composição desconhecida.", limitations: "Ausência de amplificação no estudo não prova ausência de eventos raros ou em outros regimes." }),
  interaction({ participants: ["metadona", "metilfenidato"], severity: "evidencia_insuficiente", evidenceQuality: "baixa", sourceIds: ["methadone-mph-2006", "methadone-interactions-medsafe"],
    evidenceSummary: "Ensaio em adultos em manutenção avaliou tratamento de TDAH; não caracterizou interação PK ou segurança respiratória por dose.", benefits: "Metilfenidato sustentado não mostrou vantagem clara sobre placebo nesse ensaio.", mechanism: "Aumento de vigília e agonismo opioide podem coexistir.", respiratory: "Sentir-se desperto não permite excluir depressão respiratória.", routeFormulationRelation: "Metilfenidato oral sustentado; não extrapolar para IR intranasal." }),
  interaction({ participants: ["metadona", "venlafaxina"], severity: "grave", evidenceQuality: "moderada", sourceIds: ["methadone-label", "opioid-transporters-2018", "venlafaxine-label"],
    evidenceSummary: "A bula de metadona adverte sobre síndrome serotoninérgica com SNRIs; ensaio in vitro sustenta mecanismo transportador da metadona.", mechanism: "Convergência serotoninérgica possível; experimento molecular não estima incidência clínica.", harms: "Toxicidade serotoninérgica é possibilidade documentada para a associação de classes.", neurological: "Interpretar conjunto de sinais e temporalidade, sem diagnosticar por um sintoma isolado.", limitations: "Gravidade da consequência potencial não é probabilidade pessoal. Não foi suposta inibição de metabolismo de metadona pela venlafaxina." }),
  interaction({ participants: ["metilfenidato", "venlafaxina"], severity: "evidencia_insuficiente", evidenceQuality: "muito limitada", sourceIds: ["mph-venlafaxine-label", "methylphenidate-label", "venlafaxine-label"],
    evidenceSummary: "Rotulagem registra caso de síndrome semelhante à neuroléptica maligna após introdução de venlafaxina durante metilfenidato; causalidade incerta.", mechanism: "Convergência catecolaminérgica plausível; caso não demonstra sinergia quantitativa ou alteração PK.", cardiovascular: "Avaliar medidas reais de pressão/frequência; não somar valores esperados de bula.", limitations: "O relato pode refletir interação, cada fármaco ou outra causa. Não foi reclassificado como síndrome serotoninérgica comprovada." }),
  interaction({ participants: ["cocaina", "metadona", "venlafaxina"], severity: "evidencia_insuficiente", evidenceQuality: "baixa", sourceIds: ["cocaine-venlafaxine-methadone-2003"],
    evidenceSummary: "Trio explicitamente presente no subgrupo em manutenção com metadona do experimento com venlafaxina e cocaína fumada.", mechanism: "O protocolo permite contextualizar a tríade; não deriva seu efeito de uma soma de pares.", limitations: "Amostra e condições limitadas; não neutraliza as advertências dos pares. Não gera regras para outros trios automaticamente.", routeFormulationRelation: "Metadona de manutenção, venlafaxina experimental e cocaína fumada; outras vias/regimes permanecem sem quantificação." }),
  interaction({ participants: ["metadona", "clonazepam", "clonidina"], severity: "evidencia_insuficiente", evidenceQuality: "teórica ou mecanística", sourceIds: ["methadone-interactions-medsafe", "clonazepam-label", "clonidine-label"],
    evidenceSummary: "Regra explícita de extrapolação mecanística. Advertências regulatórias de opioide + benzodiazepínico e de clonidina com sedativos sustentam contexto, mas não constituem ensaio desta tríade.",
    mechanism: "Agonismo opioide mu, modulação GABA-A e redução simpática por alfa-2 podem coexistir nos domínios respiratório, de vigília e autonômico.",
    harms: "Considerar sedação, prejuízo funcional, hipotensão/bradicardia e a advertência respiratória do par metadona–clonazepam. O acréscimo atribuível ao trio não foi quantificado.",
    cardiovascular: "Avaliar medidas e sintomas de hipotensão/bradicardia; nenhuma soma de alterações pressóricas é presumida.",
    respiratory: "Clonidina não neutraliza depressão respiratória opioide; a regra do trio não recalcula nem reduz a gravidade documentada do par.",
    timeRelation: "Confrontar cada horário, persistência de metadona e clonazepam, e resposta autonômica à clonidina. Meia-vida não determina uma janela respiratória nem um intervalo seguro.",
    limitations: "Não foi identificado estudo direto suficiente desta tríade nas fontes selecionadas. Evidência insuficiente do trio não significa ausência de consequências graves já documentadas para um de seus pares." }),
];
