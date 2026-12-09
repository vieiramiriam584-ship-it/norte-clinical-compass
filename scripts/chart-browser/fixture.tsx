import { useState } from "react";
import { createRoot } from "react-dom/client";
import { EffectTimeline } from "@/components/curves/EffectTimeline";
import { MedicationLanes } from "@/components/curves/MedicationLanes";
import { TimeControls } from "@/components/curves/TimeNavigation";
import { JournalTimeline } from "@/components/curves/JournalTimeline";
import { DailyTimeline } from "@/components/curves/DailyTimeline";
import { timelineData,timelineDose,timelineProfile } from "@/test/fixtures/daily-timeline";
import { effectWindows } from "@/lib/engine/effect-window";
import { hour } from "@/lib/engine/chart-navigation";
import type { DoseLog, Substance } from "@/lib/pharma/types";
const base=Date.UTC(2026,0,3,7), now=base+3*hour;
const mednames=["Metadona","Clonazepam","Metilfenidato IR","Venlafaxina XR","Metilfenidato IR","Clonidina IR"];
const cols=["#087cbf","#8555be","#be8700","#268052","#be8700","#d74954"];
const doses=mednames.map((name,i)=>({id:"s"+i,name,amount:"exemplo",color:cols[i],at:base+(i===4?2:0)*hour,windows:effectWindows({route:"oral",formulation:""} as DoseLog,{name} as Substance,[])}));
const full={start:base-hour,end:base+145*hour};
const lanes=mednames.slice(0,3).map((s,i)=>({id:s,name:s,color:cols[i],lines:[{key:"v"+i,at:base,doseId:"s"+i}],administrations:[base],describe:(t:number)=>["Horário "+t]}));
const dailyNow=Date.UTC(2026,0,3,19);
const names=["Tratamento A","Tratamento B","Metilfenidato IR","Tratamento D","Tratamento E","Exposição F"];
const colors=["#087cbf","#8555be","#c18b00","#268052","#d74954","#c15719"];
const synthetic=names.map((name,i)=>{
 const id="daily-"+i,at=dailyNow-(10-i*1.3)*hour;
 const rows=[timelineDose(id+"-previous",at-24*hour,{substance_id:id,substance_name:name,amount:"20"}),timelineDose(id+"-today",at,{substance_id:id,substance_name:name})];
 if(i===2)rows.push(timelineDose(id+"-repeat",dailyNow-1.5*hour,{substance_id:id,substance_name:name}));
 const profile={...timelineProfile,id:"profile-"+id,halfLifeMin:120+i*120,halfLifeMax:180+i*120,
   comeUpDurationMin:25+i*8,comeUpDurationMax:25+i*8,peakDurationMin:45+i*15,peakDurationMax:45+i*15,offsetDurationMin:90+i*50,offsetDurationMax:90+i*50};
 if(i===2)Object.assign(profile,{effectOnsetMin:null,effectOnsetMax:null,comeUpDurationMin:null,comeUpDurationMax:null,peakDurationMin:null,peakDurationMax:null,offsetDurationMin:null,offsetDurationMax:null});
 const data=timelineData(rows,profile);
 return {rows,data:{...data,substances:[{...data.substances[0],id,name,generic:name}]}};
});
// Different routes intentionally have different evidence: synthetic oral PK and
// the sourced community-only intranasal fallback. All administrations are fixtures.
const nasal=timelineDose("daily-2-nasal",dailyNow-2*60_000,{substance_id:"daily-2",substance_name:names[2],route:"Intranasal"});
const priorNasal={...nasal,id:"daily-2-nasal-prior",at:new Date(dailyNow-2*hour).toISOString()};
synthetic[2].rows.push(priorNasal,nasal);
synthetic[2].data.logs.push(...timelineData([priorNasal,nasal]).logs);
const dailyDoses=synthetic.flatMap(s=>s.rows),dailyData={...synthetic[0].data,substances:synthetic.flatMap(s=>s.data.substances),logs:synthetic.flatMap(s=>s.data.logs)};
const observations=[{id:"note-a",at:dailyNow-3*hour,label:"Foco relatado",kind:"check-in livre",detail:"Relato sintético para testar a leitura no gráfico, separado da estimativa farmacológica."},
 {id:"note-b",at:dailyNow-8*hour,label:"Estado ao acordar",kind:"check-in basal",detail:"Registro sintético de sono e estado geral, sem inferência causal."}];
const dailyColor=(id:string)=>colors[Number(id.replace("daily-",""))]??colors[0];
// Synthetic fixture for desktop and mobile input tests. It has no persistence or application route.
function Demo() {
 const [range,view]=useState(full),[cursor,pick]=useState(now),[dailyCursor,setDailyCursor]=useState<number|null>(null);
 const pickDaily=(time:number|null)=>{setDailyCursor(time);if(time!==null)pick(time);};
 const points=Array.from({length:380},(_,i)=>{const t=range.start+(range.end-range.start)*i/379;const x=Math.max(0,(t-base)/hour);return {t,v0:(1-Math.exp(-x))*Math.exp(-x/30),v1:(1-Math.exp(-x))*Math.exp(-x/20),v2:(1-Math.exp(-x))*Math.exp(-x/5)};});
 return <main className="mx-auto max-w-[1050px] p-3"><p className="mb-2 text-xs text-muted-foreground">Demonstração visual · dados sintéticos de teste, sem dados de pacientes.</p>
 <DailyTimeline data={dailyData} doses={dailyDoses} models={[]} observations={observations} now={dailyNow} anchor={dailyNow} selectedTime={dailyCursor} onSelectTime={pickDaily} colorFor={dailyColor}/>
 <EffectTimeline doses={doses} anchor={now} now={now} select={pick}/>
 <section aria-label="Farmacocinética" className="mt-4 rounded-xl border bg-card p-3"><h2>Exposição farmacocinética e cauda residual</h2><TimeControls range={range} fit={full} onView={view} now={now}/><MedicationLanes lanes={lanes} rows={points} start={range.start} end={range.end} now={now} cursor={cursor} onSelect={pick} fit={full} onView={view}/></section><JournalTimeline data={dailyData} doses={dailyDoses} models={[]} observations={[]} now={dailyNow} anchor={dailyNow} selectedTime={dailyCursor} onSelectTime={pickDaily} colorFor={dailyColor}/><output data-testid="selected">{cursor}</output></main>;
}
createRoot(document.getElementById("root")!).render(<Demo/>);
