import {useServerFn} from "@tanstack/react-start";
import {identifyTimingField} from "@/lib/ai/interpret.functions";
import {useEffect,useState} from "react";
import {toast} from "sonner";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {useMutate,updateRow,type CurveRow} from "@/lib/db/workspace";
import {useVersionedDraft} from "./use-versioned-draft";
import {ProfileAuditPanel} from "./ProfileAuditPanel";
import type {FormulationRow} from "@/lib/db/workspace";
import {fillEmptyMethylphenidateNasalTiming,METHYLPHENIDATE_NASAL_REFERENCE,type MethylphenidateIdentity} from "@/lib/pharma/methylphenidate-nasal-reference";
import {
 TIME_UNITS,TEMPORAL_FIELDS,type TemporalField,type TimeUnit,
 timeUnitsOf,convertToMinutes,temporalFieldValue,temporalDisplayPair,
 hasDocumentedTemporalInterval,isOptionalTemporalFieldActive,
 validateTemporalRanges,describeTemporalCompleteness
} from "@/lib/pharma/temporal-ranges";

const CORE_PK=["tmax","absorption_lag"];
const CORE_EFFECT=["effect_onset","come_up","peak_duration","offset_duration"];
const EXTRA_EFFECT=["plateau","after_effects","effect_duration","subjective_total"];
const EDITORIAL_FIELDS=[
 ["Onset","onset","min"],["Come-up","comeup","min"],["Peak · duração","peak","min"],
 ["Offset · duração","offset","h"],["Total editorial","total","h"],["After-effects","afterEffects","h"],
] as const;
const initialVisibility = (row:CurveRow):Record<string,boolean> =>
 Object.fromEntries(TEMPORAL_FIELDS.map(f=>[f.key,CORE_EFFECT.includes(f.key)||isOptionalTemporalFieldActive(row,f)]));

function IntervalField({field,row,enabled,onToggle,onRange,onUnitChange}:{
 field:TemporalField;row:CurveRow;enabled:boolean;onToggle:(enabled:boolean)=>void;
 onRange:(bound:"min"|"max",value:number|null)=>void;onUnitChange:(unit:TimeUnit)=>void;
}){
 const unit=timeUnitsOf(row.timeline_units)[field.key]??field.defaultUnit;
 const values=temporalDisplayPair(row,field.key,unit);
 const recorded=hasDocumentedTemporalInterval(row,field.key);
 const renderBound=(bound:"min"|"max")=><Input
   aria-label={field.label+" "+(bound==="min"?"mínimo":"máximo")}
   inputMode="decimal" type="number" min="0" step="any" value={values[bound]??""}
   placeholder={bound==="min"?"Mínimo":"Máximo"}
   onChange={e=>{
     if(e.target.value===""){onRange(bound,null);return;}
     const n=Number(e.target.value);
     if(Number.isFinite(n))onRange(bound,convertToMinutes(n,unit));
   }} className="mt-1 h-9"/>;
 return <div className="rounded-lg border border-border/75 bg-card p-3" data-testid={"temporal-field-"+field.key}>
   <div className="flex flex-wrap items-start justify-between gap-2">
     <div className="min-w-0 flex-1">
       {field.optional&&!CORE_EFFECT.includes(field.key)
       ?<label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
          <input aria-label={"Habilitar "+field.label} type="checkbox" checked={enabled}
           onChange={e=>onToggle(e.target.checked)} className="size-4 accent-primary"/>
          {field.label}
        </label>
       :<h4 className="text-sm font-semibold">{field.label}</h4>}
       <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{field.meaning}</p>
     </div>
     {field.optional&&<Badge variant="outline" className="text-[10px]">{recorded?"com dados":"opcional"}</Badge>}
   </div>
   {enabled && <div className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(68px,100px)] gap-2">
     <label className="text-xs text-muted-foreground">Mínimo{renderBound("min")}</label>
     <label className="text-xs text-muted-foreground">Máximo{renderBound("max")}</label>
     <label className="text-xs text-muted-foreground">Unidade
       <select aria-label={"Unidade de "+field.label} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-1 text-xs"
        value={unit} onChange={e=>onUnitChange(e.target.value as TimeUnit)}>
         {TIME_UNITS.map(u=><option key={u.value} value={u.value}>{u.value}</option>)}
       </select>
     </label>
   </div>}
   {!enabled && recorded && <p className="mt-2 text-xs text-muted-foreground">Valores históricos preservados; esta marcação apenas recolhe o editor e não apaga dados.</p>}
 </div>;
}

