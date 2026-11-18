/**
 * Norte Clinical Core – transparent population proxy, not patient-specific PK/PD.
 * Route-specific data. Missing profile -> event only. No unknown nasal Cmax fabricated.
 */
export const palette=["#38bdf8","#a78bfa","#f97316","#34d399","#fb7185","#fbbf24","#22d3ee","#c084fc"];
export const standardize=(s)=>String(s||"").trim().toLowerCase();
export const timeMs=(s)=>{const n=Date.parse(s||"");return Number.isFinite(n)?n:NaN};
export function pkValid(p){
 return !!p&&p.route_approved===true&&/^pk_referencia/.test(p.model_status||"")&&!!p.source_pk&&
 [p.tmax_low_h,p.tmax_high_h,p.half_life_low_h,p.half_life_high_h].every(x=>Number.isFinite(x)&&x>0)&&
 p.tmax_low_h<=p.tmax_high_h&&p.half_life_low_h<=p.half_life_high_h;
}
/** Normalized shape proxy. k_a is NOT estimated from Tmax; this is a non-quantitative shape proxy. */
export function proxyFraction(profile,elapsedHours){
 if(!pkValid(profile)||!Number.isFinite(elapsedHours)||elapsedHours<0)return null;
 const tmax=(profile.tmax_low_h+profile.tmax_high_h)/2;
 const half=(profile.half_life_low_h+profile.half_life_high_h)/2;
 const rate=Math.LN2/half;
 // Rise is a smooth, illustrative approach to tmax; decline follows half-life.
 // Not concentration or exposure ratio between routes or doses.
 const rise=Math.pow(Math.min(1,elapsedHours/tmax),1.5);
 const decay=elapsedHours<=tmax?1:Math.exp(-rate*(elapsedHours-tmax));
 return Math.max(0,Math.min(1,rise*decay));
}
export function classifyAt(exp,p,ms){
 const elapsed=(ms-timeMs(exp.administered_at))/3600000;
 if(!Number.isFinite(elapsed))return {phase:"Data inválida",value:null,elapsed};
 if(elapsed<0)return {phase:"Futura",value:null,elapsed};
 if(!pkValid(p))return {phase:"PK específica indisponível",value:null,elapsed};
 const peak=(p.tmax_low_h+p.tmax_high_h)/2;
 const half=(p.half_life_low_h+p.half_life_high_h)/2;
 const phase=elapsed<p.tmax_low_h?"Absorção / subida (proxy)":elapsed<=p.tmax_high_h?"Janela de Tmax":elapsed>peak+half*3?"Residual PK modelado":"Declínio PK modelado";
 return {phase,value:proxyFraction(p,elapsed),elapsed};
}
export function graphWindow(exposures,reference=Date.now(),hours="auto"){
 const stamps=exposures.map(x=>timeMs(x.administered_at)).filter(Number.isFinite);
 if(hours!=="auto"){const end=reference+0.5*3600000;return {start:end-Number(hours)*3600000,end};}
 if(!stamps.length)return {start:reference-6*3600000,end:reference+3600000};
 const first=Math.min(...stamps),last=Math.max(...stamps);
 const span=Math.max(2*3600000,last-first);
 const pad=Math.min(2*3600000,Math.max(0.6*3600000,span*.18));
 return {start:first-pad,end:Math.max(last+pad,Math.min(reference+0.5*3600000,last+span+pad))};
}
export function plotSeries(exposures,profiles,window,selected){
 const lookup=new Map(profiles.map(p=>[p.key,p]));
 return exposures.filter(e=>!selected||selected.has(e.id)).map((e,i)=>{
  const p=lookup.get(e.profile_key);
  const points=[];
  if(pkValid(p))for(let n=0;n<=240;n++){
   const ms=window.start+(window.end-window.start)*n/240;
   points.push({ms,y:proxyFraction(p,(ms-timeMs(e.administered_at))/3600000)});
  }
  return {exp:e,profile:p,points,color:palette[i%palette.length],valid:pkValid(p)};
 });
}
export function temporalPairWarnings(exposures,rules,substances,profiles,at){
 const visible=exposures.filter(e=>{const age=(at-timeMs(e.administered_at))/3600000;if(!Number.isFinite(age)||age<0)return false;const p=profiles.find(p=>p.key===e.profile_key);const horizon=pkValid(p)?Math.min(720,Math.max(24,5*p.half_life_high_h)):24;return age<=horizon;});
 const distinct=[...new Set(visible.map(e=>e.substance_key))];
 const alerts=[];
 for(let i=0;i<distinct.length;i++)for(let j=i+1;j<distinct.length;j++){
  const a=distinct[i],b=distinct[j];
  const rule=rules.find(r=>[r.a_key,r.b_key].includes(a)&&[r.a_key,r.b_key].includes(b));
  if(!rule)continue;
  const group=visible.filter(e=>e.substance_key===a||e.substance_key===b);
  const stages=group.map(e=>{
   const p=profiles.find(p=>p.key===e.profile_key);
   const info=classifyAt(e,p,at);
   return {name:substances.find(s=>s.key===e.substance_key)?.name||e.substance_key,route:e.route,elapsed:info.elapsed,phase:info.phase};
  });
  alerts.push({rule,stages});
 }
 return {alerts,distinct:distinct.length,administrations:visible.length,redoses:distinct.map(key=>({key,count:visible.filter(e=>e.substance_key===key).length})).filter(x=>x.count>1)};
}
export const conversion=(n,from,to)=>{
 const factor={mg:1000,"µg":1,ug:1,g:1000000};
 if(!(from in factor)||!(to in factor))return null;
 return n*factor[from]/factor[to];
};