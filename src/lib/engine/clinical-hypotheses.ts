/**
 * Clinical interpretation heuristics. Associations require a *recorded* symptom
 * or observation; exposure alone must never produce a diagnosis or prediction.
 */
import { parseClinicalPreferences, type ClinicalPreferences } from "./clinical-preferences";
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
  criteria?: string;
}
const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const STIMULANTS=/cocain|cocaine|anfetamin|amphetamin|metilfenidat|methylphenidat|modafinil|cafein|caffein|nicotin|metanfetamin|lisdexanfetamin/;
const CNS_DEPRESSANTS=/metadon|methadon|clonazepam|diazepam|lorazepam|alprazolam|alcool|etanol|ethanol|morfina|oxicodon|opioid|clonidina|zolpidem/;
const valid=(s:string)=>Number.isFinite(Date.parse(s));
const minGap=(a:number,b:number)=>Math.round((a-b)/60_000);
const timeText=(n:number)=>n>=60?(n/60).toFixed(1)+" h":n+" min";
const bounded=(value:unknown,max:number):number|null=>typeof value==="number"&&Number.isFinite(value)&&value>=0&&value<=max?value:null;
/** A literal symptom mention is not positive evidence when explicitly negated. */
export function hasAffirmedClinicalMention(text:string, expression:RegExp):boolean {
  const clauses=normalize(text).split(/[.;!?\n]|\b(?:mas|porem|no entanto|e com|e sinto|e tenho)\b/);
  return clauses.some(clause=>{
    const matches=clause.matchAll(new RegExp(expression.source, expression.flags.replace(/g/g, "")+"g"));
    for(const match of matches){
      const index=match.index??0;
      const before=clause.slice(Math.max(0,index-90),index);
      const after=clause.slice(index+match[0].length,index+match[0].length+45);
      const negatedBefore=/\b(?:sem|nega|nego|negou|negando|ausencia de|nenhuma?|nao (?:tenho|tive|sinto|senti|apresento|apresentou|houve|ha|estou|estava|percebo))\b[^.;:]*$/.test(before);
      const negatedAfter=/^\s*(?:ausente|negad[ao]|nao (?:presente|observad[ao]|percebid[ao]))\b/.test(after);
      if(!negatedBefore&&!negatedAfter)return true;
    }
    return false;
  });
}

