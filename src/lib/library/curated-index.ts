/**
 * Índice inicial local, versionado no código: NÃO é uma monografia farmacológica,
 * NÃO contém parâmetros PK/PD supostos e NÃO possui validação clínica.
 * Fichas detalhadas existentes são incorporadas preservando suas fontes.
 * A biblioteca PostgreSQL global continua sendo a fonte preferencial quando populada.
 */
import { buildReferenceSubstances } from "@/lib/pharma/catalog-seeds";
import type { Substance } from "@/lib/pharma/types";

export interface CuratedEntry {
  slug: string;
  name: string;
  generic: string;
  drugClass: string;
  categories: string[];
  synonyms: string[];
  summary: string;
  sourceUrls: string[];
  kind: "perfil_referencia" | "indice_nominal";
  seed: Substance | null;
}
const slugify = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Nomes conhecidos para pesquisa; a pertença à categoria também requer revisão. */
const GROUPS: Array<[string, string, string]> = [
  ["Antidepressivos", "ISRS", "Fluoxetina|Sertralina|Paroxetina|Fluvoxamina|Citalopram|Escitalopram"],
  ["Antidepressivos", "IRSN", "Venlafaxina|Desvenlafaxina|Duloxetina|Levomilnaciprano|Milnaciprano"],
  ["Antidepressivos", "Tricíclicos e relacionados", "Amitriptilina|Nortriptilina|Imipramina|Clomipramina|Desipramina|Doxepina|Maprotilina"],
  ["Antidepressivos", "IMAO e reversíveis", "Fenelzina|Tranilcipromina|Isocarboxazida|Moclobemida|Selegilina"],
  ["Antidepressivos", "Outros antidepressivos", "Bupropiona|Mirtazapina|Trazodona|Nefazodona|Agomelatina|Vortioxetina|Vilazodona|Reboxetina|Tianeptina"],
  ["Antipsicóticos", "Primeira geração", "Haloperidol|Clorpromazina|Levomepromazina|Flufenazina|Perfenazina|Pimozida|Tioridazina|Zuclopentixol"],
  ["Antipsicóticos", "Segunda geração e relacionados", "Risperidona|Paliperidona|Olanzapina|Quetiapina|Clozapina|Ziprasidona|Aripiprazol|Brexpiprazol|Cariprazina|Lurasidona|Asenapina|Amissulprida|Sulpirida|Lumateperona"],
  ["Ansiolíticos e hipnóticos", "Benzodiazepínicos", "Diazepam|Lorazepam|Alprazolam|Midazolam|Bromazepam|Oxazepam|Temazepam|Clordiazepóxido|Triazolam|Flunitrazepam|Clobazam|Nitrazepam"],
  ["Ansiolíticos e hipnóticos", "Hipnóticos e outros", "Zolpidem|Zopiclona|Eszopiclona|Zaleplona|Ramelteona|Suvorexanto|Lemborexanto|Buspirona|Hidroxizina|Melatonina"],
  ["Estabilizadores e anticonvulsivantes", "Estabilizadores e anticonvulsivantes", "Lítio|Lamotrigina|Valproato|Ácido valproico|Carbamazepina|Oxcarbazepina|Topiramato|Gabapentina|Pregabalina|Levetiracetam|Lacosamida|Fenitoína"],
  ["Psicoestimulantes", "Estimulantes terapêuticos", "Metilfenidato|Dexmetilfenidato|Lisdexanfetamina|Dextroanfetamina|Anfetamina|Modafinila|Armodafinila|Atomoxetina|Guanfacina"],
  ["Opioides", "Analgésicos opioides e tratamentos", "Morfina|Codeína|Oxicodona|Hidrocodona|Hidromorfona|Fentanil|Sufentanil|Remifentanil|Tramadol|Tapentadol|Buprenorfina|Metadona|Naloxona|Naltrexona"],
  ["Cardiovasculares", "Adrenérgicos, betabloqueadores e outros", "Propranolol|Metoprolol|Atenolol|Carvedilol|Nebivolol|Amlodipino|Nifedipino|Losartana|Valsartana|Captopril|Enalapril|Prazosina|Doxazosina|Hidralazina"],
  ["Anticolinérgicos e antiparkinsonianos", "Anticolinérgicos e dopaminérgicos", "Biperideno|Trihexifenidil|Benztropina|Atropina|Escopolamina|Pramipexol|Ropinirol|Levodopa|Amantadina"],
  ["Anti-histamínicos", "Anti-histamínicos", "Difenidramina|Prometazina|Doxilamina|Cetirizina|Loratadina|Fexofenadina|Cipro-heptadina"],
  ["Anestésicos e dissociativos", "Anestésicos e dissociativos", "Cetamina|Escetamina|Óxido nitroso|Propofol|Lidocaína|Bupivacaína|Dextrometorfano|Fenciclidina"],
  ["Substâncias psicoativas", "Psicodélicos clássicos", "LSD|Psilocibina|Psilocina|Mescalina|DMT|5-MeO-DMT|2C-B"],
  ["Substâncias psicoativas", "Entactógenos e estimulantes não médicos", "MDMA|MDA|MDEA|Metanfetamina|Catinona|Mefedrona|Metilona|Alfa-PVP"],
  ["Substâncias psicoativas", "Canabinoides", "Delta-9-THC|CBD|CBN|THCV|Delta-8-THC|Canabigerol"],
  ["Substâncias psicoativas", "Depressores e outros", "GHB|GBL|1,4-butanodiol|Fenibute|Kratom|Salvinorina A|Ibogaina"],
  ["Substâncias lícitas e consumo", "Xantinas e substâncias de consumo", "Cafeína|Teofilina|Teobromina|Nicotina"],
  ["Metabólitos e compostos relacionados", "Metabólitos de interesse", "Norfluoxetina|O-desmetilvenlafaxina|Norclozapina|Desmetildiazepam|Oxazepam|Temazepam|Norfentanil|Benzoilecgonina|Cocaetileno|Desipramina"],
];

