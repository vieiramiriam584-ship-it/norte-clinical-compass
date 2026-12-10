import { CLONIDINE_STUDY_PROFILE } from "@/lib/pharma/clonidine-reference";
import {useMemo, useState} from "react";
import type {Substance} from "@/lib/pharma/types";
import {canonicalExposureRoute} from "@/lib/pharma/dose-selection";
import {parseDoseNumber} from "@/lib/pharma/curve-engine";
import {dailyDoseActive,hasEffectCurve, isCommunityEffectWindow, readDailyDoses, type DailyDose, type DailyTimelineSeries} from "@/lib/engine/daily-timeline";
import {stamp} from "./TimeNavigation";

export const quantity=(d:DailyDose)=>d.is_unknown_dose?"quantidade desconhecida":[d.amount,d.unit].filter(Boolean).join(" ");
export const percent=(v:number|null)=>v===null?"—":v>0&&v<.01?"<1%":v<1&&v>=.995?">99%":Math.round(v*100)+"%";

function elapsedLabel(minutes:number){
  if(minutes<1)return "menos de 1 min";
  const whole=Math.floor(minutes);
  return whole<60?whole+" min":Math.floor(whole/60)+" h"+(whole%60?" "+whole%60+" min":"");
}

type Props={
  series:DailyTimelineSeries; substance?:Substance; layer:"effects"|"pk"|"observations"; color:string;
  cursor:number; inspectedId:string; onInspect:(d:DailyDose)=>void; onLayer:(layer:"effects"|"pk")=>void;
   chartValue:number|null; windowScale:boolean; yesterday?:number|null; simple?:boolean;
};

