import type {Workspace} from "@/lib/db/workspace";
import {clinicalDate} from "./clinical-workbench";
const dayShift=(day:string,n:number)=>{const t=Date.parse(day+"T12:00:00Z");return new Date(t+n*86400000).toISOString().slice(0,10);};
const valid=(at:string,now:number)=>Number.isFinite(Date.parse(at))&&Date.parse(at)<=now;
const night=(c:Workspace["checkins"][number])=>!!c.sleep&&typeof c.sleep==="object"&&!Array.isArray(c.sleep)&&c.sleep.diary==="night";
export function clinicalDayOverview(ws:Workspace,now:number,days=14){
 const today=clinicalDate(now);
 const doses=ws.doses.filter(d=>!d.archived&&!d.demo&&valid(d.at,now));
 const checks=ws.checkins.filter(c=>valid(c.at,now));
 const vitals=ws.vitals.filter(v=>!v.demo&&valid(v.at,now));
 const journal=ws.journal.filter(j=>!j.archived&&valid(j.at,now));
 const calendar=Array.from({length:Math.max(1,Math.min(90,Math.floor(days)))},(_,i)=>{
  const date=dayShift(today,-i),same=(at:string)=>clinicalDate(at)===date;
  const c=checks.filter(x=>same(x.at));
  return {date,doses:doses.filter(x=>same(x.at)).length,basal:c.filter(x=>x.kind==="basal"&&!night(x)).length,free:c.filter(x=>x.kind!=="basal"&&!night(x)).length,sleep:c.filter(night).length,vitals:vitals.filter(x=>same(x.at)).length,journal:journal.filter(x=>same(x.at)).length};
 }).reverse();
 const current=calendar[calendar.length-1];
 const recorded=(c:typeof current)=>c.basal+c.free+c.sleep+c.journal>0;
 // This counts documentation continuity, never adherence or a goal to consume substances.
 let streak=0;for(const day of [...calendar].reverse()){if(!recorded(day)){if(day.date===today)continue;break;}streak++;}
 const recentDoses=[...doses].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,4);
 return {today,current,calendar,streak,recentDoses,documentedDays:calendar.filter(recorded).length};
}
