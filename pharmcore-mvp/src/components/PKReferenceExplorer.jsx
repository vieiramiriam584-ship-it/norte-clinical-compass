import React, {useMemo,useState} from "react";
import {pkValid,proxyFraction} from "@/lib/pharmacology";
const hoursOptions=[12,24,48,72,168,336];
export default function PKReferenceExplorer({db}) {
 const [profileKey,setProfileKey]=useState("");
 const [duration,setDuration]=useState(48);
 const [cursor,setCursor]=useState(12);
 const profile=db.profiles.find(p=>p.key===profileKey)||db.profiles.find(pkValid)||db.profiles[0];
 const substance=db.substances.find(s=>s.key===profile?.substance_key);
 const valid=pkValid(profile);
 const maxT=duration;
 const w=800,h=265,p=38;
 const xx=t=>p+t/maxT*(w-2*p), yy=v=>h-p-v*(h-2*p);
 const values=useMemo(()=>valid?Array.from({length:241},(_,i)=>({t:maxT*i/240,y:proxyFraction(profile,maxT*i/240)})):[],[profile,maxT,valid]);
 const path=values.map((x,i)=>(i===0?"M":"L")+xx(x.t).toFixed(1)+" "+yy(x.y).toFixed(1)).join(" ");
 const t=Math.min(cursor,duration);
 return <section className="panel">
  <div className="panelhead"><h2>Explorador PK de referência</h2><p>Modelo ilustrativo normalizado, sem dados de paciente nem entrada de doses. Por apresentação e via.</p></div>
  <div className="chart-bar" style={{flexWrap:"wrap"}}>
   <label style={{flex:2,minWidth:230}}>Apresentação e via
    <select value={profile?.key||""} onChange={e=>setProfileKey(e.target.value)} aria-label="Perfil farmacocinético">
     {db.profiles.map(q=><option key={q.key} value={q.key}>{db.substances.find(s=>s.key===q.substance_key)?.name||q.substance_key} · {q.route} · {q.formulation}</option>)}
    </select>
   </label>
   <label>Horizonte (h)<select value={duration} onChange={e=>{const n=Number(e.target.value);setDuration(n);setCursor(t=>Math.min(n,t));}}>{hoursOptions.map(h=><option value={h} key={h}>{h} h</option>)}</select></label>
  </div>
  {valid?<div>
   <div className="chart-container"><svg className="chart-svg" viewBox="0 0 800 265" role="img" aria-label="Curva PK populacional ilustrativa normalizada, 0 a 100%">
     <rect x={p} y={p} width={w-2*p} height={h-2*p} fill="#0b1018"/>
     {[0,.25,.5,.75,1].map(v=><g key={v}><line x1={p} x2={w-p} y1={yy(v)} y2={yy(v)} stroke="#293441" strokeDasharray="3 5"/><text x={p-8} y={yy(v)+4} textAnchor="end" fontSize="11" fill="#8fa6ba">{Math.round(v*100)}</text></g>)}
     {Array.from({length:7},(_,i)=>{const v=duration*i/6;return <g key={i}><line x1={xx(v)} x2={xx(v)} y1={p} y2={h-p} stroke="#293441" strokeDasharray="3 6"/><text x={xx(v)} y={h-12} textAnchor="middle" fontSize="11" fill="#91a1b1">{Math.round(v)} h</text></g>})}
     <path d={path} fill="none" stroke="#38bdf8" strokeWidth="3" vectorEffect="non-scaling-stroke"/>
     <line x1={xx(t)} x2={xx(t)} y1={p} y2={h-p} stroke="#f8fafc" strokeWidth="1.6"/>
     <circle cx={xx(t)} cy={yy(proxyFraction(profile,t))} r="5" fill="#f8fafc"/>
    </svg></div>
   <div className="chart-slider"><span>Hora {t.toFixed(1)}</span><input type="range" min="0" max={duration} step=".25" value={t} onChange={e=>setCursor(Number(e.target.value))}/><strong>{(100*proxyFraction(profile,t)).toFixed(1)}% relativo</strong></div>
  </div>:<div className="warning-small"><strong>Curva indisponível</strong><p>Não há Tmax e meia-vida sustentados pelo mesmo perfil/rota ou a via não é aprovada. O aplicativo não preenche valores fictícios.</p></div>}
  <div className="muted-box">
    <p><strong>{substance?.name||"Substância"}</strong> · {profile?.formulation||"—"} · {profile?.route||"—"} · {profile?.release||"—"}</p>
    <p>Tmax: {profile?.tmax_low_h==null?"não documentado":profile.tmax_low_h+"–"+profile.tmax_high_h+" h"} · Meia-vida: {profile?.half_life_low_h==null?"não documentada":profile.half_life_low_h+"–"+profile.half_life_high_h+" h"}</p>
    <p>{profile?.limitations||"Dados incompletos."}</p>
    {profile?.source_pk&&<a className="source" href={profile.source_pk} target="_blank" rel="noreferrer">Fonte do perfil farmacocinético ↗</a>}
  </div>
  <p className="disclaimer">A curva usa uma subida matemática ilustrativa até o Tmax médio e um decaimento por meia-vida média. Não estima concentração (ng/mL), AUC, biodisponibilidade, Ki, ocupação de receptores, início ou duração clínica de efeitos e não é adequada para decisões de dose.</p>
 </section>
}