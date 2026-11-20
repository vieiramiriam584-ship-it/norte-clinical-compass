import { useEffect, useMemo, useState } from "react";
import { buildPkSeries,pkValueAt } from "@/lib/engine/curves";
import { Section } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { estimateCurve, relativeCurveAt } from "@/lib/pharma/curve-engine";
import type { AppData } from "@/lib/pharma/types";
import { fmtDateTime } from "@/lib/format";

const known=[
  {pattern:/\bclonazepam\b/i,system:"GABA",target:"GABA-A",action:"Modulação alostérica positiva no sítio benzodiazepínico"},
  {pattern:/\b(?:venlafaxina|venlafaxine)\b/i,system:"Serotonina",target:"SERT",action:"Inibição da recaptação de serotonina"},
  {pattern:/\b(?:venlafaxina|venlafaxine)\b/i,system:"Noradrenalina",target:"NET",action:"Inibição da recaptação de noradrenalina, dependente da exposição"},
  {pattern:/\b(?:metadona|methadone)\b/i,system:"Opioide",target:"μ (MOR)",action:"Agonismo opioide μ"},
  {pattern:/\b(?:clonidina|clonidine)\b/i,system:"Noradrenalina",target:"α2",action:"Agonismo adrenérgico α2 central"},
];
export function actionsAt(data:AppData,time:number){
 const rows=data.logs.flatMap(log=>{
   const sub=data.substances.find(s=>s.id===log.substanceId);
   const at=Date.parse(log.at);
   if(!sub||!Number.isFinite(at)||at>time)return [];
   const est=estimateCurve(sub,log,time);
   if(est&&time>est.endMs)return [];
   if(!est&&time-at>86400000)return [];
   const candidates=sub.targetActions?.filter(t=>t.target.trim()&&t.action.trim()).map(t=>({target:t.target,system:t.system,action:t.action}))??[];
   const fallback=known.filter(k=>k.pattern.test(sub.name+" "+sub.generic));
   const mechanisms=candidates.length?candidates:fallback.length?fallback:sub.targets.map(target=>({target,system:sub.drugClass,action:sub.mechanism}));
   const usable=est&&!/psychonautwiki|erowid|tripsit|reddit/i.test(est.profile.source);
   const elapsed=(time-at)/60000;
   const score=usable?relativeCurveAt(est.profile,elapsed):null;
   const prior=usable?relativeCurveAt(est.profile,elapsed-60):null;
   return mechanisms.map(m=>({...m,name:sub.name,id:sub.id,doseId:log.id,at:log.at,amount:[log.amount,log.unit].join(" "),score,prior,
     profile:usable?est.profile.label+" · "+(est.profile.model==="first_order"?"primeira ordem":"aproximação temporal"):"Sem perfil temporal adequado"}));
 });
 const grouped=new Map<string,typeof rows>();
 for(const r of rows){const key=[r.id,r.target,r.action].join("|");const g=grouped.get(key)??[];g.push(r);grouped.set(key,g);}
 return [...grouped.values()].map(g=>g.sort((a,b)=>(b.score??-1)-(a.score??-1))).sort((a,b)=>(b[0]!.score??-1)-(a[0]!.score??-1));
}
export function TargetDashboard(){
 const {data,ws}=useApp(),[now,setNow]=useState(Date.now);
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),30000);return ()=>clearInterval(id);},[]);
 const groups=useMemo(()=>{const ids=new Set(ws.doses.filter(d=>!d.archived&&!d.hidden_in_timeline).map(d=>d.id));return actionsAt({...data,logs:data.logs.filter(l=>ids.has(l.id))},now);},[data,ws.doses,now]);
 const combined=useMemo(()=>{
   const ids=[...new Set(groups.flatMap(g=>g.map(r=>r.doseId)))];
   return buildPkSeries(data,ids,now).aggregates.map(s=>({key:s.key,name:s.label,value:pkValueAt(s,data,now),count:s.doseIds.length}));
 },[groups,data,now]);
 return <Section className="mt-4" title="Sistemas e alvos farmacológicos" description={fmtDateTime(new Date(now).toISOString())+" · Ordenados pela proximidade temporal ao pico de exposição de cada medicamento."}>
 <p className="mb-3 text-sm">100% corresponde ao pico do próprio perfil. A mesma exposição pode aparecer em vários alvos. A intensidade da ação no receptor e as concentrações de neurotransmissores e hormônios exigem dados específicos.</p>
 {!groups.length?<p className="text-sm">Sem exposições com alvos identificados no período.</p>:<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Sistema / alvo</th><th className="p-2">Medicamento e ação</th><th className="p-2">Exposição relativa agora</th></tr></thead>
 <tbody>{groups.map(g=>{const r=g[0]!;return <tr key={[r.id,r.target,r.action].join("|")} className="border-t align-top"><td className="p-2"><strong>{r.target}</strong><p className="text-xs">{r.system}</p></td>
 <td className="p-2"><strong>{r.name}</strong><p>{r.action}</p><details className="mt-1 text-xs"><summary>{g.length} administração(ões) considerada(s)</summary>{g.map((d,i)=><p key={i}>{fmtDateTime(d.at)} · {d.amount} · {d.profile}</p>)}</details></td>
 <td className="p-2">{r.score===null?"Indeterminada":<><strong>{Math.round(100*r.score)}%</strong><progress className="mx-1 w-16" value={r.score} max={1}/><p className="text-xs">{r.prior===null?"":Math.abs(r.score-r.prior)<.01?"Pouca variação em 1 h":r.score>r.prior?"Acima de 1 h atrás":"Abaixo de 1 h atrás"}</p></>}</td></tr>;})}</tbody></table></div>}
 {combined.length>0&&<div className="mt-3 rounded border p-2 text-sm"><strong>Exposição acumulada com modelo compatível</strong>{combined.map(s=><p key={s.key}>{s.name} · {s.count} doses · {s.value.toFixed(2)} vezes o pico de referência</p>)}</div>}
 <p className="mt-3 text-xs text-muted-foreground">Para doses repetidas, a tabela usa a tomada mais próxima do próprio pico em intensidade relativa. As quantidades e horários aparecem em cada linha. A modulação GABAérgica não é convertida em desconto sobre SERT ou NET. Hormônios só aparecem quando há alvo correspondente na ficha.</p></Section>;
}
