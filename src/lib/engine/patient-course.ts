import type { Workspace } from "@/lib/db/workspace";
import { localDay,nightsFrom,object } from "./night-diary";

const labels:Record<string,string>={humor:"Humor",ansiedade:"Ansiedade",energia:"Energia",funcionamento:"Funcionamento",foco:"Foco",motivacao:"Motivação",irritabilidade:"Irritabilidade","bem-estar":"Bem-estar","prejuizo nas atividades":"Prejuízo nas atividades",tristeza:"Tristeza",prazer:"Prazer",sono:"Horas dormidas"};
export type CoursePoint={day:string;time:number;value:number;source:string;id:string};
const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
export const metricLabel=(k:string)=>labels[k]??k.charAt(0).toUpperCase()+k.slice(1).replaceAll("_"," ");
export function dayOffset(day:string,n:number){
 const d=new Date(day+"T12:00:00");d.setDate(d.getDate()+n);return localDay(d);
}
export function courseSeries(ws:Workspace,now:number){
 const result=new Map<string,CoursePoint[]>();
 function add(metric:string,p:CoursePoint){
   if(!Number.isFinite(p.time)||p.time>now||!Number.isFinite(p.value)||p.value<0||p.value>(metric==="sono"?24:100))return;
   const series=result.get(metric)??[];series.push(p);result.set(metric,series);
 }
 function scores(data:unknown,at:string,id:string,source:string){
   for(const [label,v] of Object.entries(object(data))){
     if(typeof v!=="number")continue;
     const key=normalize(label);
     add(key==="sono"?"sono subjetivo":key,{value:v,day:localDay(new Date(at)),time:Date.parse(at),id,source});
   }
 }
 for(const c of ws.checkins)scores(c.scores,c.at,c.id,"Check-in");
 for(const j of ws.journal)if(!j.archived)scores(j.ratings,j.at,j.id,"Diário do humor");
 for(const n of nightsFrom(ws.checkins)){
   if(typeof n.s.hours==="number"&&n.day<=localDay(new Date(now)))
     add("sono",{value:n.s.hours,day:n.day,time:Math.min(now,Date.parse(n.row.at)),id:n.row.id,source:"Diário do sono"});
 }
 for(const series of result.values())series.sort((a,b)=>a.time-b.time);
 return result;
}
export function dailyCourse(points:CoursePoint[],start:string,end:string){
 const days=new Map<string,number[]>();
 for(const p of points)if(p.day>=start&&p.day<=end){const g=days.get(p.day)??[];g.push(p.value);days.set(p.day,g);}
 return [...days].sort(([a],[b])=>a.localeCompare(b)).map(([day,values])=>({day,value:values.reduce((a,b)=>a+b,0)/values.length,count:values.length}));
}
export function averageDay(days:{value:number}[]){
 return days.length?days.reduce((total,d)=>total+d.value,0)/days.length:null;
}
