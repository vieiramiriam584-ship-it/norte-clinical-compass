import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {catalogue,targetFromText,type Target} from "@/lib/engine/treatment-checkin";
export function TargetPicker({value,choices=[],change}:{value:Target[];choices?:Target[];change:(v:Target[])=>void}){
 const [text,setText]=useState(""),[direction,setDirection]=useState<"up"|"down">("down");
 const all=[...new Map([...catalogue,...choices,...value].map(t=>[t.key,t])).values()];
 const draft=targetFromText(text),known=all.find(t=>t.key===draft.key);
 const candidate=known??{...draft,direction,question:direction==="up"?"Quanto conseguiu realizar o objetivo “"+text.trim()+"”?":draft.question};
 return <fieldset className="space-y-2 rounded border p-3 sm:col-span-2"><legend>Sintomas-alvo</legend>
 <div className="flex flex-wrap gap-2">{value.map(t=><button key={t.key} type="button" className="rounded border px-2 text-xs" aria-label={"Remover "+t.label} onClick={()=>change(value.filter(x=>x.key!==t.key))}>{t.label} ×</button>)}</div>
 <select aria-label="Adicionar alvo do catálogo" value="" onChange={e=>{const t=all.find(t=>t.key===e.target.value);if(t)change([...value,t]);}}><option value="">Adicionar do catálogo…</option>{all.filter(t=>!value.some(x=>x.key===t.key)).map(t=><option key={t.key} value={t.key}>{t.label}</option>)}</select>
 <Input aria-label="Descrever sintoma-alvo" value={text} maxLength={160} placeholder="Ex.: dificuldade de iniciar tarefas" onChange={e=>setText(e.target.value)}/>
 {text.trim()&&<><p className="text-xs">{candidate.label} · {candidate.question}</p>{!known&&<label className="text-xs">Pontuação alta indica <select value={direction} onChange={e=>setDirection(e.target.value as "up"|"down")}><option value="down">maior dificuldade</option><option value="up">melhor capacidade</option></select></label>}
 <Button type="button" size="sm" disabled={!draft.key.replace("alvo_","")||value.some(t=>t.key===candidate.key)} onClick={()=>{change([...value,candidate]);setText("");}}>Confirmar alvo</Button></>}
 </fieldset>;
}