export function evaluateClinicalHypotheses(exposures:ClinicalExposure[], observations:ClinicalObservation[], preferences?:Partial<ClinicalPreferences>):ClinicalHypothesis[] {
  const criteria=parseClinicalPreferences(preferences);
  const out:ClinicalHypothesis[]=[];
  for(const raw of observations){
    const o={...raw,anxiety:bounded(raw.anxiety,100),energy:bounded(raw.energy,100),sleepHours:bounded(raw.sleepHours,24),sleepQuality:bounded(raw.sleepQuality,100),sleepLatencyMin:bounded(raw.sleepLatencyMin,1440)};
    if(!valid(o.at))continue;
    const t=Date.parse(o.at);
    const prior=(hours:number,reg:RegExp)=>exposures.filter(e=>valid(e.at) &&
      Date.parse(e.at)<=t && Date.parse(e.at)>=t-hours*3_600_000 && reg.test(normalize(e.name)));
    const sleepNoted=(o.sleepHours!=null&&o.sleepHours<criteria.sleepHoursMax) ||
      (o.sleepQuality!=null&&o.sleepQuality<=criteria.sleepQualityMax) ||
      (o.sleepLatencyMin!=null&&o.sleepLatencyMin>=criteria.sleepLatencyMin) ||
      hasAffirmedClinicalMention(o.text,/insoni|nao (?:consigo|consegui|conseguiu) dormir|nao dormi|dormi mal|dificuldade (?:para|de|em) dormir/i);
    if(criteria.sleepEnabled&&sleepNoted){
      const matches=prior(criteria.stimulantSleepHours,STIMULANTS);
      if(matches.length){
        const last=Math.min(...matches.map(e=>minGap(t,Date.parse(e.at))));
        out.push({
          key:"sleep-"+o.id,title:"Sono prejudicado após exposição estimulante: hipótese temporal",
          observed:[o.sleepHours!=null?"Sono relatado: "+o.sleepHours+" h":"",o.sleepLatencyMin!=null?"Latência relatada: "+o.sleepLatencyMin+" min":"",o.sleepQuality!=null?"Qualidade do sono: "+o.sleepQuality+"/100":"",o.text].filter(Boolean).join(" · "),
          exposure:matches.map(e=>[e.name,e.dose,e.route].filter(Boolean).join(" · ")).join(" + ")+" — última administração "+timeText(last)+" antes da observação",
          explanation:"Ativação simpática e vigília podem contribuir para latência de sono e dificuldade de dormir, de modo dependente da substância, dose, horário e pessoa. A temporalidade é compatível, mas não constitui comprovação.",
          uncertainty:`Revisar padrão de sono anterior, estresse, outros agentes, cronotipo e ambiente; janela de ${criteria.stimulantSleepHours} h usada apenas para buscar precedência, não para estimar exposição circulante.`,
          system:"sono",confidence:"associação temporal — não causal",sourceIds:matches.map(e=>e.id),observedId:o.id,
          criteria:`Filtro editável: sono < ${criteria.sleepHoursMax} h, qualidade ≤ ${criteria.sleepQualityMax}/100, latência ≥ ${criteria.sleepLatencyMin} min ou queixa textual afirmada. Não é critério diagnóstico.`,
        });
      }
    }
    const anxietyNoted=(o.anxiety!=null&&o.anxiety>=criteria.anxietyMin) || hasAffirmedClinicalMention(o.text,/ansiedade|panico|palpitac|agitac/i);
    if(criteria.anxietyEnabled&&anxietyNoted){
      const matches=prior(criteria.stimulantAnxietyHours,STIMULANTS);
      if(matches.length){
        out.push({
          key:"anxiety-"+o.id,title:"Ansiedade/agitação próxima a exposição estimulante",
          observed:("Ansiedade relatada: "+(o.anxiety==null?"texto livre":o.anxiety+"/100"))+(o.text?" · "+o.text:""),
          exposure:matches.map(e=>[e.name,e.dose,e.route,timeText(minGap(t,Date.parse(e.at)))+" antes"].filter(Boolean).join(" · ")).join(" + "),
          explanation:"Sintomas autonômicos e ansiedade podem ocorrer com agentes estimulantes; é necessário distinguir condições preexistentes, privação do sono, fatores psicológicos e outras substâncias.",
          uncertainty:"A janela observacional não substitui dosagem, avaliação clínica nem prova causalidade. Palpitações persistentes, dor torácica ou sinais graves exigem avaliação clínica.",
          system:"ansiedade",confidence:"associação temporal — não causal",sourceIds:matches.map(e=>e.id),observedId:o.id,
          criteria:`Filtro editável: ansiedade ≥ ${criteria.anxietyMin}/100 ou queixa textual afirmada; precedência até ${criteria.stimulantAnxietyHours} h. Não é critério diagnóstico.`,
        });
      }
    }
    const sedationNoted=(o.energy!=null&&o.energy<=criteria.lowEnergyMax) ||
      hasAffirmedClinicalMention(o.text,/sonolenc|sedac|nao consigo acord|lento|muito cansad|apag/i);
    if(criteria.sedationEnabled&&sedationNoted){
      const matches=prior(criteria.sedationHours,CNS_DEPRESSANTS);
      if(matches.length){
        out.push({
          key:"sedation-"+o.id,title:"Sonolência/baixa energia próxima a depressores do SNC",
          observed:o.energy==null?o.text:"Energia autorrelatada: "+o.energy+"/100"+(o.text?" · "+o.text:""),
          exposure:matches.map(e=>[e.name,e.dose,e.route,timeText(minGap(t,Date.parse(e.at)))+" antes"].filter(Boolean).join(" · ")).join(" + "),
          explanation:"Efeitos farmacodinâmicos depressores podem contribuir para sedação, prejuízo cognitivo e psicomotor. Opioides em conjunto com álcool/benzodiazepínicos têm risco de hipoventilação mesmo sem sonolência percebida.",
          uncertainty:"Fadiga, sono insuficiente, doença e tolerância confundem esta associação. A intensidade do relato não estima a segurança respiratória; respiração lenta ou dificuldade para despertar é emergência.",
          system:"sedação",confidence:"associação temporal — não causal",sourceIds:matches.map(e=>e.id),observedId:o.id,
          criteria:`Filtro editável: energia ≤ ${criteria.lowEnergyMax}/100 ou queixa textual afirmada; precedência até ${criteria.sedationHours} h. Não é critério diagnóstico.`,
        });
      }
    }
  }
  return out.sort((a,b)=>a.key.localeCompare(b.key));
}
