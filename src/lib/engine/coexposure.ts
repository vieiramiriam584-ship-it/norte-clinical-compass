// Interpretações de coexposição com bibliografia autoritativa.
// Cada interpretação é uma regra explícita (inclusive a tripla); nada é inferido somando pares.
// Não calcula concentração, gravidade numérica nem efeito subjetivo: só descreve o que a literatura
// documenta para a combinação e quais registros a ativaram. Nenhum valor de PK/PD é inventado.

export type Category = "cocaine" | "ethanol" | "opioid" | "methadone" | "benzodiazepine";

export interface CoexposureDose {
  id: string; at: string; substanceName: string; classText?: string;
  alcohol?: boolean; amount?: string; unit?: string; route?: string;
  isUnknownDose?: boolean; isDoseEstimate?: boolean;
}

export interface Reference { label: string; url?: string; kind: "regulatória" | "revisão" | "estudo" | "diretriz" }

export interface Interpretation {
  key: string; title: string; kind: "metabólica" | "farmacodinâmica" | "cardíaca" | "limite";
  statement: string; caveats: string[]; doseIds: string[]; references: Reference[];
}

const RX: Record<Category, RegExp> = {
  cocaine: /coca[ií]n|cocaine|crack|benzoilmetilecgonina/i,
  ethanol: /[aá]lcool|etanol|ethanol|alcohol|cerveja|vinho|vodka|whisk|cacha[cç]a|\bgin\b|\brum\b|tequila|\bbeer\b|\bwine\b|destilad/i,
  methadone: /metadona|methadone|dolophine|mytedom/i,
  opioid: /metadona|methadone|morfin|morphin|oxicodon|oxycodon|fentan|code[ií]n|tramadol|hero[ií]n|buprenorf|hidromorfon|hydromorphon|opioid|opi[oó]ide/i,
  benzodiazepine: /clonazepam|rivotril|klonopin|diazepam|alprazolam|lorazepam|midazolam|bromazepam|flunitrazepam|benzodiazep/i,
};

export function categoriesOf(d: CoexposureDose): Set<Category> {
  const text = `${d.substanceName} ${d.classText ?? ""}`;
  const out = new Set<Category>();
  for (const [k, rx] of Object.entries(RX) as Array<[Category, RegExp]>) if (rx.test(text)) out.add(k);
  if (d.alcohol) out.add("ethanol");
  return out;
}

const REF = {
  pennings: { label: "Pennings EJM, Leccese AP, de Wolff FA. Effects of concurrent use of alcohol and cocaine. Addiction. 2002;97(7):773–783.", url: "https://doi.org/10.1046/j.1360-0443.2002.00158.x", kind: "revisão" },
  harris: { label: "Harris DS et al. The pharmacology of cocaethylene in humans following cocaine and ethanol administration. Drug Alcohol Depend. 2003;72(2):169–182.", url: "https://doi.org/10.1016/S0376-8716(03)00200-X", kind: "estudo" },
  mccord: { label: "McCord J et al. Management of cocaine-associated chest pain and myocardial infarction. AHA Scientific Statement. Circulation. 2008;117(14):1897–1907.", url: "https://doi.org/10.1161/CIRCULATIONAHA.107.188950", kind: "diretriz" },
  fdaBenzo: { label: "FDA Drug Safety Communication (31/08/2016): advertência em tarja sobre uso de opioides com benzodiazepínicos e outros depressores do SNC.", url: "https://www.fda.gov/drugs/drug-safety-and-availability/fda-drug-safety-communication-fda-warns-about-serious-risks-and-death-when-combining-opioid-pain-or", kind: "regulatória" },
  jones: { label: "Jones CM, McAninch JK. Emergency department visits and overdose deaths from combined use of opioids and benzodiazepines. Am J Prev Med. 2015;49(4):493–501.", url: "https://doi.org/10.1016/j.amepre.2015.03.040", kind: "estudo" },
  methadoneLabel: { label: "Bula FDA de metadona (Dolophine): advertências em tarja sobre depressão respiratória com risco de vida, prolongamento do QT e uso com benzodiazepínicos/depressores do SNC.", url: "https://dailymed.nlm.nih.gov/dailymed/search.cfm?query=methadone+hydrochloride", kind: "regulatória" },
  krantz: { label: "Krantz MJ et al. QTc interval screening in methadone treatment. Ann Intern Med. 2009;150(6):387–395.", url: "https://doi.org/10.7326/0003-4819-150-6-200903170-00103", kind: "diretriz" },
} satisfies Record<string, Reference>;

export const NO_SUBJECTIVE_PREDICTION =
  "Nenhum efeito subjetivo é previsto de forma determinística: a resposta individual depende de dose real, pureza, via, tolerância, contexto, genética e condições clínicas que os registros não capturam por completo. As curvas e interpretações descrevem possibilidades documentadas, não o que a pessoa vai sentir.";

export interface CoexposureOptions { referenceTime: number; windowHours: number }

/** Exposições registradas dentro da janela de análise (escolhida pela pessoa; não é estimativa farmacocinética). */
export function dosesInWindow<T extends CoexposureDose>(doses: T[], o: CoexposureOptions): T[] {
  const from = o.referenceTime - o.windowHours * 3_600_000;
  return doses.filter((d) => { const t = Date.parse(d.at); return Number.isFinite(t) && t <= o.referenceTime && t >= from; });
}

