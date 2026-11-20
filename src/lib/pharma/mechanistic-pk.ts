/** Numerical reference engine. Hours, mg, L; never supplies clinical parameters. */
import type { EvidenceValue } from "./product-spec";
export interface PkInput {
 kind:"first_order"|"finite"|"pulses"|"mixed"|"iv_bolus"|"iv_infusion"; lag:EvidenceValue; ka?:EvidenceValue;
 segments?:{start:EvidenceValue;duration:EvidenceValue;fraction:EvidenceValue}[];
 pulses?:{time:EvidenceValue;fraction:EvidenceValue}[];
 transit?:{count:number;rate:EvidenceValue};
}
export interface MechanisticModel {
 version:1; product:string; foodContext?:{state:"Em jejum"|"Após refeição";mealType?:string;source:string}; doseDomain?:{minMg:number;maxMg:number;source:string}; route:string; species:string; source:string; conditions:string; reviewedAt:string;
 input:PkInput; dispositionBasis?:"absolute"|"apparent_oral"; bioavailability?:EvidenceValue; volume:EvidenceValue; clearance:EvidenceValue;
 peripheral?:{volume:EvidenceValue;intercompartmentalClearance:EvidenceValue};
 nonlinear?:{vmax:EvidenceValue;km:EvidenceValue};
 metabolite?:{name:string;formationFraction:EvidenceValue;massRatio:EvidenceValue;volume:EvidenceValue;clearance:EvidenceValue};
 effect?:{ke0:EvidenceValue;emax:EvidenceValue;ec50:EvidenceValue;hill:EvidenceValue;endpoint:string;driver?:"parent"|"metabolite"};
 occupancy?:{target:string;driver:"parent"|"metabolite";unboundFraction:EvidenceValue;unboundSiteRatio:EvidenceValue;kd:EvidenceValue;assumptions:string};
 linearSuperposition:boolean;superpositionSource?:string;
}
export interface PkPoint {t:number;concentration:number;metabolite:number|null;effect:number|null;occupancy:number|null;remainingMg:number}
export function modelReasons(m:MechanisticModel):string[] {
 const errors:string[]=[];
 const check=(v:EvidenceValue|undefined,unit:string,label:string,zero=false)=>{
  if(!v||v.unit!==unit||v.status!=="documentado"||!v.source?.trim()||typeof v.value!=="number"||!Number.isFinite(v.value)||(zero?v.value<0:v.value<=0))errors.push(label+": valor, unidade e fonte específicos ausentes.");
 };
 if(m.version!==1||!m.product?.trim()||!m.route?.trim()||!m.species?.trim()||!m.source?.trim()||!m.conditions?.trim()||!m.reviewedAt?.trim())errors.push("Produto, espécie/base, via, fonte, condições e data de revisão obrigatórios.");
 if(!m.input)return [...errors,"Entrada de liberação ausente."];
 check(m.input.lag,"h","Lag",true);if(m.dispositionBasis==="apparent_oral"){
  if(m.route.toLowerCase()!=="oral"||m.bioavailability?.value!=null||m.peripheral||m.nonlinear||m.metabolite)errors.push("CL/F e V/F exigem modelo oral simples com a mesma convenção de biodisponibilidade, sem aplicar F novamente.");
 }else check(m.bioavailability,"fração","F absoluto");
 if(Number(m.bioavailability?.value)>1)errors.push("F absoluto não pode exceder 1.");
 check(m.volume,"L","Volume central");check(m.clearance,"L/h","Clearance",true);
 const kind=m.input.kind;
 const iv=kind==="iv_bolus"||kind==="iv_infusion";
 if(iv!==/^(iv|intravenosa|intravenous)$/i.test(m.route))errors.push("A via IV requer bolus ou infusão IV e vice-versa.");
 if(iv&&(Number(m.bioavailability?.value)!==1||m.input.transit||m.input.ka))errors.push("Entrada IV requer F=1, sem Ka ou trânsito.");
 if(!["first_order","finite","pulses","mixed","iv_bolus","iv_infusion"].includes(kind))errors.push("Mecanismo de entrada desconhecido.");
 if(!iv)check(m.input.ka,"1/h","Ka");
 const segments=m.input.segments??[],pulses=m.input.pulses??[];
 if((kind==="finite"||kind==="mixed"||kind==="iv_infusion")!==Boolean(segments.length))errors.push("Segmentos incompatíveis com o mecanismo.");
 if((kind==="pulses"||kind==="mixed")!==Boolean(pulses.length))errors.push("Pulsos incompatíveis com o mecanismo.");
 for(const s of segments){check(s.start,"h","Início",true);check(s.duration,"h","Duração");check(s.fraction,"fração","Fração liberada");}
 for(const p of pulses){check(p.time,"h","Tempo do pulso",true);check(p.fraction,"fração","Fração do pulso");}
 const total=[...segments,...pulses].reduce((sum,p)=>sum+Number(p.fraction?.value),0);
 if(kind!=="first_order"&&kind!=="iv_bolus"&&Math.abs(total-1)>1e-6)errors.push("Frações de entrada devem somar 1.");
 if(m.input.transit){if(!Number.isInteger(m.input.transit.count)||m.input.transit.count<1||m.input.transit.count>20)errors.push("Número de compartimentos de trânsito inválido.");check(m.input.transit.rate,"1/h","Taxa de trânsito");}
 if(m.peripheral){check(m.peripheral.volume,"L","Volume periférico");check(m.peripheral.intercompartmentalClearance,"L/h","Q");}
 if(m.nonlinear){check(m.nonlinear.vmax,"mg/h","Vmax");check(m.nonlinear.km,"mg/L","Km");if(m.linearSuperposition)errors.push("Modelo não linear não permite superposição.");}
 if(m.metabolite){check(m.metabolite.formationFraction,"fração","Fração de formação");check(m.metabolite.massRatio,"mg/mg","Razão de massas da bioconversão");check(m.metabolite.volume,"L","Volume do metabólito");check(m.metabolite.clearance,"L/h","Clearance do metabólito");if(Number(m.metabolite.formationFraction.value)>1)errors.push("Fração de formação maior que 1.");}
 if(m.occupancy){const o=m.occupancy;
  if(!o.target?.trim()||!o.assumptions?.trim()||!["parent","metabolite"].includes(o.driver)||(o.driver==="metabolite"&&!m.metabolite))errors.push("Defina alvo, espécie e hipótese de equilíbrio de ligação.");
  check(o.kd,"mg/L","Kd na espécie e compartimento livres");check(o.unboundFraction,"fração","Fração livre plasmática");check(o.unboundSiteRatio,"adimensional","Kp,uu do sítio");
  if(Number(o.unboundFraction?.value)>1)errors.push("Fração livre maior que um.");
 }
 if(m.effect?.driver==="metabolite"&&!m.metabolite)errors.push("Efeito depende do metabólito ausente.");
 if(m.effect&&!m.effect.endpoint?.trim())errors.push("Desfecho farmacodinâmico ausente.");
 if(m.effect){check(m.effect.ke0,"1/h","Ke0");check(m.effect.emax,"efeito","Emax");check(m.effect.ec50,"mg/L","EC50 da espécie");check(m.effect.hill,"adimensional","Hill");}
 return errors;
}
export function modelOf(raw:unknown):MechanisticModel|null {
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
 const m=raw as MechanisticModel;
 try{return modelReasons(m).length?null:m;}catch{return null;}
}
const val=(p:EvidenceValue|undefined)=>Number(p?.value);
/** RK4 at explicit numerical resolution; step is a solver setting, not a PK default. */
export function simulatePk(m:MechanisticModel,doseMg:number,hours:number,stepHours:number):{points:PkPoint[];reasons:string[];tmax:number|null;cmax:number|null} {
 const reasons=modelReasons(m);
 if(!Number.isFinite(doseMg)||doseMg<=0)reasons.push("Dose em mg da espécie modelada ausente.");
 if(!Number.isFinite(hours)||hours<=0||!Number.isFinite(stepHours)||stepHours<=0||hours/stepHours>100000)reasons.push("Janela/resolução numérica inválida.");
 if(reasons.length)return {points:[],reasons,tmax:null,cmax:null};
 const lag=val(m.input.lag),ka=m.input.ka?val(m.input.ka):0,F=m.dispositionBasis==="apparent_oral"?1:val(m.bioavailability),V=val(m.volume),CL=val(m.clearance);
 const transit=m.input.transit?.count??0;
 // [depot, central, peripheral, metabolite, effect compartment, transit...]
 let y=Array(5+transit).fill(0) as number[];
 const pulses=(m.input.kind==="first_order"||m.input.kind==="iv_bolus")?[{time:lag,mass:doseMg}]:(m.input.kind==="pulses"||m.input.kind==="mixed")?(m.input.pulses??[]).map(p=>({time:lag+val(p.time),mass:doseMg*val(p.fraction)})):[];
 const boundaries=[...pulses.map(p=>p.time),...(m.input.segments??[]).flatMap(s=>[lag+val(s.start),lag+val(s.start)+val(s.duration)])];
 const times=[...new Set([0,hours,...Array.from({length:Math.ceil(hours/stepHours)},(_,i)=>Math.min(hours,i*stepHours)),...boundaries.filter(t=>t>=0&&t<=hours)])].sort((a,b)=>a-b);
 const deriv=(t:number,s:number[])=>{
  const d=Array(s.length).fill(0) as number[];
  const rate=(m.input.segments??[]).reduce((n,seg)=>t>=lag+val(seg.start)&&t<lag+val(seg.start)+val(seg.duration)?n+doseMg*val(seg.fraction)/val(seg.duration):n,0);
  d[0]=(m.input.kind==="iv_infusion"?0:rate)-ka*s[0];
  let absorption=ka*s[0];
  if(transit&&m.input.transit){const k=val(m.input.transit.rate);for(let j=0;j<transit;j++)d[5+j]=(j? k*s[4+j]:absorption)-k*s[5+j];absorption=k*s[4+transit];}
  const c=s[1]/V;
  const elimination=CL*c+(m.nonlinear?val(m.nonlinear.vmax)*c/(val(m.nonlinear.km)+c):0);
  const exchange=m.peripheral?val(m.peripheral.intercompartmentalClearance)*(c-s[2]/val(m.peripheral.volume)):0;
  d[1]=F*absorption-elimination-exchange+(m.input.kind==="iv_infusion"?rate:0);d[2]=exchange;
  if(m.metabolite)d[3]=elimination*val(m.metabolite.formationFraction)*val(m.metabolite.massRatio)-val(m.metabolite.clearance)*s[3]/val(m.metabolite.volume);
  if(m.effect){const driver=m.effect.driver==="metabolite"&&m.metabolite?s[3]/val(m.metabolite.volume):c;d[4]=val(m.effect.ke0)*(driver-s[4]);}
  return d;
 };
 const points:PkPoint[]=[];
 for(let i=0;i<times.length;i++){
  const t=times[i];for(const p of pulses)if(t===p.time)y[m.input.kind==="iv_bolus"?1:0]+=p.mass;
  const c=y[1]/V,ce=y[4],e=m.effect;
  const o=m.occupancy,driver=o?.driver==="metabolite"&&m.metabolite?y[3]/val(m.metabolite.volume):c;
  const free=o?driver*val(o.unboundFraction)*val(o.unboundSiteRatio):0;
  points.push({t,occupancy:o?free/(free+val(o.kd)):null,concentration:c,metabolite:m.metabolite?y[3]/val(m.metabolite.volume):null,effect:e?val(e.emax)*ce**val(e.hill)/(val(e.ec50)**val(e.hill)+ce**val(e.hill)):null,remainingMg:y[0]+y[1]+y[2]+y.slice(5).reduce((a,b)=>a+b,0)});
  if(i===times.length-1)break;
  const h=times[i+1]-t;
  const plus=(a:number[],k:number[],s:number)=>a.map((v,j)=>v+k[j]*s);
  const k1=deriv(t+1e-12,y),k2=deriv(t+h/2,plus(y,k1,h/2)),k3=deriv(t+h/2,plus(y,k2,h/2)),k4=deriv(t+h-1e-12,plus(y,k3,h));
  y=y.map((v,j)=>v+h*(k1[j]+2*k2[j]+2*k3[j]+k4[j])/6);
  if(y.some(v=>!Number.isFinite(v)||v< -1e-7))return {points:[],reasons:["Integração instável: reduza o passo numérico; nenhum valor clínico exibido."],tmax:null,cmax:null};
  y=y.map(v=>Math.max(0,v));
 }
 const peak=points.reduce((a,b)=>b.concentration>a.concentration?b:a,points[0]);
 return {points,reasons:[],tmax:peak.t,cmax:peak.concentration};
}