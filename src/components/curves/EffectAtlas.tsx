import type {Substance} from "@/lib/pharma/types";
import {canonicalExposureRoute} from "@/lib/pharma/dose-selection";
import {RegulatoryLabel} from "@/components/substances/RegulatoryLabel";
import {clinicalEffectReference} from "@/lib/engine/clinical-forecast";
import { useEffect, useMemo, useState } from "react";
import { Section } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { buildPdModels } from "@/lib/engine/curves";
import { effectsAt, effectLevel, levels, regions, type EffectAtTime } from "@/lib/engine/effect-atlas";
import { fmtDateTime } from "@/lib/format";

function EffectList({items}:{items:EffectAtTime[]}) {
  return <ul className="divide-y divide-border">{items.map(({model:m,direction,phase,score,targets,mechanism})=><li className="py-2 text-sm" key={m.key}>
    <strong>{m.effect}</strong> · {direction} · {levels[effectLevel(score)]!.label}
    <div className="text-xs text-muted-foreground">{m.substanceName} · dose de {fmtDateTime(new Date(m.startMs).toISOString())} · {phase}</div>
    <p className="mt-1 text-xs">{mechanism|| (targets.length?"Alvos da ficha: "+targets.join(", "):"Mecanismo não descrito na ficha.")}</p>
    <details className="mt-1 text-xs"><summary>Base da estimativa</summary>
      <p>Potencial de referência {m.intensity}/100 · índice no instante {score.toFixed(1)}/100. {m.kind==="perfil_pd"?"Cronologia específica do efeito.":"Cronologia geral da formulação aplicada ao potencial."}</p>
      <p>Fonte da cronologia: {m.source||"não informada na ficha"}.</p>
      {targets.length>0&&<p>Alvos cadastrados do medicamento: {targets.join(", ")}.</p>}
    </details></li>)}</ul>;
}

export function PotentialSummary({items,time,active=[]}:{items:EffectAtTime[];time:number;active?:{name:string;route:string;key:string;substance?:Substance}[]}){
  const grouped=new Map<string,EffectAtTime>();
  for(const item of items){
    const key=item.model.effect+"|"+item.direction;
    if(!grouped.has(key))grouped.set(key,item);
  }
  return <Section className="mt-4" title="O que pode ser percebido" description={fmtDateTime(new Date(time).toISOString())+" · Estimativa pelos potenciais cadastrados e pela fase de cada dose. A resposta individual pode variar."}>
    {active.map(s=>{
      const reference=clinicalEffectReference(s.name,s.route);
      const documented=s.substance?.qualitativeEffects;
      if(documented!==undefined){
        const applicable=documented.filter(e=>e.routes?.some(r=>canonicalExposureRoute(r)===canonicalExposureRoute(s.route)));
        return <article key={s.key} className="my-2 rounded-lg border p-3 text-sm"><strong>{s.name} · {s.route}</strong>
          {["terapêutico","adverso",...new Set(applicable.map(e=>e.role).filter(r=>r!=="terapêutico"&&r!=="adverso"))].map(role=>{
            const effects=applicable.filter(e=>e.role===role);
            return effects.length>0&&<details key={role} className="mt-2"><summary>{role==="terapêutico"?"Terapêuticos":role==="adverso"?"Adversos":role} ({effects.length})</summary>{effects.map(e=><div key={e.id} className="my-2 text-xs"><b>{e.name}</b> · {e.intensity===null?"magnitude sem estimativa":Number((e.intensity/20).toFixed(2))+"/5 de referência"}<p>{e.evidence} {e.temporal}</p><p className="break-words">{e.source}</p></div>)}</details>;
          })}
          {!applicable.length&&<p className="text-xs">Sem efeito específico desta via na ficha.</p>}
          <RegulatoryLabel name={s.substance?.generic||s.name} route={s.route}/>
        </article>;
      }
      if(!reference)return <RegulatoryLabel key={s.key} name={s.substance?.generic||s.name} route={s.route}/>;
      return reference&&<div key={s.key} className="my-2 rounded-lg border p-2 text-sm"><strong>{s.name} · {s.route}</strong><p>{reference.effects.join(" · ")}</p><p className="text-xs">Intensidade individual sem medida. {reference.source&&<a className="underline" href={reference.source.url}>{reference.source.label}</a>}</p></div>;
    })}
    {items.length?<><p className="text-sm">{[...grouped.values()].slice(0,5).map(i=>(i.direction==="Aumenta"?"Possível aumento de ":i.direction==="Reduz"?"Possível redução de ":i.direction==="Variável"?"Resposta variável quanto a ":"Possível efeito associado a ")+i.model.effect.toLocaleLowerCase("pt-BR")+" — "+i.model.substanceName+" em "+i.phase+" · índice do modelo "+Math.round(i.score)+"/100").join(". ")+ "."}</p>
      <details className="mt-2"><summary className="text-sm">Ver contribuições por administração ({items.length})</summary><EffectList items={items}/></details></>
    :<p className="text-sm">Sem índice numérico por efeito para este instante.</p>}
  </Section>;
}

