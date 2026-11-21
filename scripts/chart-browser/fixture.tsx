import { useState } from "react";
import { createRoot } from "react-dom/client";
import { EffectTimeline } from "@/components/curves/EffectTimeline";
import { MedicationLanes } from "@/components/curves/MedicationLanes";
import { TimeControls } from "@/components/curves/TimeNavigation";
import { effectWindows } from "@/lib/engine/effect-window";
import { hour } from "@/lib/engine/chart-navigation";
import type { DoseLog, Substance } from "@/lib/pharma/types";
const base=Date.UTC(2026,0,3,7), now=base+3*hour;
const mednames=["Metadona","Clonazepam","Metilfenidato IR","Venlafaxina XR","Metilfenidato IR","Clonidina IR"];
const cols=["#087cbf","#8555be","#be8700","#268052","#be8700","#d74954"];
const doses=mednames.map((name,i)=>({id:"s"+i,name,amount:"exemplo",color:cols[i],at:base+(i===4?2:0)*hour,windows:effectWindows({route:"oral",formulation:""} as DoseLog,{name} as Substance,[])}));
const full={start:base-hour,end:base+145*hour};
const lanes=mednames.slice(0,3).map((s,i)=>({id:s,name:s,color:cols[i],lines:[{key:"v"+i,at:base,doseId:"s"+i}],administrations:[base],describe:(t:number)=>["Horário "+t]}));
// Synthetic fixture for desktop and mobile input tests. It has no persistence or application route.
function Demo() {
 const [range,view]=useState(full),[cursor,pick]=useState(now);
 const points=Array.from({length:380},(_,i)=>{const t=range.start+(range.end-range.start)*i/379;const x=Math.max(0,(t-base)/hour);return {t,v0:(1-Math.exp(-x))*Math.exp(-x/30),v1:(1-Math.exp(-x))*Math.exp(-x/20),v2:(1-Math.exp(-x))*Math.exp(-x/5)};});
 return <main className="mx-auto max-w-[1050px] p-3"><EffectTimeline doses={doses} anchor={now} now={now} select={pick}/>
 <section aria-label="Farmacocinética" className="mt-4 rounded-xl border bg-card p-3"><h2>Exposição farmacocinética e cauda residual</h2><TimeControls range={range} fit={full} onView={view} now={now}/><MedicationLanes lanes={lanes} rows={points} start={range.start} end={range.end} now={now} cursor={cursor} onSelect={pick} fit={full} onView={view}/></section><output data-testid="selected">{cursor}</output></main>;
}
createRoot(document.getElementById("root")!).render(<Demo/>);
