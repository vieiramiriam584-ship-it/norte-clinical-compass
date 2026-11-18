import {useEffect,useState} from "react";
import {toast} from "sonner";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {useMutate,updateRow,type CurveRow} from "@/lib/db/workspace";
import {
 TIME_UNITS,TEMPORAL_FIELDS,type TemporalField,type TimeUnit,
 timeUnitsOf,convertToMinutes,convertFromMinutes,temporalFieldValue,
 validateTemporalRanges,describeTemporalCompleteness
} from "@/lib/pharma/temporal-ranges";

function RangeField({field,row,onChange,onUnitChange}:{field:TemporalField;row:CurveRow;
 onChange:(bound:"min"|"max",v:number|null)=>void;onUnitChange:(u:TimeUnit)=>void}){
 const unit=timeUnitsOf(row.timeline_units)[field.key]??field.defaultUnit;
 const renderBound=(bound:"min"|"max")=>{
  const value=convertFromMinutes(temporalFieldValue(row,field.key,bound),unit);
  return <Input aria-label={field.label+" "+(bound==="min"?"mínimo":"máximo")}
   inputMode="decimal" type="number" min="0" step="any" value={value??""}
   placeholder={bound==="min"?"Mínimo":"Máximo"}
   onChange={e=>{
    const s=e.target.value;
    if(s===""){onChange(bound,null);return;}
    const n=Number(s);
    if(Number.isFinite(n))onChange(bound,convertToMinutes(n,unit));
   }} className="h-9"/>;
 };
 return <div className="rounded-lg border border-border/75 bg-card p-3">
  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
   <h4 className="text-sm font-semibold">{field.label} {field.optional&&<span className="text-xs font-normal text-muted-foreground">(opcional)</span>}</h4>
   <select aria-label={"Unidade de "+field.label} className="h-9 rounded-md border border-input bg-background px-2 text-xs"
    value={unit} onChange={e=>onUnitChange(e.target.value as TimeUnit)}>
    {TIME_UNITS.map(u=><option key={u.value} value={u.value}>{u.label}</option>)}
   </select>
  </div>
  <div className="grid grid-cols-2 gap-2">
   <label className="text-xs text-muted-foreground">Mínimo{renderBound("min")}</label>
   <label className="text-xs text-muted-foreground">Máximo{renderBound("max")}</label>
  </div>
  <p className="mt-2 text-[11px] text-muted-foreground">{field.meaning}</p>
 </div>;
}