const shapes:Record<typeof regions[number]["id"],string>={
 frontal:"M26 123 Q11 92 35 63 Q49 42 79 38 Q87 55 73 74 Q81 84 63 99 Q53 119 26 123Z",
 striatum:"M94 105 Q106 87 132 90 Q149 92 144 101 Q138 106 123 104 Q108 103 102 116 Q94 122 94 105Z",
 amygdala:"M119 134 Q125 123 138 128 Q149 133 141 143 Q127 151 119 140Z",
 brainstem:"M159 130 Q166 126 177 133 L178 153 Q180 162 189 171 L198 198 L183 201 L170 176 Q150 161 158 148Z",
 cerebellum:"M182 143 Q195 126 218 128 Q240 131 245 147 Q249 162 230 175 Q207 186 191 173 Q180 164 182 143Z"
};
export function BrainAtlas(){
  const {ws,data}=useApp();
  const [now,setNow]=useState(Date.now);
  const [selected,setSelected]=useState<typeof regions[number]["id"]|null>(null);
  useEffect(()=>{const id=window.setInterval(()=>setNow(Date.now()),30000);return ()=>window.clearInterval(id);},[]);
  const profiles=useMemo(()=>buildPdModels(ws,data,ws.doses.filter(d=>!d.archived&&!d.hidden_in_timeline).map(d=>d.id)),[ws,data]);
  const items=useMemo(()=>effectsAt(profiles.models,ws,now),[profiles,ws,now]);
  const regionItems=regions.map(region=>({region,items:items.filter(i=>i.regionIds.includes(region.id))}));
  const active=regionItems.find(g=>g.region.id===selected)??regionItems.find(g=>g.items.length)??regionItems[0]!;
  return <Section className="mt-4" title="Mapa cerebral funcional" description={"Agora · "+fmtDateTime(new Date(now).toISOString())+" · Associação entre funções cerebrais e potenciais das doses registradas."}>
    <div className="grid items-start gap-4 md:grid-cols-2">
      <div><svg viewBox="0 15 270 200" className="mx-auto w-full max-w-md" role="group" aria-label="Vista lateral esquemática com estruturas profundas em projeção">
        <path fill="#e8edf0" stroke="#667785" strokeWidth="2" d="M24 122 Q8 105 18 80 Q22 56 47 43 Q64 27 85 30 Q108 16 129 25 Q152 19 174 30 Q204 29 224 48 Q248 61 250 87 Q260 107 244 126 Q234 139 211 142 Q192 145 167 137 Q142 160 116 159 Q94 164 77 148 Q53 147 50 127 Q31 134 24 122Z"/>
        <g fill="none" stroke="#b3bfc5" strokeWidth="2"><path d="M83 50 Q102 39 107 58 T133 65 M129 37 Q150 48 146 63 M156 73 Q171 59 189 69 T218 65 M190 93 Q207 79 233 93 M66 126 Q82 110 95 124 M149 118 Q171 108 184 117 M81 67 Q90 80 85 91"/></g>
        {regionItems.map(({region,items:matches})=><path key={region.id} d={shapes[region.id]} tabIndex={0} role="button" aria-label={region.name+" · "+levels[effectLevel(matches[0]?.score??0)]!.label} aria-pressed={active.region.id===region.id}
          fill={levels[effectLevel(matches[0]?.score??0)]!.color} stroke={active.region.id===region.id?"#243b53":"#697d88"} strokeWidth={active.region.id===region.id?3:1.4}
          className="cursor-pointer" onMouseEnter={()=>setSelected(region.id)} onFocus={()=>setSelected(region.id)} onClick={()=>setSelected(region.id)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setSelected(region.id);}}}><title>{region.name}</title></path>)}
      </svg><p className="text-center text-xs text-muted-foreground">Vista lateral esquemática · estruturas profundas em projeção</p>
      <div className="mt-3 flex flex-wrap gap-2">{levels.map(l=><span key={l.label} className="flex items-center gap-1 text-xs"><i className="size-3 rounded border border-slate-500" style={{background:l.color}}/>{l.label}</span>)}</div></div>
      <div><h3 className="font-semibold">{active.region.name}</h3><p className="mb-2 text-sm text-muted-foreground">{active.region.function}</p>
        {active.items.length?<EffectList items={active.items}/>:<p className="text-sm">Sem contribuição modelada para esta região neste horário.</p>}
        <div className="mt-3 flex flex-wrap gap-1">{regionItems.map(g=><button key={g.region.id} className="rounded border px-2 py-1 text-xs" aria-pressed={active.region.id===g.region.id} onClick={()=>setSelected(g.region.id)}>{g.region.name}</button>)}</div></div>
    </div>
    <p className="mt-3 text-xs text-muted-foreground">A cor representa o maior índice de efeito associado à função, em escala ilustrativa. Inclui efeitos que aumentam ou reduzem uma função. Atividade neuronal e ocupação de receptores não foram medidas. Branco também pode indicar dados insuficientes.</p>
    <details className="mt-2 text-xs"><summary>Cobertura e referências anatômicas</summary>
      <p>{items.filter(i=>!i.regionIds.length).length} contribuição(ões) sem associação neste mapa. {profiles.unavailable.length} combinação(ões) de exposição e efeito sem modelo disponível.</p>
      <a href="https://www.nimh.nih.gov/news/media/2023/get-to-know-your-brain" className="underline">NIMH · anatomia funcional</a> · <a href="https://irp.nida.nih.gov/wp-content/uploads/2019/12/NIDA_DrugsBrainsAddiction_2018.pdf" className="underline">NIDA · circuitos de recompensa, estresse e controle executivo</a>
    </details>
  </Section>;
}
