import {useEffect,useState} from "react";
import {toast} from "sonner";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {useMutate,updateRow,type CurveRow} from "@/lib/db/workspace";
import {
 TIME_UNITS,TEMPORAL_FIELDS,type TemporalField,type TimeUnit,
 timeUnitsOf,convertToMinutes,temporalFieldValue,temporalDisplayPair,
 hasDocumentedTemporalInterval,isOptionalTemporalFieldActive,
 validateTemporalRanges,describeTemporalCompleteness
} from "@/lib/pharma/temporal-ranges";

const CORE_PK = ["tmax","half_life"];
const CORE_EFFECT = ["effect_onset","peak_duration","effect_duration"];
const PHASES = ["come_up","plateau","offset_duration","after_effects","subjective_total"];
const extraGroup = (field:TemporalField) => field.key==="absorption_lag" || PHASES.includes(field.key);
const initialVisibility = (row:CurveRow):Record<string,boolean> =>
 Object.fromEntries(TEMPORAL_FIELDS.map(f=>[f.key,isOptionalTemporalFieldActive(row,f)]));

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
       {field.optional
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
   {enabled && <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_120px]">
     <label className="text-xs text-muted-foreground">Mínimo{renderBound("min")}</label>
     <label className="text-xs text-muted-foreground">Máximo{renderBound("max")}</label>
     <label className="col-span-2 text-xs text-muted-foreground sm:col-span-1">Unidade
       <select aria-label={"Unidade de "+field.label} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
        value={unit} onChange={e=>onUnitChange(e.target.value as TimeUnit)}>
         {TIME_UNITS.map(u=><option key={u.value} value={u.value}>{u.label}</option>)}
       </select>
     </label>
   </div>}
   {!enabled && recorded && <p className="mt-2 text-xs text-muted-foreground">Valores históricos preservados; esta marcação apenas recolhe o editor e não apaga dados.</p>}
 </div>;
}