export function DailyDoseCard({series:s,substance,layer,color,cursor,inspectedId,onInspect,onLayer,chartValue,windowScale,yesterday,simple=false}:Props){
  const [expanded,setExpanded]=useState(false);
  const rows=useMemo(()=>layer==="observations"?[]:readDailyDoses(s,cursor,layer),[s,cursor,layer]);
  const started=rows.filter(row=>row.minutes>=0);
  const contributing=started.filter(row=>layer!=="observations"&&dailyDoseActive(s,row.dose.id,cursor,layer));
  const selected=contributing.find(row=>row.dose.id===inspectedId);
  const row=selected??contributing[0];
  const effect=row?.window;
  const community=isCommunityEffectWindow(effect);
  const partialEffect=!!effect&&!hasEffectCurve(effect);
  const curveMissing=row&&(layer==="pk"?!row.pk:!hasEffectCurve(effect??null));
  const known=contributing.filter(reading=>reading.graphValue!==null);
  const totals=new Map<string,{unit:string;value:number}>();
  let unknownTotals=0;
  for(const reading of contributing){
    const dose=reading.dose,amount=parseDoseNumber(dose.amount),unit=dose.unit.trim();
    if(dose.is_unknown_dose||dose.is_dose_estimate||amount===null||!unit){unknownTotals++;continue;}
    const key=unit.toLocaleLowerCase("pt-BR"),current=totals.get(key);
    totals.set(key,{unit,value:(current?.value??0)+amount});
  }
  const totalText=[...totals.values()].map(total=>total.value.toLocaleString("pt-BR",{maximumFractionDigits:6})+" "+total.unit).join(" · ");
  const strongest=known.reduce<(typeof rows)[number]|undefined>((best,r)=>!best||r.graphValue! > best.graphValue! ? r : best,undefined);
  const source=layer==="pk"?row?.pk?.profile.modelSource||row?.pk?.profile.source:effect?.source;
  const hasPk=!!row?.pk;
  const form=row ? substance?.formulations?.find(f=>f.id===row.dose.formulation_id&&canonicalExposureRoute(f.route??"")===canonicalExposureRoute(row.dose.route)) : undefined;
  const profileLink=substance?"/substancias/"+encodeURIComponent(substance.id)+(form?"?aba=pk&formulacao="+encodeURIComponent(form.id):"?aba=formulacoes"):"/exposicoes";
  const seriesLabel=layer==="pk"?s.summed?s.exploratory?"Soma PK estimada · hipótese linear":"Soma PK com superposição documentada":"Maior contribuição individual · sem soma":"Maior traçado de fases neste horário";
  const doseLabel=layer==="pk"?hasPk?row?.pk?.kind==="proxy"?"Aproximação temporal PK":"Exposição PK modelada":"Tomada registrada · PK não calculada":
    community?"Referência comunitária · índice temporal visual":partialEffect?"Referências temporais · intensidade indeterminada":effect?"Fases de efeito do perfil":"Tomada registrada · fases não calculadas";
  const title=selected?"Tomada selecionada":"Última tomada";
  const recorded=s.doses.filter(d=>Date.parse(d.at)<=cursor).at(-1);
  return <article className="min-w-0 space-y-2 rounded-xl border bg-background p-3" style={{borderTopColor:color,borderTopWidth:3}}>
    <div><h4 className="text-sm font-semibold">{s.name}</h4><p className="text-xs text-muted-foreground">{[s.formulation,s.route].filter(Boolean).join(" · ")||"Apresentação e via não informadas"}</p></div>
    {layer==="observations"?<p className="text-xs">{recorded?"Última tomada · "+quantity(recorded)+" · "+stamp(Date.parse(recorded.at)):"Sem tomada registrada até este instante."}</p>:<>
      {row?<div className="rounded-lg bg-muted/30 p-2.5" aria-label="Leitura desta tomada">
        <p className="text-xs font-semibold">{title} · {quantity(row.dose)} · {stamp(row.at)}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">Leitura em {stamp(cursor)}{row.minutes>=0&&" · "+elapsedLabel(row.minutes)+" após a tomada"}</p>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-2"><strong className="text-2xl tabular-nums" aria-label="Percentual do pico desta tomada">{percent(row.fraction)}</strong>
          <span className="text-xs">{row.fraction===null?"Sem percentual estimável":layer==="pk"?"do pico de exposição desta tomada":"do pico do traçado desta tomada"}</span></div>
        <p className="mt-1 text-xs">{row.phase}</p>
      </div>:<p className="text-xs">Sem tomada registrada até este instante.</p>}
      {contributing.length>0&&<p className="text-xs"><strong>Total administrado nas tomadas ativas listadas:</strong> {totalText||"quantidade indeterminada"}{unknownTotals>0&&` · ${unknownTotals} sem quantidade comparável`}. Não é a quantidade presente no organismo.</p>}
      {row&&<p className="text-[11px] text-muted-foreground">{doseLabel}</p>}
      {layer==="effects"&&row?.fraction!=null&&<p className="text-[11px] text-muted-foreground">100% marca a altura máxima do modelo. A intensidade percebida é registrada no check-in.</p>}
      {curveMissing&&<div className="space-y-1 rounded-lg bg-muted/30 p-2 text-xs">
        <p>{layer==="pk"?(s.effects.find(e=>e.dose.id===row.dose.id)?.pkIssue||"Sem perfil PK compatível com esta tomada."):partialEffect?"A fonte documenta horários. A amplitude entre eles permanece indeterminada.":"Faltam fases para esta apresentação e via."}</p>
        {layer==="pk"&&effect&&<button type="button" className="text-primary underline" onClick={()=>onLayer("effects")}>{partialEffect?"Ver tempos documentados":"Ver curva de efeitos"}</button>}
        {layer==="effects"&&hasPk&&<button type="button" className="text-primary underline" onClick={()=>onLayer("pk")}>Ver exposição PK</button>}
      </div>}
      {!simple&&known.length>0&&(contributing.length>1||layer==="pk")&&<div className="border-l-2 border-muted-foreground/30 pl-2 text-xs" aria-label="Leitura conjunta do gráfico">
        <span className="font-medium">{seriesLabel}</span>
        <p><strong className="tabular-nums">{percent(chartValue)}</strong> · {layer==="effects"&&strongest?"tomada de "+stamp(strongest.at):
          windowScale?"% do máximo nesta janela":s.reference?"referência gráfica de "+s.reference.amount+" "+s.reference.unit:"pico próprio de cada traçado"}</p>
        {known.length<started.length&&<p className="text-muted-foreground">Com curva disponível em {known.length} de {started.length} tomadas.</p>}
      </div>}
      {contributing.length>1&&<details onToggle={event=>setExpanded(event.currentTarget.open)}><summary className="cursor-pointer text-xs font-medium">Tomadas que contribuem neste horário ({contributing.length})</summary>
        {expanded&&<ul className="mt-2 max-h-60 space-y-2 overflow-y-auto text-xs">{contributing.map(r=><li key={r.dose.id}>
          <button type="button" className="font-medium text-primary underline" onClick={()=>onInspect(r.dose)}>{stamp(r.at)} · {quantity(r.dose)}</button>
          <p>{r.fraction===null?"Sem percentual estimável":percent(r.fraction)+" do pico do próprio traçado"} · {r.phase}</p>
        </li>)}</ul>}
      </details>}
      {!simple&&yesterday!==undefined&&<p className="text-[11px] text-muted-foreground">Série ontem neste horário · {yesterday===null?"sem índice comparável":percent(yesterday)}</p>}
      {row&&<div className="flex flex-wrap gap-x-3 gap-y-2 text-xs">
        <button type="button" className="text-primary underline" onClick={()=>onInspect(row.dose)}>Revisar esta tomada</button>
        <a className="text-primary underline" href={profileLink}>{!substance?"Revisar exposição":community&&layer==="effects"?"Editar fases pessoais":"Revisar perfil de curva"}</a>
      </div>}
      {layer==="pk"&&row?.pk?.profile.id===CLONIDINE_STUDY_PROFILE.id&&<p className="text-xs text-muted-foreground">Referência plasmática populacional · Dollery et al., cinco voluntários. O percentual usa o pico do desenho desta tomada.</p>}
      {source&&/^https?:\/\/\S+$/.test(source)&&<a href={source} target="_blank" rel="noreferrer" className="block text-xs text-primary underline">{community&&/psychonautwiki/i.test(source)?"Fonte: PsychonautWiki/Journal":"Consultar fonte do perfil"}</a>}
      {source&&<details className="text-xs"><summary className="cursor-pointer text-muted-foreground">{community&&layer==="effects"?"Tempos e limites desta referência":"Origem e limites do modelo"}</summary>
        <div className="mt-1 space-y-1 break-words">{!/^https?:\/\/\S+$/.test(source)&&<p>{source}</p>}
          {layer==="effects"&&effect?<><p>{effect.detail}</p>{effect.schematic&&<p>{effect.schematic.explanation}</p>}{effect.otherSources?.filter(ref=>/^https?:\/\/\S+$/.test(ref.url)).map(ref=><a key={ref.url} className="block text-primary underline" href={ref.url} target="_blank" rel="noreferrer">{ref.label}</a>)}</>:<p>{row?.pk?.profile.limitations}</p>}
        </div>
      </details>}
    </>}
  </article>;
}
