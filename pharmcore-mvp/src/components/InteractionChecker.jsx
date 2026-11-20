import React, { useMemo, useState } from "react";
import { ShieldAlert, CheckCircle2, Search } from "lucide-react";

const level = {
  critica: {label:"Crítica",rank:0, tone:"#f87171"},
  alta: {label:"Alta",rank:1, tone:"#fb923c"},
  moderada: {label:"Moderada",rank:2, tone:"#facc15"},
  contextual: {label:"Contextual",rank:3, tone:"#93c5fd"},
  baixa: {label:"Baixa",rank:4, tone:"#86efac"},
};
const sortedPair = (a,b) => [a,b].sort().join("|");
export function findInteractionRules(keys, rules) {
  const ids = [...new Set(keys.filter(Boolean))];
  const pairs = [];
  for(let i=0; i<ids.length; i++) for(let j=i+1; j<ids.length; j++) {
    const found = rules.filter(r => sortedPair(r.a_key,r.b_key) === sortedPair(ids[i],ids[j]));
    pairs.push({a:ids[i], b:ids[j], rules:found});
  }
  return pairs;
}
export default function InteractionChecker({db, patientId}) {
  const [selected, setSelected] = useState([]);
  const [search, setSearch] = useState("");
  const treatments = db.treatments.filter(t=>t.patient_id===patientId && t.status!=="inativo");
  const currentKeys = [...new Set(treatments.map(t=>t.substance_key))];
  const names = Object.fromEntries(db.substances.map(s=>[s.key,s.name]));
  const pairs = useMemo(()=> findInteractionRules(selected,db.rules),[selected,db.rules]);
  const hits = pairs.flatMap(p=>p.rules.map(rule=>({...rule,a:p.a,b:p.b})))
    .sort((a,b)=>(level[a.severity]?.rank??9)-(level[b.severity]?.rank??9));
  const missing = pairs.filter(p=>p.rules.length===0);
  const toggle = k => setSelected(old=>old.includes(k)?old.filter(x=>x!==k):[...old,k]);
  return <div>
    <div className="page-title"><div><span className="eyebrow">PHARMCORE · MOTOR DE INTERAÇÕES</span><h1>Interações farmacológicas</h1><p>Verificação por pares, fundamentação mecanística, grau de evidência e monitorização. A ausência de regra não significa ausência de risco.</p></div></div>
    <div className="two-col">
      <section className="panel">
        <div className="panelhead"><h2>Selecionar medicamentos</h2><p>Escolha duas ou mais substâncias ou importe o tratamento do paciente selecionado.</p></div>
        <div className="stack">
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            <button className="secondary sm" onClick={()=>setSelected(currentKeys)} disabled={!currentKeys.length}>Carregar tratamento ({currentKeys.length})</button>
            <button className="secondary sm" onClick={()=>setSelected([])}>Limpar seleção</button>
          </div>
          <label className="search"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Filtrar substâncias" aria-label="Filtrar medicamentos"/></label>
          <div className="stack" style={{maxHeight:365,overflowY:"auto"}}>
            {db.substances.filter(s=>(s.name+" "+(s.aliases||[]).join(" ")).toLowerCase().includes(search.toLowerCase())).map(s=>
              <label key={s.key} className="list-row" style={{cursor:"pointer",gap:10}}>
                <input type="checkbox" checked={selected.includes(s.key)} onChange={()=>toggle(s.key)} style={{width:18,height:18,flexShrink:0}}/>
                <span><strong>{s.name}</strong><p>{s.drug_class}</p></span>
              </label>
            )}
          </div>
        </div>
      </section>
      <section className="panel">
        <div className="panelhead"><h2>Resultado da checagem</h2><p>{selected.length} substância(s) · {pairs.length} par(es) · {hits.length} interação(ões) documentada(s)</p></div>
        {selected.length<2?<div className="empty">Selecione pelo menos duas substâncias para comparar mecanismos e riscos.</div>:<div className="stack">
          {hits.map(r=><article key={r.id||r.key} className="muted-box" style={{borderLeft:"3px solid "+(level[r.severity]?.tone||"#a1a1aa")}}>
            <div className="tagline"><span className="tag" style={{color:level[r.severity]?.tone||"inherit"}}>{level[r.severity]?.label||r.severity||"Não classificada"}</span><span className="tag">{r.evidence_level||"Evidência não classificada"}</span></div>
            <h3 style={{marginTop:12}}>{names[r.a]||r.a} + {names[r.b]||r.b}</h3>
            <p><strong>{r.title}</strong></p>
            <p><strong>Mecanismo:</strong> {r.mechanism||"Não documentado"}</p>
            <p><strong>Relevância:</strong> {r.clinical_significance||"Requer avaliação especializada"}</p>
            <p><strong>Monitorização:</strong> {r.monitoring||"Não especificada"}</p>
            {r.source_url?<a className="source" href={r.source_url} target="_blank" rel="noreferrer">Ver fonte ↗</a>:<p className="alert-text">Sem fonte primária vinculada — revisão pendente.</p>}
          </article>)}
          {missing.map(({a,b})=><div key={a+b} className="warning-small"><strong>{names[a]||a} + {names[b]||b}</strong><p>Nenhuma regra revisada cadastrada para este par. Resultado indeterminado; não significa combinação segura.</p></div>)}
          <p className="disclaimer">O motor compara regras registradas no catálogo. Não determina risco absoluto, não contempla automaticamente comorbidades, doses, QTc ou parâmetros laboratoriais, nem substitui revisão médica ou farmacêutica.</p>
        </div>}
      </section>
    </div>
  </div>;
}