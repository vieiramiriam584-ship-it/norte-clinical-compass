import {object,readFrame,type CheckinFrame,type Question} from "./treatment-checkin";
import {nearestWakingBaseline,type CheckinLike} from "./longitudinal-checkins";
export type Visit={row:CheckinLike;frame:CheckinFrame};
type TreatmentPoint={id:string;at:string;kind:string;value:number;exposure:string};
const rounded=(n:number)=>Math.round(n*10)/10;
const validScore=(value:unknown):value is number=>typeof value==="number"&&Number.isFinite(value)&&value>=0&&value<=100;
function treatmentPoint({row,frame}:Visit,id:string,value:number):TreatmentPoint{
 const med=frame.meds.find(m=>m.id===id)!;
 const exposures=frame.exposures.filter(d=>d.medicationIds?d.medicationIds.includes(id):d.substanceId&&d.substanceId===med.substanceId);
 const dose=exposures.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
 return {id:row.id,at:row.at,kind:row.kind,value,exposure:dose?dose.dose+" · "+rounded((Date.parse(row.at)-Date.parse(dose.at))/3600000)+" h após tomada · "+dose.pk+" · "+dose.pd:"Sem tomada vinculável no contexto registrado"};
}
export function treatmentVisits(rows:CheckinLike[],start:number,end:number){
 return rows.flatMap(row=>{const frame=readFrame(row.sleep),at=Date.parse(row.at);return frame&&at>=start&&at<=end?[{row,frame}]:[];}).sort((a,b)=>Date.parse(a.row.at)-Date.parse(b.row.at));
}
export function treatmentCourse(visits:Visit[],id:string,kind:string,allCheckins:CheckinLike[]=visits.map(v=>v.row)){
 const seen=visits.filter(v=>v.frame.meds.some(m=>m.id===id));
 const matched=seen.filter(v=>kind==="todos"||v.row.kind===kind);
 const samples=new Map<string,{q:Question;kind:string;points:TreatmentPoint[]}>();
 for(const {row,frame} of matched){
   for(const q of frame.questions){
     const value=object(row.scores)[q.key];
     if(!validScore(value))continue;
     if(![...q.targets,...q.adverse,...q.monitor].includes(id)&&!["funcionamento","qualidade_vida"].includes(q.key))continue;
     const groupKey=q.key+"|"+q.direction+"|"+row.kind;
     const line=samples.get(groupKey)??{q,kind:row.kind,points:[]};
     line.points.push(treatmentPoint({row,frame},id,value));
     samples.set(groupKey,line);
   }
 }
 const trends=[...samples.values()].map(({q,kind:sampleKind,points})=>{
   const last=points[points.length-1],first=points[0],delta=rounded(last.value-first.value);
   const nearest=last.kind==="livre"&&!["qualidade_sono","insonia","panico_noturno"].includes(q.key)?nearestWakingBaseline(allCheckins,last.at):null;
   const baselineVisit=nearest?seen.find(v=>v.row.id===nearest.id):undefined;
   const baselineValue=baselineVisit?object(baselineVisit.row.scores)[q.key]:undefined;
   const compatible=baselineVisit?.frame.questions.some(question=>question.key===q.key&&question.direction===q.direction);
   const basal=last.kind==="basal"?points.find(p=>Date.parse(p.at)<Date.parse(last.at)):
     baselineVisit&&compatible&&validScore(baselineValue)?treatmentPoint(baselineVisit,id,baselineValue):undefined;
   const baselineDelta=basal?rounded(last.value-basal.value):null;
   const favorable=(q.direction==="up"?1:-1)*delta;
   const daily=new Map<string,number[]>(),windows=new Map<string,number[]>();
   for(const p of points){
     const day=new Date(p.at).toLocaleDateString("en-CA");
     const values=daily.get(day)??[];values.push(p.value);daily.set(day,values);
     const phase=p.exposure.includes(" h após tomada · ")?p.exposure.split(" h após tomada · ")[1]:p.exposure;
     const bucket=windows.get(phase)??[];bucket.push(p.value);windows.set(phase,bucket);
   }
   const avg=(xs:number[])=>rounded(xs.reduce((a,b)=>a+b,0)/xs.length);
   const distinctDays=daily.size,means=[...daily.values()].map(avg);
   const intraday=[...daily.values()].filter(v=>v.length>1).map(v=>Math.max(...v)-Math.min(...v));
   const weekly=new Map<number,number[]>();
   for(const [day,values] of daily){
     const stamp=Date.parse(day+"T12:00:00Z");
     const index=Math.floor((stamp-Date.parse(new Date(first.at).toLocaleDateString("en-CA")+"T12:00:00Z"))/(7*86400000));
     const week=weekly.get(index)??[];week.push(avg(values));weekly.set(index,week);
   }
   const weeks=[...weekly].sort((a,b)=>a[0]-b[0]).map(([week,values])=>({week:week+1,mean:avg(values),days:values.length}));
   const summary={weeks,intraday:intraday.length?avg(intraday):null,daysCompared:intraday.length,firstDay:means[0],lastDay:means.at(-1),windows:[...windows].map(([phase,values])=>({phase,mean:avg(values),n:values.length}))};
   const changes=points.slice(1).map((p,i)=>Math.sign(p.value-points[i].value));
   const oscillates=changes.includes(1)&&changes.includes(-1);
   return {q,kind:sampleKind,first,last,delta,summary,basal,baselineDelta,distinctDays,points,oscillates,direction:points.length<2?"sem comparação":favorable>0?"melhora numérica":favorable<0?"piora numérica":"sem variação líquida"};
 });
 const regimens=seen.flatMap(({row,frame},i)=>{const m=frame.meds.find(m=>m.id===id)!;
   return i===0||m.regimen!==seen[i-1].frame.meds.find(x=>x.id===id)?.regimen?[{at:row.at,regimen:m.regimen}]:[];
 });
 return {matched,trends,regimens};
}
