import type {AppData,DoseLog} from "@/lib/pharma/types";
import {matchCurveProfile} from "@/lib/pharma/curve-engine";
import {possibleSubjectivePhases,subjectiveWindows} from "@/lib/pharma/subjective-timeline";

const colors:Record<string,string>={
 onset:"bg-slate-500/40",comeup:"bg-sky-500/60",peak:"bg-fuchsia-500/60",
 plateau:"bg-indigo-500/60",offset:"bg-amber-500/60",after:"bg-gray-500/30",
};
const roundDuration=(n:number)=>n>=60?Number((n/60).toFixed(2))+" h":Number(n.toFixed(1))+" min";
export function SubjectiveTimelineAtCursor({data,logs,cursorMs}:{data:AppData;logs:DoseLog[];cursorMs:number}){
 const cards=logs.map(log=>{
  const substance=data.substances.find(s=>s.id===log.substanceId);
  const profile=substance?matchCurveProfile(substance,log):null;
  const windows=profile?.effectTimelineSource?subjectiveWindows(profile):[];
  return {log,profile,windows};
 }).filter(x=>x.profile&&x.windows.length>=3).slice(-8);
 if(!cards.length)return null;
 return <section className="rounded-xl border border-border bg-card p-4" aria-label="Fases de efeitos relatados">
  <h3 className="font-serif text-lg font-semibold">Cronologia subjetiva por via · informação não verificada</h3>
  <p className="mt-1 text-xs text-muted-foreground">Blocos indicam duração de fases conforme a fonte, com incerteza de início/fim. Não são curvas de concentração, probabilidade, potência, segurança ou ocupação de receptores; o cursor apenas consulta intervalos possíveis.</p>
  <div className="mt-3 space-y-4">
   {cards.map(({log,profile,windows})=>{
    const elapsed=(cursorMs-Date.parse(log.at))/60000;
    const possible=possibleSubjectivePhases(profile!,elapsed);
    const horizon=Math.max(1,...windows.map(w=>w.endMax),profile?.subjectiveTotalMax??0);
    const position=Math.min(100,Math.max(0,100*elapsed/horizon));
    return <article className="rounded-lg border border-border/80 p-3" key={log.id}>
     <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm font-semibold">{log.substanceName} · {log.route||"via não informada"} · {log.amount} {log.unit}</p>
      <span className="text-xs text-muted-foreground">{elapsed<0?"administração futura":roundDuration(elapsed)+" desde administração"}</span>
     </div>
     <div className="mt-2 relative h-8 rounded-md bg-muted/50">
      {windows.map(w=><div key={w.key}
       className={"absolute top-1 h-6 rounded "+(colors[w.key]||"bg-slate-500/40")}
       style={{left:(100*w.startMin/horizon)+"%",width:Math.max(0,100*(w.endMax-w.startMin)/horizon)+"%"}}
       title={w.label+": início "+roundDuration(w.startMin)+"–"+roundDuration(w.startMax)+", fim "+roundDuration(w.endMin)+"–"+roundDuration(w.endMax)}/>)}
      {elapsed>=0&&<div className="absolute -top-1 h-10 w-px bg-foreground shadow-sm" style={{left:position+"%"}} aria-label="Cursor temporal"/>}
     </div>
     <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
      {windows.map(w=><span className="text-[11px]" key={w.key}>
       <span className={"mr-1 inline-block size-2 rounded "+(colors[w.key]||"bg-slate-500/40")}/>
       {w.label}: {roundDuration(w.endMin-w.startMin)}–{roundDuration(w.endMax-w.startMax)}
      </span>)}
     </div>
     <p className="mt-2 text-xs">{elapsed<0?"Ainda não administrado.":possible.length
      ? "Fases temporalmente compatíveis: "+possible.join(" / ")+"."
      : "Fora das faixas subjetivas descritas; isso não exclui exposição PK, efeitos tardios ou risco clínico."}
     </p>
     <p className="mt-1 text-[11px] text-muted-foreground">Faixas de fases e duração total são relatos separados, nem sempre aditivos. Não extrapolar um tempo de experiência para Cmax, meia-vida ou steady state.</p>
     {profile?.effectTimelineSource?.startsWith("https://")&&
      <a className="mt-1 inline-block text-xs underline" href={profile.effectTimelineSource} target="_blank" rel="noreferrer">Fonte da cronologia · revisão necessária</a>}
    </article>;
   })}
  </div>
 </section>;
}