export function interpretCoexposure(allDoses: CoexposureDose[], o: CoexposureOptions): Interpretation[] {
  const doses = dosesInWindow(allDoses, o);
  const by = new Map<Category, CoexposureDose[]>();
  for (const d of doses) for (const c of categoriesOf(d)) by.set(c, [...(by.get(c) ?? []), d]);
  const has = (c: Category) => (by.get(c)?.length ?? 0) > 0;
  const ids = (...cs: Category[]) => [...new Set(cs.flatMap((c) => (by.get(c) ?? []).map((d) => d.id)))];
  const windowNote = `Coexposição detectada dentro da janela de análise de ${o.windowHours} h escolhida por você — não é uma estimativa de concentração simultânea.`;
  const uncertain = (cs: Category[]) => cs.flatMap((c) => by.get(c) ?? []).some((d) => d.isUnknownDose || d.isDoseEstimate)
    ? ["Há doses desconhecidas ou estimadas entre os registros envolvidos; a magnitude não pode ser avaliada."] : [];
  const out: Interpretation[] = [];

  if (has("cocaine") && has("ethanol")) out.push({
    key: "cocaetileno", kind: "metabólica", title: "Formação possível de cocaetileno (cocaína + etanol)",
    statement: "Na presença simultânea de etanol, parte da cocaína pode ser transesterificada no fígado (carboxilesterase hepática) em cocaetileno, um metabólito farmacologicamente ativo associado a maior toxicidade cardiovascular do que a cocaína isolada. A formação é possível, não confirmada: depende da sobreposição real das duas substâncias no organismo.",
    caveats: [windowNote, "A quantidade formada não é calculada aqui; a literatura não permite estimá-la a partir de registros de dose.", "Os efeitos opostos (estimulante + depressor) não se neutralizam.", ...uncertain(["cocaine", "ethanol"])],
    doseIds: ids("cocaine", "ethanol"), references: [REF.pennings, REF.harris],
  });

  const depressants: Category[] = (["opioid", "ethanol", "benzodiazepine"] as Category[]).filter(has);
  if (depressants.length === 3) out.push({
    key: "depressao-respiratoria-tripla", kind: "farmacodinâmica",
    title: `Depressão respiratória e do SNC aditiva (${has("methadone") ? "metadona" : "opioide"} + álcool + benzodiazepínico)`,
    statement: "Regra explícita para as três classes juntas: opioides, benzodiazepínicos e álcool deprimem o sistema nervoso central e o controle respiratório por mecanismos distintos, e a combinação está associada a sedação profunda, depressão respiratória, coma e morte. Agências regulatórias exigem advertência em tarja para opioides usados com benzodiazepínicos ou outros depressores, incluindo álcool.",
    caveats: [windowNote, ...(has("methadone") ? ["A metadona tem meia-vida longa e variável; a depressão respiratória pode surgir ou persistir horas depois da dose, inclusive com tolerância."] : []), "Esta interpretação não é a soma de três pares: é uma regra própria documentada para a combinação.", ...uncertain(depressants)],
    doseIds: ids(...depressants), references: [REF.fdaBenzo, REF.methadoneLabel, REF.jones],
  });
  else if (depressants.length === 2 && depressants.includes("opioid")) out.push({
    key: `depressao-respiratoria-${depressants.join("-")}`, kind: "farmacodinâmica",
    title: depressants.includes("benzodiazepine") ? "Depressão respiratória aditiva (opioide + benzodiazepínico)" : "Depressão respiratória aditiva (opioide + álcool)",
    statement: "Opioides combinados com benzodiazepínicos ou com álcool aumentam o risco de sedação profunda, depressão respiratória, coma e morte, segundo advertência regulatória em tarja.",
    caveats: [windowNote, ...uncertain(depressants)], doseIds: ids(...depressants), references: [REF.fdaBenzo, REF.methadoneLabel],
  });

  if (has("cocaine")) out.push({
    key: "risco-cardiaco-cocaina", kind: "cardíaca", title: "Risco cardiovascular associado à cocaína",
    statement: "A cocaína aumenta frequência cardíaca, pressão arterial e demanda de oxigênio do miocárdio, causa vasoconstrição coronariana e efeito pró-trombótico, e bloqueia canais de sódio cardíacos; associa-se a dor torácica, infarto e arritmias, inclusive em pessoas jovens sem doença prévia.",
    caveats: [...(has("ethanol") ? ["Com etanol, o cocaetileno acrescenta toxicidade cardiovascular própria (ver acima)."] : []), ...(has("methadone") ? ["Com metadona, coexistem dois riscos de condução cardíaca; eles não são somados numericamente aqui."] : [])],
    doseIds: ids("cocaine"), references: [REF.mccord, ...(has("ethanol") ? [REF.pennings] : [])],
  });
  if (has("methadone")) out.push({
    key: "qt-metadona", kind: "cardíaca", title: "Prolongamento do intervalo QT (metadona)",
    statement: "A metadona pode prolongar o intervalo QTc e está associada a torsades de pointes, sobretudo em doses mais altas, com outros fármacos que prolongam o QT, distúrbios eletrolíticos ou doença cardíaca. Recomenda-se avaliação de risco e ECG conforme diretrizes.",
    caveats: ["O registro não contém ECG; nenhum valor de QTc é estimado."], doseIds: ids("methadone"), references: [REF.methadoneLabel, REF.krantz],
  });

  if (doses.length) out.push({
    key: "sem-previsao-subjetiva", kind: "limite", title: "Sem previsão subjetiva determinística",
    statement: NO_SUBJECTIVE_PREDICTION, caveats: [], doseIds: [], references: [],
  });
  return out;
}
