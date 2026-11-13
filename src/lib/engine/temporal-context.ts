/**
 * Contexto clínico de coexposições para a timeline.
 * Não calcula intensidade subjetiva, "probabilidade de sentir", cocaetileno
 * individual, concentração ou gravidade numérica sem dados observados.
 * Constitui camada de evidências sobreposta ao motor de regras aprovado.
 */
import type { AssessmentResult } from "@/lib/engine/interactions";
import { normalize } from "@/lib/domain";
export interface EvidenceContext {
  key:string;
  title:string;
  certainty:"documentada"|"contexto_inferido";
  summary:string;
  effects:string[];
  limitations:string;
  sources:{title:string;url:string}[];
}
const COCAETHYLENE_SOURCE = "https://pmc.ncbi.nlm.nih.gov/articles/PMC10935323/";
const METHADONE_SOURCE = "https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=f0366917-f745-4b01-a662-a98a7d80b4a0";
const matches=(n:string,pattern:RegExp)=>pattern.test(normalize(n));
const hasCocaine=(n:string)=>matches(n,/cocain/);
const hasAlcohol=(n:string)=>matches(n,/alcool|alcohol|ethanol|etanol/);
const hasMethadone=(n:string)=>matches(n,/metadon|methadon/);
const hasBenzo=(n:string)=>matches(n,/clonazepam|diazepam|alprazolam|lorazepam|benzodiazep/);
const distinctNames=(result:AssessmentResult)=>[...new Set(result.participants.map(x=>x.substance.name))];
export function evidenceContextsAt(result:AssessmentResult):EvidenceContext[] {
  const names=distinctNames(result);
  const relevant = (check:(n:string)=>boolean)=> result.participants.filter(p=>check(p.substance.name));
  const cocaine=relevant(hasCocaine), alcohol=relevant(hasAlcohol), methadone=relevant(hasMethadone), benzo=relevant(hasBenzo);
  const contexts:EvidenceContext[]=[];
  const time=(p:typeof cocaine[number])=>Date.parse(p.log.at);
  if(cocaine.length && alcohol.length) {
    const gap=Math.min(...cocaine.flatMap(c=>alcohol.map(a=>Math.abs(time(c)-time(a)))));
    const proximity=gap<=6*3_600_000;
    contexts.push({
      key:"cocaine-ethanol",title:"Cocaína + etanol: cocaetileno e risco cardiovascular",
      certainty:"documentada",
      summary:proximity
        ?"A administração próxima de cocaína e etanol pode favorecer a transesterificação hepática da cocaína em cocaetileno, um metabólito farmacologicamente ativo; a exposição individual ao metabólito não foi medida."
        :"Há histórico de ambas as substâncias, mas o intervalo registrado não permite concluir formação relevante de cocaetileno. Avaliar tempos e exposição residual.",
      effects:proximity
        ?["Possíveis taquicardia, elevação da demanda miocárdica, palpitações e arritmias.","Euforia ou desinibição podem ocorrer, mas são variáveis e não constituem benefício ou segurança previsível."]
        :["Sobreposição farmacológica e formação de metabólito não determinadas."],
      limitations:"A janela de triagem temporal não é um modelo cinético validado. Pureza, dose absorvida, etanol sanguíneo e quantidade de cocaetileno são desconhecidos. O perfil subjetivo não pode ser previsto.",
      sources:[{title:"Revisão sistemática de risco cardiovascular (2024)",url:COCAETHYLENE_SOURCE}],
    });
  }
  if(methadone.length && (alcohol.length||benzo.length)) {
    contexts.push({
      key:"methadone-depressants",title:"Metadona + depressores do SNC: depressão respiratória",
      certainty:"documentada",
      summary:"A coexposição de metadona com álcool e/ou benzodiazepínicos pode produzir depressão do SNC e da ventilação, mesmo que um estimulante presente provoque sensação de alerta. A depressão respiratória pela metadona pode ser mais tardia e prolongada que a analgesia.",
      effects:["Sonolência, alteração do julgamento, ataxia, amnésia, hipotensão, hipoventilação e perda de consciência são possibilidades clínicas.","A ausência de sonolência não descarta comprometimento respiratório."],
      limitations:"Não é possível inferir intensidade ou duração individual sem avaliação clínica. A classificação de gravidade provém de fontes e regras; não de soma de porcentagens PK/PD.",
      sources:[{title:"DailyMed — Methadone tablets, interações com benzodiazepínicos/álcool",url:METHADONE_SOURCE}],
    });
  }
  if(benzo.length && alcohol.length)contexts.push({
    key:"benzo-ethanol",title:"Benzodiazepínico + etanol: efeitos depressores aditivos",
    certainty:"documentada",
    summary:"Associação farmacodinâmica depressora do sistema nervoso central. Maior possibilidade de sedação, prejuízo motor e cognitivo, amnésia e depressão respiratória.",
    effects:["Desinibição e relaxamento podem ser subjetivamente percebidos, mas coexistem com riscos de perda do controle motor, amnésia e depressão respiratória."],
    limitations:"Sem previsão quantitativa individual por fase do gráfico. Tolerância não anula o risco.",
    sources:[{title:"Bula regulatória: metadona e depressores do SNC",url:METHADONE_SOURCE}],
  });
  if(cocaine.length && methadone.length)contexts.push({
    key:"cocaine-methadone",title:"Cocaína + metadona: estímulo não neutraliza toxicidade opioide",
    certainty:"contexto_inferido",
    summary:"A cocaína pode aumentar estimulação simpática e demanda cardiovascular enquanto a metadona mantém efeitos opioides, inclusive risco de depressão ventilatória e alteração de repolarização cardíaca.",
    effects:["Taquicardia, ansiedade, alterações perceptivas ou aparente vigília podem coexistir com sedação e comprometimento respiratório."],
    limitations:"Síntese mecanística; não implica interação PK específica nem permite previsão de euforia, dissociação, QTc ou risco absoluto.",
    sources:[
      {title:"DailyMed — metadona",url:METHADONE_SOURCE},
      {title:"Revisão sistemática sobre cocaína e etanol",url:COCAETHYLENE_SOURCE},
    ],
  });
  if(cocaine.length && alcohol.length && methadone.length && benzo.length)contexts.push({
    key:"four-agent-context",title:"Coexposição complexa: múltiplos sistemas sem neutralização",
    certainty:"contexto_inferido",
    summary:"Neste intervalo constam cocaína, álcool, metadona e benzodiazepínico. O conjunto reúne pelo menos dois mecanismos documentados de risco: efeitos cardiovasculares da cocaína/etanol e depressão do SNC/respiração pelos depressores. Não foi estabelecida uma regra quantitativa específica para os quatro agentes.",
    effects:["Possíveis alteração de percepção, euforia/desinibição, sedação, amnésia, instabilidade cardiovascular e depressão respiratória. São manifestações possíveis, não previsão do que o paciente sentirá."],
    limitations:"Não combinar automaticamente gravidades por pares. O gráfico não representa concentração cerebral, pureza ou resposta observada; não derivar probabilidade individual de efeitos.",
    sources:[{title:"Revisão sobre cocaetileno",url:COCAETHYLENE_SOURCE},{title:"Metadona — advertências",url:METHADONE_SOURCE}],
  });
  void names;
  return contexts;
}