export function TemporalRangeEditor({row,expanded=false,simple=false,substance,preview,form}:{form?:FormulationRow;preview?:(row:CurveRow)=>import("react").ReactNode;row:CurveRow;expanded?:boolean;simple?:boolean;substance?:MethylphenidateIdentity}){
 const mutate=useMutate();
 const {draft,setDraft,dirty:changed,revision,stale,accept,reload}=useVersionedDraft(row);
 const [enabled,setEnabled]=useState<Record<string,boolean>>(()=>initialVisibility(row));
 const [saving,setSaving]=useState(false);
 useEffect(()=>{
  if(!changed)setEnabled(initialVisibility(row));
 },[row.id,row.updated_at]);
 const set=(changes:Partial<CurveRow>)=>setDraft(old=>({...old,...changes}));
 const setRange=(field:TemporalField,bound:"min"|"max",value:number|null)=>{
  set({[field.key+"_"+bound]:value} as Partial<CurveRow>);
 };
 const setUnit=(field:TemporalField,unit:TimeUnit)=>{
  // Values are canonically stored in minutes: changing display unit must never rewrite them.
  set({timeline_units:{...timeUnitsOf(draft.timeline_units),[field.key]:unit}});
 };
 const problems=validateTemporalRanges(draft);
 const completeness=describeTemporalCompleteness(draft);
 const filledCount=TEMPORAL_FIELDS.filter(f=>hasDocumentedTemporalInterval(draft,f.key)).length;
 const identify=useServerFn(identifyTimingField);
 const [request,setRequest]=useState(""),[finding,setFinding]=useState(false);
 const [suggested,setSuggested]=useState<string[]|null>(null),[guided,setGuided]=useState("");
 async function suggest(){
   setFinding(true);setGuided("");
   try{setSuggested((await identify({data:{text:request.trim()}})).fields);}
   catch{setSuggested([]);}finally{setFinding(false);}
 }
 const editorial=fillEmptyMethylphenidateNasalTiming(draft,substance);
 const hasCommunityTiming=(draft.effect_timeline_source??"").includes(METHYLPHENIDATE_NASAL_REFERENCE.sourceUrl)
  ||(draft.effect_timeline_source??"").includes(METHYLPHENIDATE_NASAL_REFERENCE.datasetUrl)
  ||(draft.effect_timeline_limitations??"").includes(METHYLPHENIDATE_NASAL_REFERENCE.provenanceMarker);
 const addEditorialReference=()=>{
  if(stale||!editorial.eligible||!editorial.filledFields.length)return;
  const next={...draft,...editorial.patch};
  setDraft(next);setEnabled(initialVisibility(next));
  toast.success("Referência adicionada ao rascunho. Revise os tempos e use Salvar intervalos para gravar.");
 };
 const save=async()=>{
  if(saving||stale)return;
  if(problems.length){toast.error(problems[0]);return;}
  const patch:Record<string,unknown>={
   timeline_units:timeUnitsOf(draft.timeline_units),
   source:draft.source,limitations:draft.limitations,
   effect_timeline_source:draft.effect_timeline_source,
   effect_timeline_confidence:draft.effect_timeline_confidence,
   effect_timeline_limitations:draft.effect_timeline_limitations,
   steady_state_source:draft.steady_state_source,
   ...(draft.confidence!==row.confidence?{confidence:draft.confidence}:{}),
   ...(draft.population!==row.population?{population:draft.population}:{}),
  };
  for(const field of TEMPORAL_FIELDS){
   patch[field.key+"_min"]=temporalFieldValue(draft,field.key,"min");
   patch[field.key+"_max"]=temporalFieldValue(draft,field.key,"max");
  }
  setSaving(true);
  try{
   const saved=await mutate(()=>updateRow("pk_curve_profiles",row.id,patch as never,revision));
   accept(saved);
   toast.success("Intervalos atualizados. Valores canônicos e unidades individuais preservados.");
  }catch(error){toast.error((error as Error).message)}
  finally{setSaving(false)}
 };
 const renderField=(key:string)=>{
  const field=TEMPORAL_FIELDS.find(f=>f.key===key);
  if(!field)return null;
  return <IntervalField key={field.key} field={field} row={draft} enabled={CORE_EFFECT.includes(field.key)||isOptionalTemporalFieldActive(draft,field,enabled[field.key])}
   onToggle={active=>setEnabled(old=>({...old,[field.key]:active}))}
   onRange={(bound,value)=>setRange(field,bound,value)}
   onUnitChange={unit=>setUnit(field,unit)}/>;
 };
 return <details open={expanded||undefined} className="rounded-xl border border-border bg-card/70 p-4" data-testid={"temporal-editor-"+row.id}>
  <summary className="cursor-pointer text-sm font-semibold">
   <span className="mr-2">{row.label||row.formulation||row.route||"Perfil de curva"}</span>
   <Badge variant="outline">{row.route||"via indefinida"}</Badge>
   <span className="ml-2 text-xs font-normal text-muted-foreground">{filledCount} intervalo(s) documentado(s) · editar</span>
  </summary>
  <p className="mt-3 text-sm text-muted-foreground">Campos mínimos/máximos e respectivas unidades são mantidos exatamente como você os cadastrou. A interface não converte, preenche nem apaga valores ao ser reorganizada; alterações de unidade modificam somente a exibição, preservando os minutos armazenados.</p>
  <div className="mt-3 flex flex-wrap gap-2">
   <Badge variant={completeness.pkReady&&!problems.length?"secondary":"outline"}>{completeness.pkReady&&!problems.length?"PK com parâmetros":"PK incompleta"}</Badge>
   <Badge variant={completeness.pdReady&&!problems.length?"secondary":"outline"}>{completeness.pdReady&&!problems.length?"Fases preenchidas · fonte declarada":"Cronologia parcial"}</Badge>
  </div>
  <fieldset disabled={saving} className="mt-5 space-y-5">
   <ProfileAuditPanel row={draft} form={form}/>
   <details className="rounded-lg border p-3"><summary className="cursor-pointer font-medium">Descrever uma correção</summary>
     <label className="mt-2 block text-sm">O que deseja revisar?<Input maxLength={600} disabled={finding} value={request} onChange={e=>{setRequest(e.target.value);setSuggested(null);setGuided("");}} placeholder="Ex.: o declínio dos efeitos parece longo"/></label>
     <Button type="button" size="sm" variant="outline" className="my-2" disabled={finding||request.trim().length<2} onClick={()=>void suggest()}>{finding?"Interpretando…":"Identificar campo com IA"}</Button>
     {suggested!==null&&<p className="text-xs">{suggested.length?"Confira o campo sugerido e informe os limites do rascunho.":"Escolha o campo manualmente."}</p>}
     {suggested?.map(key=><Button key={key} type="button" size="sm" variant="outline" onClick={()=>setGuided(key)}>{TEMPORAL_FIELDS.find(f=>f.key===key)?.label}</Button>)}
     <label className="block text-xs">Campo a revisar<select className="mt-1 block rounded border bg-background p-2" value={guided} onChange={e=>setGuided(e.target.value)}><option value="">Selecionar campo</option>{TEMPORAL_FIELDS.map(f=><option key={f.key} value={f.key}>{f.label}</option>)}</select></label>
     {guided&&renderField(guided)}
   </details>
   {stale&&<div role="status" className="rounded border border-sev-moderate p-3 text-xs">Este perfil recebeu uma alteração enquanto você editava. Seu rascunho foi mantido. <Button type="button" size="sm" variant="outline" onClick={()=>{reload();setEnabled(initialVisibility(row));}}>Descartar rascunho e carregar versão atual</Button></div>}
   {editorial.eligible&&<section className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3" aria-label="Referência editorial intranasal">
     <div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">Tempos de referência · metilfenidato intranasal IR</h3><Badge variant="outline">{hasCommunityTiming?"Origem comunitária ou mista":"Comunitária · visual"}</Badge></div>
     <p className="text-xs leading-relaxed text-muted-foreground">Intervalos editoriais do PsychonautWiki e do dataset original do Journal. A altura do desenho é normalizada; eficácia, intensidade individual e PK permanecem dimensões separadas.</p>
     <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
       {EDITORIAL_FIELDS.map(([label,key,unit])=>{const range=METHYLPHENIDATE_NASAL_REFERENCE.durationsMinutes[key];const divisor=unit==="h"?60:1;return <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="font-medium">{range.min/divisor}–{range.max/divisor} {unit}</dd></div>})}
     </dl>
     <p className="text-xs leading-relaxed">A soma das fases é 170–345 min e diverge do total editorial de 120–240 min. O rascunho preserva essa discrepância para revisão; o total não encurta as fases automaticamente.</p>
     <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs"><a className="underline" href={METHYLPHENIDATE_NASAL_REFERENCE.sourceUrl} target="_blank" rel="noreferrer">Página de referência</a><a className="underline" href={METHYLPHENIDATE_NASAL_REFERENCE.datasetUrl} target="_blank" rel="noreferrer">Dataset e versão consultados</a></div>
     <p className="text-xs text-muted-foreground">{editorial.filledFields.length?editorial.filledFields.length+" limite(s) vazio(s) disponível(is) para completar no rascunho.":"Nenhum limite vazio compatível para completar."} {editorial.preservedFields.length>0&&editorial.preservedFields.length+" limite(s) existente(s) preservado(s)."} Fonte e limitações comunitárias acompanham o preenchimento; a gravação usa o botão Salvar intervalos.</p>
     <p className="text-xs leading-relaxed">A confiança anteriormente cadastrada é preservada, mas não valida os campos comunitários. Após o preenchimento, a origem comunitária ou mista fica explícita e esses tempos continuam sendo apenas uma referência visual.</p>
     {!!editorial.conflicts.length&&<div role="status" className="space-y-1 text-xs">{editorial.conflicts.map(message=><p key={message}>{message}</p>)}</div>}
     <Button type="button" variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal text-center" disabled={stale||!editorial.filledFields.length} onClick={addEditorialReference}>Preencher campos temporais vazios no rascunho</Button>
   </section>}
   <section>
     <h3 className="mb-1 text-sm font-semibold">1. Linha do tempo de efeitos</h3>
     <p className="mb-3 text-xs text-muted-foreground">Preencha mínimo, máximo e unidade. Onset é tempo desde a administração; subida, pico e declínio são durações de fases. Campos desconhecidos permanecem vazios.</p>
     <div className="grid gap-2 lg:grid-cols-2">{CORE_EFFECT.map(renderField)}</div>
     <div className="mt-2 grid gap-2 lg:grid-cols-2">{(simple?["effect_duration"]:EXTRA_EFFECT).map(renderField)}</div>
   </section>
   <section>
     <h3 className="mb-1 text-sm font-semibold">2. Eliminação e uso repetido</h3>
     <div className="grid gap-2 lg:grid-cols-2">{(simple?["half_life"]:["half_life","steady_state"]).map(renderField)}</div>
     {!simple&&enabled.steady_state&&<label className="mt-3 block text-xs">Fonte do estado de equilíbrio
       <Input className="mt-1" value={draft.steady_state_source} onChange={e=>set({steady_state_source:e.target.value})} placeholder="Referência específica"/>
     </label>}
   </section>
   <section>
     <h3 className="mb-1 text-sm font-semibold">3. Farmacocinética plasmática</h3>
     <p className="mb-3 text-xs text-muted-foreground">Tmax não é pico subjetivo. Na via IV não há Tmax de absorção extravascular; não preencha um valor artificial.</p>
     <div className="grid gap-2 lg:grid-cols-2">{(simple?["tmax"]:CORE_PK).map(renderField)}</div>
   </section>
   {simple&&<details className="rounded-lg border border-border/70 p-3">
     <summary className="cursor-pointer text-sm font-semibold">Mais intervalos: lag, platô, cauda residual e equilíbrio</summary>
     <div className="mt-3 grid gap-2 lg:grid-cols-2">{["absorption_lag","plateau","after_effects","subjective_total","steady_state"].map(renderField)}</div>
     {enabled.steady_state&&<label className="mt-3 block text-xs">Fonte do estado de equilíbrio<Input className="mt-1" value={draft.steady_state_source} onChange={e=>set({steady_state_source:e.target.value})} placeholder="Referência específica"/></label>}
   </details>}
   <details className="rounded-lg border border-border/70 p-3">
     <summary className="cursor-pointer text-sm font-semibold">Fontes, limitações e notas técnicas</summary>
     <div className="mt-3 grid gap-3 md:grid-cols-2">
       <label className="text-xs">Fonte PK<Input className="mt-1" value={draft.source} onChange={e=>set({source:e.target.value})} placeholder="Bula regulatória, artigo, DOI"/></label>
       <label className="text-xs">Confiança PK cadastrada<select className="mt-1 block w-full rounded border bg-background p-2" value={draft.confidence??""} onChange={e=>set({confidence:e.target.value})}><option value="">Não informada</option>{[...new Set([draft.confidence,"verificado","parcial","nao_verificado"].filter(Boolean))].map(v=><option key={v} value={v}>{v}</option>)}</select></label>
       <label className="text-xs">População / condição PK<Input className="mt-1" value={draft.population??""} onChange={e=>set({population:e.target.value})}/></label>
       <label className="text-xs">Confiança da cronologia cadastrada<select className="mt-1 block w-full rounded border bg-background p-2" value={draft.effect_timeline_confidence??""} onChange={e=>set({effect_timeline_confidence:e.target.value})}><option value="">Não informada</option>{[...new Set([draft.effect_timeline_confidence,"verificado","parcial","nao_verificado"].filter(Boolean))].map(v=><option key={v} value={v}>{v}</option>)}</select></label>
       <label className="text-xs">Fonte cronologia PD<Input className="mt-1" value={draft.effect_timeline_source} onChange={e=>set({effect_timeline_source:e.target.value})} placeholder="Fonte e condição estudada"/></label>
       <label className="text-xs md:col-span-2">Limitações PK<Textarea className="mt-1" rows={2} value={draft.limitations} onChange={e=>set({limitations:e.target.value})}/></label>
       <label className="text-xs md:col-span-2">Limitações PD<Textarea className="mt-1" rows={2} value={draft.effect_timeline_limitations} onChange={e=>set({effect_timeline_limitations:e.target.value})}/></label>
     </div>
   </details>
   {changed&&<section className="space-y-2 rounded border p-3 text-sm" aria-label="Alterações no rascunho">
     <strong>Antes de salvar</strong>
     {TEMPORAL_FIELDS.filter(f=>["min","max"].some(k=>row[(f.key+"_"+k) as keyof CurveRow]!==draft[(f.key+"_"+k) as keyof CurveRow])).map(f=>{
       const range=(r:CurveRow)=>["min","max"].map(k=>r[(f.key+"_"+k) as keyof CurveRow]??"—").join("–");
       return <p key={f.key}>{f.label} · {range(row)} → {range(draft)} min</p>;
     })}
     {!problems.length&&!stale&&preview?.(draft)}
   </section>}
   {!!problems.length&&<div role="alert" className="rounded-lg border border-destructive/40 p-2 text-xs text-destructive">{problems.map(x=><p key={x}>{x}</p>)}</div>}
   <div className="flex flex-wrap items-center justify-between gap-3">
     <p className="max-w-xl text-xs text-muted-foreground">
       {!completeness.pkReady?completeness.missingPk:""} {!completeness.pdReady?completeness.missingPd:""}
       {" "}Ocultar uma fase opcional não remove dados já registrados.
     </p>
     <Button disabled={!changed||saving||stale||!!problems.length} onClick={()=>void save()}>{saving?"Salvando…":"Salvar intervalos"}</Button>
   </div>
  </fieldset>
 </details>;
}
