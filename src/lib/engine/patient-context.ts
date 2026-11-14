/** Patient-level clinical narratives, not diagnostic or prescribing algorithms.
 * Never assert concentration, receptor occupancy, causality, individual risk score or
 * recommend unsupervised taper. Inputs must already be explicitly scoped.
 */
import type { Patient } from "@/lib/db/patients";
export interface PatientExposure {id:string;name:string;at:string;amount:string;unit:string;route:string}
export interface PatientCheckin {id:string;at:string;notes:string;overall:string;scores:unknown;sleep:unknown}
export interface ClinicalNarrative {
  id:string;area:"segurança"|"cognição"|"dependência"|"evolução"|"avaliação";
  heading:string; evidence:string; interpretation:string; nextSteps:string;
  source:string; severity:"crítico"|"atenção"|"contexto"; caveat:string;
}
const ASAM="https://pmc.ncbi.nlm.nih.gov/articles/PMC12463801/";
const NICE="https://www.nice.org.uk/guidance/ng87/chapter/Recommendations";
const normalize=(x:string)=>x.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const benzo=/clonazepam|diazepam|alprazolam|lorazepam|bromazepam|midazolam|benzodiazepin/;
const depressant=/clonazepam|diazepam|alprazolam|lorazepam|metadona|methadone|morfina|oxicodona|alcool|alcohol|ethanol|etanol/;
const alcohol=/alcool|alcohol|ethanol|etanol/;
const opioid=/metadona|methadone|morfina|oxicodona|opioid/;
const hasAdhd=(p:Patient)=>{
 const entries=Array.isArray(p.confirmed_diagnoses)?p.confirmed_diagnoses:[];
 return entries.some(e=>{
  if(typeof e==="string")return false; // A label alone is NOT a confirmed diagnosis.
  if(!e||typeof e!=="object"||Array.isArray(e))return false;
  const v=e as Record<string,unknown>;
  return ["confirmado","confirmed"].includes(normalize(String(v.status||""))) &&
    /tdah|adhd|deficit de atencao/.test(normalize(String(v.name||"")));
 });
};
const dated=(s:string)=>Number.isFinite(Date.parse(s));
export function buildPatientNarrative(p:Patient,exposures:PatientExposure[],checkins:PatientCheckin[],reference=Date.now()):ClinicalNarrative[]{
 const out:ClinicalNarrative[]=[];
 const valid=exposures.filter(e=>dated(e.at)&&Date.parse(e.at)<=reference).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
 const since=(days:number)=>valid.filter(e=>Date.parse(e.at)>=reference-days*86400000);
 const benzoRecent=since(30).filter(e=>benzo.test(normalize(e.name)));
 const benzoLong=valid.filter(e=>benzo.test(normalize(e.name)));
 const adhd=hasAdhd(p);
 const history=normalize([p.substance_use_history,p.risk_history,p.psychiatric,p.care_notes].join(" "));
 const chronic=/cronico|anos|uso diario|dependenc|retiradas|abstinenc|recaid|redos/.test(history);
 const suicidal=/suicid|autoextermin|autoagress|tentativa de auto/.test(normalize(p.risk_history));
 const recent=since(2);
 const polys=recent.filter(e=>depressant.test(normalize(e.name)));
 const hasB=polys.some(e=>benzo.test(normalize(e.name))),hasO=polys.some(e=>opioid.test(normalize(e.name))),hasA=polys.some(e=>alcohol.test(normalize(e.name)));
 if(suicidal){
  out.push({id:"suicide",area:"segurança",severity:"crítico",heading:"Histórico de suicidabilidade: avaliação de segurança prioritária",
   evidence:"Histórico de risco registrado no perfil clínico, sem data ou gravidade atual automaticamente confirmadas.",
   interpretation:"História de autoagressão e acesso a medicamentos são fatores relevantes. O software não classifica risco agudo sem entrevista clínica e avaliação de intenção, plano, acesso a meios e proteção.",
   nextSteps:"Revisar presença atual de ideação, intenção, plano, eventos recentes, fatores protetores, disponibilidade de medicamentos e plano de segurança; restringir acesso a meios letais. Emergência clínica em caso de risco iminente.",
   source:ASAM,caveat:"História anterior não equivale a risco atual confirmado."});
 }
 if(hasB&&(hasO||hasA)){
  out.push({id:"coexposure",area:"segurança",severity:"crítico",heading:"Coexposição recente com depressão do SNC potencialmente aditiva",
   evidence:polys.map(e=>e.name+" "+e.amount+" "+e.unit+" ("+e.at+")").slice(0,12).join("; "),
   interpretation:"Benzodiazepínico com opioide e/ou etanol envolve risco farmacodinâmico de hipoventilação, sedação profunda e overdose; um estado de vigília aparente não exclui hipoventilação.",
   nextSteps:"Reconciliar doses, tempo, via, formulação, sinais vitais e nível de consciência; indicar avaliação imediata diante de bradipneia, confusão grave, cianose ou dificuldade de despertar.",
   source:ASAM,caveat:"Janela de triagem de 48 horas não quantifica sobreposição PK individual ou risco absoluto."});
 }
 if(adhd){
  out.push({id:"adhd",area:"cognição",severity:"contexto",heading:"TDAH confirmado: considerar linha de base neurodesenvolvimental",
   evidence:"Diagnóstico de TDAH com status 'confirmado' registrado no prontuário.",
   interpretation:"TDAH envolve alterações de controle atencional e executivo heterogêneas. Padrão de sono, ansiedade, intoxicação, abstinência e uso de sedativos podem confundir a avaliação de desempenho cognitivo. O sistema não atribui automaticamente cada déficit ao TDAH ou ao fármaco.",
   nextSteps:"Reconstituir sintomas desde o desenvolvimento, prejuízo funcional e tratamento, medir atenção e funções executivas longitudinalmente e comparar períodos clinicamente estáveis. Considerar ASRS como rastreamento, não prova de causalidade.",
   source:NICE,caveat:"Diagnóstico e efeito farmacológico requerem confirmação clínica e instrumentos interpretados por profissional."});
 }
 if(benzoRecent.length>0){
  out.push({id:"benzocognition",area:"cognição",severity:"atenção",heading:"Benzodiazepínico recente: avaliação neurocognitiva contextual",
   evidence:benzoRecent.length+" administração(ões) relatadas nos últimos 30 dias; "+
     [...new Set(benzoRecent.map(e=>e.name))].join(", ")+".",
   interpretation:"Benzodiazepínicos podem comprometer atenção sustentada, aprendizagem, memória episódica, velocidade de processamento e coordenação. Em TDAH, sono insuficiente e sintomas basais podem se sobrepor; não é possível quantificar contribuição individual apenas com dose registrada.",
   nextSteps:"Avaliar sedação, amnésia, direção e quedas; revisar padrão de consumo e doses, sono e comedicações. Considerar medidas seriadas de memória/atenção em estado clinicamente estável, com interpretação profissional.",
   source:ASAM,caveat:"Registro temporal não demonstra deficiência cognitiva, nem permite afirmar dano permanente."});
 }
 if(chronic&&benzoLong.length){
  out.push({id:"benzotaper",area:"dependência",severity:"atenção",heading:"Possível dependência fisiológica: redução exige planejamento individual",
   evidence:"História textual indica duração prolongada, abstinência, recaída ou redosagem e há registros de benzodiazepínico.",
   interpretation:"Uso persistente pode produzir neuroadaptação GABAérgica e dependência fisiológica, distinta do diagnóstico de transtorno por uso de sedativos. Suspensão abrupta ou redução acelerada pode produzir abstinência grave, incluindo convulsões.",
   nextSteps:"Documentar padrão diário real, prescrição, tentativas anteriores, interações, risco de autoagressão e estabilidade clínica antes de decidir local e velocidade de redução. Planejar decisão compartilhada, acompanhamento da abstinência e possibilidade de pausa no desmame quando indicado. Situações instáveis podem exigir nível assistencial superior.",
   source:ASAM,caveat:"Não calcular desmame nem substituir avaliação individual; 'redução contraindicada agora' não pode ser declarada sem exame clínico."});
 }
 if(checkins.length){
  const recentChecks=checkins.filter(c=>dated(c.at)&&Date.parse(c.at)<=reference).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  if(recentChecks.length){
   out.push({id:"checkins",area:"evolução",severity:"contexto",heading:"Observações longitudinais documentadas",
    evidence:recentChecks.length+" check-in(s) vinculados ao paciente; último em "+recentChecks[0]!.at+".",
    interpretation:"Os resultados de humor, ansiedade, energia e sono devem ser comparados à linha de base, à exposição e aos acontecimentos relevantes. Oscilações não estabelecem causalidade medicamentosa.",
    nextSteps:"Avaliar tendência, sintomas, adesão e funcionamento; documentar fatores de confusão e eventuais mudanças de medicação em cada observação.",
    source:NICE,caveat:"Check-ins autorrelatados não substituem avaliação clínica e não foram normalizados para escores diagnósticos."});
  }
 }
 if(!out.length)out.push({id:"incomplete",area:"avaliação",severity:"contexto",heading:"Dados insuficientes para síntese específica",
  evidence:"Ainda não há exposição, diagnóstico confirmado, história de risco ou check-ins suficientes neste prontuário.",
  interpretation:"Não é apropriado inferir patologia, interação atual ou recaída com base em ausência de dados.",
  nextSteps:"Registrar história clínica confirmada, tratamentos, administração por horários e observações longitudinalmente.",
  source:NICE,caveat:"Ausência de alerta não prova segurança."});
 return out;
}