export function TemporalRangeEditor({row}:{row:CurveRow}){
 const mutate=useMutate();
 const [draft,setDraft]=useState<CurveRow>(row);
 const [saving,setSaving]=useState(false);
 useEffect(()=>setDraft(row),[row.id,row.updated_at]); // Preserve historical record until server confirms write.
 const set=(changes:Partial<CurveRow>)=>setDraft(old=>({...old,...changes}));
 const setRange=(field:TemporalField,bound:"min"|"max",value:number|null)=>{
  set({[field.key+"_"+bound]:value} as Partial<CurveRow>);
 };
 const setUnit=(field:TemporalField,unit:TimeUnit)=>{
  set({timeline_units:{...timeUnitsOf(draft.timeline_units),[field.key]:unit}});
 };
 const changed=JSON.stringify(draft)!==JSON.stringify(row);
 const problems=validateTemporalRanges(draft);
 const completeness=describeTemporalCompleteness(draft);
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
   toast.success("Intervalos salvos em minutos canônicos; unidades de exibição preservadas.");
  }catch(error){toast.error((error as Error).message)}
  finally{setSaving(false)}
 };
 const section=(group:"pk"|"subjective"|"chronic")=><div className="grid gap-3 sm:grid-cols-2">
  {TEMPORAL_FIELDS.filter(f=>f.group===group).map(f=><RangeField key={f.key} field={f} row={draft}
   onChange={(bound,value)=>setRange(f,bound,value)}
   onUnitChange={unit=>setUnit(f,unit)}/>)}
 </div>;
 return <details className="rounded-xl border border-border bg-card/70 p-4" data-testid={"temporal-editor-"+row.id}>
  <summary className="cursor-pointer text-sm font-semibold">
   <span className="mr-2">{row.label||row.formulation||row.route||"Perfil de curva"}</span>
   <Badge variant="outline">{row.route||"via indefinida"}</Badge>
   <Badge variant="outline" className="ml-1">{row.release||"liberação desconhecida"}</Badge>
   <span className="ml-2 text-xs font-normal text-muted-foreground">Editar tempos e unidades</span>
  </summary>
  <p className="mt-3 text-sm text-muted-foreground">Os valores podem ficar incompletos. Salvar rascunho não gera curva válida até documentar os componentes e suas fontes.</p>
  <div className="mt-3 flex flex-wrap gap-2 text-xs">
   <Badge variant={completeness.pkReady&&!problems.length?"secondary":"outline"}>{completeness.pkReady&&!problems.length?"PK com parâmetros":"PK incompleta"}</Badge>
   <Badge variant={completeness.pdReady&&!problems.length?"secondary":"outline"}>{completeness.pdReady&&!problems.length?"Fases descritas":"Cronologia subjetiva incompleta"}</Badge>
  </div>
  <div className="mt-5 space-y-3">
   <div><h3 className="mb-2 text-sm font-semibold">Farmacocinética (PK)</h3>{section("pk")}</div>
   <div>
    <h3 className="mb-2 mt-4 text-sm font-semibold">Equilíbrio com administração repetida</h3>
    <p className="mb-2 text-xs text-muted-foreground">Steady state é uma propriedade condicionada a regime, cinética e população, não o fim da ação de uma dose.</p>
    {section("chronic")}
    <label className="mt-2 block text-xs">Fonte específica do steady state
      <Input value={draft.steady_state_source} onChange={e=>set({steady_state_source:e.target.value})} placeholder="Bula, estudo, DOI ou URL; deixar em branco se não houver evidência"/>
    </label>
   </div>
   <div>
    <h3 className="mb-2 mt-4 text-sm font-semibold">Cronologia de efeitos (PD/experiência)</h3>
    <p className="mb-2 text-xs text-muted-foreground">Onset é atraso desde a administração; come-up, peak, platô e offset são durações de fases. O total e a cauda residual são intervalos independentes. Uma fonte comunitária descreve relatos, não PK plasmática nem resposta individual.</p>
    {section("subjective")}
   </div>
   <div className="grid gap-3 md:grid-cols-2">
    <label className="text-xs">Fonte farmacocinética (PK)
     <Input className="mt-1" value={draft.source} onChange={e=>set({source:e.target.value})} placeholder="Bula regulatória, DOI ou link direto"/>
    </label>
    <label className="text-xs">Fonte das fases subjetivas / PD
     <Input className="mt-1" value={draft.effect_timeline_source} onChange={e=>set({effect_timeline_source:e.target.value})} placeholder="Fonte e via específica"/>
    </label>
    <label className="text-xs md:col-span-2">Limitações PK
     <Textarea className="mt-1" rows={2} value={draft.limitations} onChange={e=>set({limitations:e.target.value})}/>
    </label>
    <label className="text-xs md:col-span-2">Limitações da cronologia de efeitos
     <Textarea className="mt-1" rows={2} value={draft.effect_timeline_limitations} onChange={e=>set({effect_timeline_limitations:e.target.value})}/>
    </label>
   </div>
   {!!problems.length&&<div role="alert" className="rounded-lg border border-destructive/40 p-2 text-xs text-destructive">{problems.map(x=><p key={x}>{x}</p>)}</div>}
   <div className="flex flex-wrap items-center justify-between gap-3">
    <p className="max-w-xl text-xs text-muted-foreground">{!completeness.pkReady?completeness.missingPk:""} {!completeness.pdReady?completeness.missingPd:""}</p>
    <Button disabled={!changed||saving||!!problems.length} onClick={()=>void save()}>{saving?"Salvando…":"Salvar intervalos"}</Button>
   </div>
  </div>
 </details>;
}