function indexOnly(name: string, category: string, drugClass: string): CuratedEntry {
  return {
    slug: slugify(name),
    name, generic: name, drugClass, categories: [category], synonyms: [],
    summary: "Entrada nominal para pesquisa. Mecanismo, PK, PD, formulações, interações e classificação precisam ser conferidos em fontes primárias; nenhum parâmetro quantitativo foi presumido.",
    sourceUrls: [], kind: "indice_nominal", seed: null,
  };
}
export function buildCuratedIndex(): CuratedEntry[] {
  const entries = new Map<string, CuratedEntry>();
  for (const [category, subClass, names] of GROUPS)
    for (const name of names.split("|")) {
      const candidate = indexOnly(name, category, subClass);
      if (!entries.has(candidate.slug)) entries.set(candidate.slug, candidate);
    }
  for (const seed of buildReferenceSubstances()) {
    const name = seed.name.includes("intranasal") ? "Cocaína" : seed.name;
    const canonical = slugify(name);
    entries.set(canonical, {
      slug: canonical, name, generic: seed.generic || name,
      drugClass: seed.drugClass || "A classificar", categories: ["Ficha de referência", ...seed.tags.filter(t=>!t.includes("REVISÃO")).slice(0,2)],
      synonyms: [...new Set([name,seed.name, ...(seed.synonyms ?? [])])],
      summary: seed.mechanism ? seed.mechanism.slice(0, 350) : seed.profileNotes,
      sourceUrls: [...new Set(seed.sourceLinks)].filter(Boolean),
      kind: "perfil_referencia", seed,
    });
  }
  return [...entries.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
export const CURATED_INDEX = buildCuratedIndex();
export const curatedSearch = (entry: CuratedEntry, query: string) => {
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const haystack = norm([entry.name, entry.generic, entry.drugClass, ...entry.categories, ...entry.synonyms].join(" "));
  return norm(query.trim()).split(/\s+/).every((term) => haystack.includes(term));
};
