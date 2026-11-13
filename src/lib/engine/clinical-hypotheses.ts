/**
 * Clinical interpretation heuristics. Associations require a *recorded* symptom
 * or observation; exposure alone must never produce a diagnosis or prediction.
 */
export interface ClinicalExposure { id:string; at:string; name:string; dose?:string; route?:string }
export interface ClinicalObservation {
  id:string; at:string; origin:string; text:string;
  anxiety?:number|null; energy?:number|null; sleepHours?:number|null;
  sleepQuality?:number|null; sleepLatencyMin?:number|null;
}
export interface ClinicalHypothesis {
  key:string; title:string; observed:string; exposure:string;
  explanation:string; uncertainty:string; system:"sono"|"ansiedade"|"sedação";
  confidence:"associação temporal — não causal";
  sourceIds:string[]; observedId:string;
}
const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const STIMULANTS=/cocain|cocaine|anfetamin|metilfenidat|modafinil|cafein|nicotin|metanfetamin|lisdexanfetamin/;
const CNS_DEPRESSANTS=/metadon|methadon|clonazepam|diazepam|lorazepam|alprazolam|alcool|etanol|ethanol|morfina|oxicodon|opioid|clonidina|zolpidem/;
const valid=(s:string)=>Number.isFinite(Date.parse(s));
const minGap=(a:number,b:number)=>Math.round((a-b)/60_000);
const timeText=(n:number)=>n>=60?(n/60).toFixed(1)+" h":n+" min";
export function evaluateClinicalHypotheses(exposures:ClinicalExposure[], observations:ClinicalObservation[]):ClinicalHypothesis[] {
  const out:ClinicalHypothesis[]=[];
  for(const o of observations){
    if(!valid(o.at))continue;
    const t=Date.parse(o.at);
    const prior=(hours:number,reg:RegExp)=>exposures.filter(e=>valid(e.at) &&
      Date.parse(e.at)<=t && Date.parse(e.at)>=t-hours*3_600_000 && reg.test(normalize(e.name)));
    const sleepNoted=(o.sleepHours!=null&&o.sleepHours<6) ||
      (o.sleepQuality!=null&&o.sleepQuality<=35) ||
      (o.sleepLatencyMin!=null&&o.sleepLatencyMin>=60) ||
      /ins[oô]ni|nao dorm|sem sono|dormi mal|dificuldade.*dorm/i.test(normalize(o.text));
    if(sleepNoted){
      const matches=prior(24,STIMULANTS);
      if(matches.length){
        const last=Math.min(...matches.map(e=>minGap(t,Date.parse(e.at))));
        out.push({
          key:"sleep-"+o.id,title:"Sono prejudicado após exposição estimulante: hipótese temporal",
          observed:[o.sleepHours!=null?"Sono relatado: "+o.sleepHours+" h":"",o.sleepLatencyMin!=null?"Latência relatada: "+o.sleepLatencyMin+" min":"",o.sleepQuality!=null?"Qualidade do sono: "+o.sleepQuality+"/100":"",o.text].filter(Boolean).join(" · "),
          exposure:matches.map(e=>e.name+(e.dose?" "+e.dose:"")).join(" + ")+" — última administração "+timeText(last)+" antes da observação",
          explanation:"Ativação simpática e vigília podem contribuir para latência de sono e dificuldade de dormir, de modo dependente da substância, dose, horário e pessoa. A temporalidade é compatível, mas não constitui comprovação.",
          uncertainty:"Sem registro prévio de padrão de sono, estresse, outros agentes, cronotipo e ambiente; janela de 24 h usada apenas para buscar precedência, não para estimar exposição circulante.",
          system:"sono",confidence:"associação temporal — não causal",sourceIds:matches.map(e=>e.id),observedId:o.id,
        });
      }
    }
    const anxietyNoted=(o.anxiety!=null&&o.anxiety>=70) || /ansiedade|panico|palpitac|agita[cç]/i.test(normalize(o.text));
    if(anxietyNoted){
      const matches=prior(12,STIMULANTS);
      if(matches.length){
        out.push({
          key:"anxiety-"+o.id,title:"Ansiedade/agitação próxima a exposição estimulante",
          observed:("Ansiedade relatada: "+(o.anxiety==null?"texto livre":o.anxiety+"/100"))+(o.text?" · "+o.text:""),
          exposure:matches.map(e=>e.name).join(" + "),
          explanation:"Sintomas autonômicos e ansiedade podem ocorrer com agentes estimulantes; é necessário distinguir condições preexistentes, privação do sono, fatores psicológicos e outras substâncias.",
          uncertainty:"A janela observacional não substitui dosagem, avaliação clínica nem prova causalidade. Palpitações persistentes, dor torácica ou sinais graves exigem avaliação clínica.",
          system:"ansiedade",confidence:"associação temporal — não causal",sourceIds:matches.map(e=>e.id),observedId:o.id,
        });
      }
    }
    const sedationNoted=(o.energy!=null&&o.energy<=25) ||
      /sonolenc|sedac|nao consigo acord|lento|muito cansad|apag/i.test(normalize(o.text));
    if(sedationNoted){
      const matches=prior(24,CNS_DEPRESSANTS);
      if(matches.length){
        out.push({
          key:"sedation-"+o.id,title:"Sonolência/baixa energia próxima a depressores do SNC",
          observed:o.energy==null?o.text:"Energia autorrelatada: "+o.energy+"/100"+(o.text?" · "+o.text:""),
          exposure:matches.map(e=>e.name).join(" + "),
          explanation:"Efeitos farmacodinâmicos depressores podem contribuir para sedação, prejuízo cognitivo e psicomotor. Opioides em conjunto com álcool/benzodiazepínicos têm risco de hipoventilação mesmo sem sonolência percebida.",
          uncertainty:"Fadiga, sono insuficiente, doença e tolerância confundem esta associação. A intensidade do relato não estima a segurança respiratória; respiração lenta ou dificuldade para despertar é emergência.",
          system:"sedação",confidence:"associação temporal — não causal",sourceIds:matches.map(e=>e.id),observedId:o.id,
        });
      }
    }
  }
  return out.sort((a,b)=>a.key.localeCompare(b.key));
}
