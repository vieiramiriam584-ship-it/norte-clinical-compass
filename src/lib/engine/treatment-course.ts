import {object,readFrame,type CheckinFrame,type Question} from "./treatment-checkin";
import type {CheckinLike} from "./longitudinal-checkins";
export type Visit={row:CheckinLike;frame:CheckinFrame};
const rounded=(n:number)=>Math.round(n*10)/10;
export function treatmentVisits(rows:CheckinLike[],start:number,end:number){
 return rows.flatMap(row=>{const frame=readFrame(row.sleep),at=Date.parse(row.at);return frame&&at>=start&&at<=end?[{row,frame}]:[];}).sort((a,b)=>Date.parse(a.row.at)-Date.parse(b.row.at));
}
export function treatmentCourse(visits:Visit[],id:string,kind:string){
 const seen=visits.filter(v=>v.frame.meds.some(m=>m.id===id));
 const matched=seen.filter(v=>kind==="todos"||v.row.kind===kind);
 const samples=new Map<string,{q:Question;points:{id:string;at:string;kind:string;value:number;exposure:string}[]}>();
 for(const {row,frame} of matched){
   const med=frame.meds.find(m=>m.id===id)!;
   for(const q of frame.questions){
     const value=object(row.scores)[q.key];
     if(typeof value!=="number"||!Number.isFinite(value)||value<0||value>100)continue;
     if(![...q.targets,...q.adverse,...q.monitor].includes(id)&&!["funcionamento","qualidade_vida"].includes(q.key))continue;
     const groupKey=q.key+"|"+q.direction;
     const line=samples.get(groupKey)??{q,points:[]};
     const exposures=frame.exposures.filter(d=>d.substanceId&&d.substanceId===med.substanceId);
     const dose=exposures.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
     line.points.push({id:row.id,at:row.at,kind:row.kind,value,exposure:dose?dose.dose+" · "+rounded((Date.parse(row.at)-Date.parse(dose.at))/3600000)+" h após tomada · "+dose.pk+" · "+dose.pd:"Sem tomada vinculável no contexto registrado"});
     samples.set(groupKey,line);
   }
 }
 const trends=[...samples.values()].map(({q,points})=>{
   const last=points[points.length-1],first=points[0],delta=rounded(last.value-first.value);
   const basal=points.find(p=>p.kind==="basal"&&Date.parse(p.at)<Date.parse(last.at));
   const baselineDelta=basal?rounded(last.value-basal.value):null;
   const favorable=(q.direction==="up"?1:-1)*delta;
   const distinctDays=new Set(points.map(p=>new Date(p.at).toLocaleDateString("en-CA"))).size;
   const changes=points.slice(1).map((p,i)=>Math.sign(p.value-points[i].value));
   const oscillates=changes.includes(1)&&changes.includes(-1);
   return {q,first,last,delta,basal,baselineDelta,distinctDays,points,oscillates,direction:points.length<2?"sem comparação":favorable>0?"melhora numérica":favorable<0?"piora numérica":"sem variação líquida"};
 });
 const regimens=seen.flatMap(({row,frame},i)=>{const m=frame.meds.find(m=>m.id===id)!;
   return i===0||m.regimen!==seen[i-1].frame.meds.find(x=>x.id===id)?.regimen?[{at:row.at,regimen:m.regimen}]:[];
 });
 return {matched,trends,regimens};
}