export function TemporalRangeEditor({row}:{row:CurveRow}){
 const mutate=useMutate();
 const [draft,setDraft]=useState<CurveRow>(row);
 const [enabled,setEnabled]=useState<Record<string,boolean>>(()=>initialVisibility(row));
 const [saving,setSaving]=useState(false);
 useEffect(()=>{
  setDraft(row);
  setEnabled(initialVisibility(row));
 },[row.id,row.updated_at]);
 const set=(changes:Partial<CurveRow>)=>setDraft(old=>({...old,...changes}));
 const setRange=(field:TemporalField,bound:"min"|"max",value:number|null)=>{
  set({[field.key+"_"+bound]:value} as Partial<CurveRow>);
 };
 const setUnit=(field:TemporalField,unit:TimeUnit)=>{
  // Values are canonically stored in minutes: changing display unit must never rewrite them.
  set({timeline_units:{...timeUnitsOf(draft.timeline_units),[field.key]:unit}});
 };
 const changed=JSON.stringify(draft)!==JSON.stringify(row);
 const problems=validateTemporalRanges(draft);
 const completeness=describeTemporalCompleteness(draft);
 const filledCount=TEMPORAL_FIELDS.filter(f=>hasDocumentedTemporalInterval(draft,f.key)).length;
 const save=async()=>{
  if(problems.length){toast.error(problems[0]);return;}
  const patch:Record<string,unknown>={
   timeline_units:timeUnitsOf(draft.timeline_units),
   source:draft.source,limitations:draft.limitations,
   effect_timeline_source:draft.effect_timeline_source,
   effect_timeline_confidence:draft.effect_timeline_confidence,
   effect_timeline_limitations:draft.effect_timeline_limitations,
   steady_state_source:draft.steady_state_source,
  };
  for(const field of TEMPORAL_FIELDS){
   patch[field.key+"_min"]=temporalFieldValue(draft,field.key,"min");
   patch[field.key+"_max"]=temporalFieldValue(draft,field.key,"max");
  }
  setSaving(true);
  try{
   await mutate(()=>updateRow("pk_curve_profiles",row.id,patch as never));
   toast.success("Intervalos atualizados. Valores canônicos e unidades individuais preservados.");
  }catch(error){toast.error((error as Error).message)}
  finally{setSaving(false)}
 };
 const renderField=(key:string)=>{
  const field=TEMPORAL_FIELDS.find(f=>f.key===key);
  if(!field)return null;
  return <IntervalField key={field.key} field={field} row={draft} enabled={isOptionalTemporalFieldActive(draft,field,enabled[field.key])}
   onToggle={active=>setEnabled(old=>({...old,[field.key]:active}))}
   onRange={(bound,value)=>setRange(field,bound,value)}
   onUnitChange={unit=>setUnit(field,unit)}/>;
 };
 return <details className="rounded-xl border border-border bg-card/70 p-4" data-testid={"temporal-editor-"+row.id}>
  <summary className="cursor-pointer text-sm font-semibold">
   <span className="mr-2">{row.label||row.formulation||row.route||"Perfil de curva"}</span>
   <Badge variant="outline">{row.route||"via indefinida"}</Badge>
   <span className="ml-2 text-xs font-normal text-muted-foreground">{filledCount} intervalo(s) documentado(s) · editar</span>
  </summary>
  <p className="mt-3 text-sm text-muted-foreground">Registre valores somente quando documentados. Opcional não significa inexistente; não é obrigatório preencher todas as fases. Alterar a unidade não altera o tempo físico.</p>
  <div className="mt-3 flex flex-wrap gap-2">
   <Badge variant={completeness.pkReady&&!problems.length?"secondary":"outline"}>{completeness.pkReady&&!problems.length?"PK com parâmetros":"PK incompleta"}</Badge>
   <Badge variant={completeness.pdReady&&!problems.length?"secondary":"outline"}>{completeness.pdReady&&!problems.length?"Fases documentadas para o modelo":"Cronologia parcial"}</Badge>
  </div>
  <div className="mt-5 space-y-5">
   <section>
     <h3 className="mb-1 text-sm font-semibold">Parâmetros farmacocinéticos (PK)</h3>
     <p className="mb-3 text-xs text-muted-foreground">Tmax plasmático e meia-vida terminal não descrevem, isoladamente, intensidade ou duração dos efeitos.</p>
     <div className="grid gap-3 lg:grid-cols-2">{CORE_PK.map(renderField)}</div>
   </section>
   <section>
     <h3 className="mb-1 text-sm font-semibold">Cronologia dos efeitos (PD / experiência)</h3>
     <p className="mb-3 text-xs text-muted-foreground">Onset, duração do pico e duração clínica são grandezas diferentes. Marque as medidas disponíveis.</p>
     <div className="grid gap-3 lg:grid-cols-2">{CORE_EFFECT.map(renderField)}</div>
   </section>
   <details className="rounded-lg border border-border/70 p-3">
     <summary className="cursor-pointer text-sm font-semibold">Fases complementares e lag de absorção <span className="font-normal text-muted-foreground">(opcionais)</span></summary>
     <p className="my-3 text-xs text-muted-foreground">Come-up, platô, declínio, cauda residual e lag de absorção só precisam ser registrados quando relevantes e definidos pela fonte.</p>
     <div className="grid gap-3 lg:grid-cols-2">{TEMPORAL_FIELDS.filter(extraGroup).map(f=>renderField(f.key))}</div>
   </details>
   <details className="rounded-lg border border-border/70 p-3">
     <summary className="cursor-pointer text-sm font-semibold">Estado de equilíbrio e administração repetida <span className="font-normal text-muted-foreground">(opcional)</span></summary>
     <p className="my-3 text-xs text-muted-foreground">Steady state depende de regime, cinética e população; não é efeito de dose isolada nem calculado automaticamente.</p>
     {renderField("steady_state")}
     <label className="mt-3 block text-xs">Fonte do estado de equilíbrio
       <Input className="mt-1" value={draft.steady_state_source} onChange={e=>set({steady_state_source:e.target.value})}
        placeholder="Bula, estudo, DOI ou referência específica"/>
     </label>
   </details>
   <details className="rounded-lg border border-border/70 p-3">
     <summary className="cursor-pointer text-sm font-semibold">Fontes, limitações e notas técnicas</summary>
     <div className="mt-3 grid gap-3 md:grid-cols-2">
       <label className="text-xs">Fonte PK<Input className="mt-1" value={draft.source} onChange={e=>set({source:e.target.value})} placeholder="Bula regulatória, artigo, DOI"/></label>
       <label className="text-xs">Fonte cronologia PD<Input className="mt-1" value={draft.effect_timeline_source} onChange={e=>set({effect_timeline_source:e.target.value})} placeholder="Fonte e condição estudada"/></label>
       <label className="text-xs md:col-span-2">Limitações PK<Textarea className="mt-1" rows={2} value={draft.limitations} onChange={e=>set({limitations:e.target.value})}/></label>
       <label className="text-xs md:col-span-2">Limitações PD<Textarea className="mt-1" rows={2} value={draft.effect_timeline_limitations} onChange={e=>set({effect_timeline_limitations:e.target.value})}/></label>
     </div>
   </details>
   {!!problems.length&&<div role="alert" className="rounded-lg border border-destructive/40 p-2 text-xs text-destructive">{problems.map(x=><p key={x}>{x}</p>)}</div>}
   <div className="flex flex-wrap items-center justify-between gap-3">
     <p className="max-w-xl text-xs text-muted-foreground">
       {!completeness.pkReady?completeness.missingPk:""} {!completeness.pdReady?completeness.missingPd:""}
       {" "}Ocultar uma fase opcional não remove dados já registrados.
     </p>
     <Button disabled={!changed||saving||!!problems.length} onClick={()=>void save()}>{saving?"Salvando…":"Salvar intervalos"}</Button>
   </div>
  </div>
 </details>;
}
