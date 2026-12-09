import {substanceFamily,routeFamily,clinicalEffectReference} from "@/lib/engine/clinical-forecast";
import {useState} from "react";
import {toast} from "sonner";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {Input} from "@/components/ui/input";
import {ConfirmButton,Section} from "@/components/kit";
import {ChildTable,RowDialog,type FieldSpec} from "@/components/forms";
import {TemporalRangeEditor} from "./TemporalRangeEditor";
import {type CurveRow,type FormulationRow,type Workspace,type PdProfileRow,type PkParamRow,deleteRow,insertRow,updateRow,useMutate} from "@/lib/db/workspace";
import {useVersionedDraft} from "./use-versioned-draft";
import {profilesForFormulation,initialFormulationProfile,linkFormulationProfile,pdRangeErrors} from "@/lib/pharma/formulation-workspace";
import {curveRowToProfile,substanceRowToLegacy} from "@/lib/db/adapter";
import {configuredEffectWindow} from "@/lib/engine/effect-window";
import {matchVisualCurveProfile,relativeCurveAt} from "@/lib/pharma/curve-engine";
import {visualPkProxyForDose} from "@/lib/engine/visual-pk-proxy";
import {validateCurveProfile} from "@/lib/pharma/pharmacology-validation";
import {schematicHeight} from "@/lib/engine/effect-schematic";
import {CONFIDENCE,PK_PARAMETERS,PD_ACTIONS,TARGET_TYPES,normalize} from "@/lib/domain";
import {productSpecOf} from "@/lib/pharma/product-spec";
import {LineChart,Line,XAxis,YAxis,Tooltip,ResponsiveContainer,CartesianGrid} from "recharts";

export function FormulationSelector({forms,value,onChange}:{forms:FormulationRow[];value:string;onChange:(id:string)=>void}){
 return <div className="mb-3 rounded-lg border bg-card p-3">
  <label className="grid gap-1 text-sm font-semibold">Apresentação em configuração
   <select aria-label="Apresentação em configuração" className="h-10 w-full rounded border bg-background px-2 text-sm" value={value} onChange={e=>onChange(e.target.value)}>
    {!forms.length&&<option value="">Nenhuma apresentação cadastrada</option>}
    {forms.map(f=><option key={f.id} value={f.id}>{[f.label||f.presentation,f.strength,f.route,f.release_type].filter(Boolean).join(" · ")}</option>)}
   </select>
  </label>
  <p className="mt-1 text-xs text-muted-foreground">O mesmo vínculo é usado nas abas Farmacocinética, Farmacodinâmica e Curvas. Não é necessário repetir via, nome ou liberação.</p>
 </div>;
}

function NasalStudy({form,ws}:{form:FormulationRow;ws:Workspace}){
 const substance=ws.substances?.find(s=>s.id===form.substance_id);
 if(routeFamily(form.route)!=="intranasal"||!substance)return null;
 const family=substanceFamily([substance.generic,substance.name].join(" "));
 if(family!=="metadona"&&family!=="metilfenidato")return null;
 return <Section title="Evidência em humanos por via intranasal">
  {family==="metadona"?<div className="space-y-2 text-sm">
    <p>Em estudo cruzado com oito voluntários saudáveis, Dale e colaboradores compararam solução aquosa nasal de metadona com administração oral e intravenosa em ocasiões distintas.</p>
    <dl className="grid gap-2 sm:grid-cols-2"><div><dt>Tmax plasmático médio</dt><dd>7,2 min (IC 95% da média: 4,2–10,6 min)</dd></div>
    <div><dt>Meia-vida terminal média</dt><dd>37,1 h (IC 95% da média: 29,1–45,2 h)</dd></div></dl>
    <p>Conversão do Tmax da tabela I: 0,12 h × 60 = 7,2 min. O intervalo expressa a precisão da média do grupo. A variação entre pacientes pode ser maior.</p>
    <p>O desfecho farmacodinâmico medido foi a miose. A apresentação estudada causou irritação nasal. Pico de sedação, depressão respiratória e duração individual do efeito permanecem indeterminados. A transferência desses parâmetros para comprimido ou pó carece de validação.</p>
    <a className="underline" href="https://doi.org/10.1067/mcp.2002.128386">Dale et al. · Clinical Pharmacology &amp; Therapeutics, 2002</a>
  </div>:<div className="space-y-2 text-sm">
    <p>Stoops e colaboradores avaliaram efeitos subjetivos, reforço e respostas fisiológicas após administração intranasal em humanos. Esses desfechos permitem documentar estimulação percebida e resposta cardiovascular. A melhora funcional do foco e seu horário de pico exigem avaliação própria.</p>
    <p>Para o comprimido de liberação imediata registrado por essa via, faltam parâmetros plasmáticos específicos suficientes para estimar conjuntamente biodisponibilidade, Cmax e Tmax individual. O perfil oral e os dados de liberação prolongada têm condições de absorção diferentes.</p>
    <p>Quando houver traçado comunitário, 100% indica o topo daquela referência temporal. Para comparar com o diário, registre separadamente o primeiro efeito, o melhor foco, o pico de estimulação e o retorno ao basal.</p>
    <div className="flex flex-wrap gap-3"><a className="underline" href="https://pubmed.ncbi.nlm.nih.gov/12927656/">Stoops et al. · estudo experimental</a><a className="underline" href="https://www.ncbi.nlm.nih.gov/books/NBK576550/">SAMHSA · limites da evidência farmacocinética</a></div>
  </div>}
 </Section>;
}

export function FormulationProfilePanel({form,curves,mode,ws,simple=false}:{simple?:boolean;form:FormulationRow;curves:CurveRow[];mode:"pk"|"pd"|"curvas";ws:Workspace}){
 const mutate=useMutate();
 const {bound,candidates}=profilesForFormulation(form,curves);
 const [choice,setChoice]=useState("");
 const [selected,setSelected]=useState("");
 const [busy,setBusy]=useState(false);
 const profile=bound.find(c=>c.id===selected)??(bound.length===1?bound[0]:undefined);
 async function configure(existing?:CurveRow){
  if(busy)return;
  setBusy(true);
  try{
   if(bound.length)throw Error("Esta apresentação já possui perfil vinculado.");
   const saved=await mutate(()=>existing?updateRow("pk_curve_profiles",existing.id,linkFormulationProfile(form,existing),existing.updated_at):insertRow("pk_curve_profiles",initialFormulationProfile(form)));
   setSelected(saved.id);toast.success("Perfil vinculado à apresentação.");
  }catch(e){toast.error((e as Error).message)}finally{setBusy(false)}
 }
 return <div className="space-y-3">
  <NasalStudy form={form} ws={ws}/>
  {!bound.length&&<Section title="Vincular perfil à apresentação" description="Use um perfil existente da mesma via ou crie um perfil vazio. Nenhum parâmetro será inventado.">
   {!!candidates.length&&<><label className="grid gap-1 text-sm">Perfis anteriores sem vínculo
    <select className="h-10 rounded border bg-background px-2" value={choice} onChange={e=>setChoice(e.target.value)}><option value="">Selecione o perfil correspondente</option>{candidates.map(c=><option key={c.id} value={c.id}>{[c.label,c.formulation,c.release].filter(Boolean).join(" · ")}</option>)}</select>
   </label><p className="my-2 text-xs text-muted-foreground">Confirme a identidade e o tipo de liberação antes de vincular. Os valores anteriores serão preservados.</p><Button disabled={!choice||busy} onClick={()=>void configure(candidates.find(c=>c.id===choice))}>Vincular perfil existente</Button></>}
   <Button className={candidates.length?"ml-2":""} variant={candidates.length?"outline":"default"} disabled={busy} onClick={()=>void configure()}>{candidates.length?"Criar perfil independente":"Configurar perfil desta apresentação"}</Button>
  </Section>}
  {bound.length>1&&<div className="rounded border p-3 text-sm"><p>Há múltiplos perfis vinculados. Escolha um para editar; o motor não fará uma seleção clínica arbitrária.</p><select className="mt-2 h-9 w-full rounded border bg-background" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Selecione</option>{bound.map(c=><option key={c.id} value={c.id}>{c.label||c.id}</option>)}</select></div>}
  {profile&&mode==="pk"&&<TemporalRangeEditor key={profile.id} row={profile} expanded simple={simple} preview={draft=><ProfilePreview profile={draft} original={profile} form={form} ws={ws} ambiguous={bound.length>1}/>} substance={ws.substances?.find(s=>s.id===form.substance_id)}/>}
  {mode==="pk"&&<details open={!simple||undefined} className="rounded border p-3"><summary className="cursor-pointer text-sm font-semibold">Biodisponibilidade e outros parâmetros ADME</summary><div className="mt-3"><AdmeEditor form={form} ws={ws}/></div></details>}
  {mode==="pd"&&<><details open={!simple||undefined} className="rounded border p-3"><summary className="cursor-pointer text-sm font-semibold">Alvos moleculares desta apresentação</summary><div className="mt-3"><TargetSelection form={form} ws={ws}/></div></details>{profile&&<PotentialProfiles key={profile.id} form={form} profile={profile} ws={ws} simple={simple}/>}</>}
  {profile&&mode==="curvas"&&<><ProfilePreview profile={profile} form={form} ws={ws} ambiguous={bound.length>1}/><details className="rounded border p-3"><summary className="cursor-pointer text-sm font-semibold">Editar intervalos compartilhados</summary><TemporalRangeEditor row={profile} expanded simple={simple} preview={draft=><ProfilePreview profile={draft} original={profile} form={form} ws={ws} ambiguous={bound.length>1}/>} substance={ws.substances?.find(s=>s.id===form.substance_id)}/></details></>}
 </div>;
}

function QuickAdmeRow({form,parameter,ws}:{form:FormulationRow;parameter:typeof PK_PARAMETERS[number];ws:Workspace}){
 const mutate=useMutate();
 const matching=ws.pkParams.filter(r=>r.substance_id===form.substance_id&&r.formulation_id===form.id&&r.parameter===parameter.key);
 const row=matching.length===1?matching[0]:undefined;
 const toDraft=(value?:PkParamRow)=>({id:form.id+":"+parameter.key,updated_at:value?.updated_at??"",recordId:value?.id??null,
  lo:value?.range_min==null?"":String(value.range_min),hi:value?.range_max==null?"":String(value.range_max),
  unit:value?.unit||parameter.unit,source:value?.source_text??"",valueNumeric:value?.value_numeric??null});
 const {draft,setDraft,baseline,dirty,revision,stale,accept,reload}=useVersionedDraft(toDraft(row));
 const {lo,hi,unit,source}=draft;
 const set=(patch:Partial<typeof draft>)=>setDraft(old=>({...old,...patch}));
 const [busy,setBusy]=useState(false);
 async function save(){
  if(busy)return;
  setBusy(true);try{
   if(stale)throw Error("Esta referência mudou durante a edição. Seu rascunho foi mantido; recarregue para comparar.");
   const min=lo.trim()===""?null:Number(lo),max=hi.trim()===""?null:Number(hi);
   if([min,max].some(v=>v!==null&&(!Number.isFinite(v)||v<0||(unit==="%"&&v>100)))||(min!==null&&max!==null&&min>max))throw Error("Confira os limites e a unidade.");
   if(!row&&min===null&&max===null)throw Error("Preencha pelo menos um limite.");
   if(baseline.valueNumeric!==null&&unit!==baseline.unit)throw Error("Há valor pontual com a unidade anterior. Edite a referência completa para evitar alterar sua interpretação.");
   const values={range_min:min,range_max:max,unit,source_text:source};
   const saved=await mutate(()=>baseline.recordId?updateRow("pharmacokinetic_parameters",baseline.recordId,values,revision):insertRow("pharmacokinetic_parameters",{...values,substance_id:form.substance_id,formulation_id:form.id,formulation_label:form.label,route:form.route,parameter:parameter.key,category:parameter.category,confidence:"desconhecida",data_nature:"nao_classificado"}));
   accept(toDraft(saved));
   toast.success(parameter.label+" salvo.");
  }catch(e){toast.error((e as Error).message)}finally{setBusy(false)}
 }
 if(matching.length>1)return <p className="text-xs text-muted-foreground">{parameter.label}: múltiplas referências; edite na tabela especializada abaixo.</p>;
 return <fieldset disabled={busy} className="rounded border p-2"><p className="text-sm font-medium">{parameter.label}</p><div className="mt-1 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(64px,90px)] gap-1">
 <Input aria-label={parameter.label+" mínimo"} placeholder="Mín." inputMode="decimal" type="number" step="any" value={lo} onChange={e=>set({lo:e.target.value})}/>
 <Input aria-label={parameter.label+" máximo"} placeholder="Máx." inputMode="decimal" type="number" step="any" value={hi} onChange={e=>set({hi:e.target.value})}/>
 <Input aria-label={parameter.label+" unidade"} value={unit} onChange={e=>set({unit:e.target.value})}/>
 </div><div className="mt-1 flex gap-1"><Input aria-label={parameter.label+" fonte"} placeholder="Fonte" value={source} onChange={e=>set({source:e.target.value})}/><Button variant="outline" size="sm" disabled={busy||!dirty} onClick={()=>void save()}>Salvar</Button></div>
 {stale&&<p role="status" className="mt-1 text-xs">A referência mudou; seu rascunho foi mantido. <button className="underline" onClick={reload}>Descartar rascunho e recarregar</button></p>}
 {baseline.valueNumeric!==null&&<p className="mt-1 text-xs text-muted-foreground">Valor pontual preservado: {baseline.valueNumeric} {baseline.unit}</p>}</fieldset>;
}

function AdmeEditor({form,ws}:{form:FormulationRow;ws:Workspace}){
 const rows=ws.pkParams.filter(p=>p.formulation_id===form.id&&p.substance_id===form.substance_id);
 const specs:FieldSpec[]=[
  {key:"parameter",label:"Parâmetro",type:"select",options:PK_PARAMETERS.filter(p=>!["tmax","elimination_half_life","steady_state"].includes(p.key)).map(p=>({value:p.key,label:p.label})),allowCustom:true},
  {key:"range_min",label:"Mínimo",type:"number"},{key:"range_max",label:"Máximo",type:"number"},{key:"unit",label:"Unidade",hint:"%, L/kg, L/h etc."},{key:"value_numeric",label:"Valor pontual (se aplicável)",type:"number"},{key:"value_text",label:"Descrição",type:"textarea"},
  {key:"source_text",label:"Fonte"},{key:"confidence",label:"Confiança",type:"select",options:[...CONFIDENCE]},{key:"limitations",label:"Condições / limitações",type:"textarea"}
 ];
 return <Section title="4. Parâmetros ADME desta apresentação" description="Biodisponibilidade, ligação proteica, Vd, clearance, metabolismo e demais dados. Tmax e meia-vida são registrados uma única vez na linha do tempo.">
  <div className="grid gap-2 md:grid-cols-2">{PK_PARAMETERS.filter(p=>["bioavailability","protein_binding","vd","clearance","cmax","absorption_half_life"].includes(p.key)).map(p=><QuickAdmeRow key={p.key} form={form} parameter={p} ws={ws}/>)}</div>
  <details className="mt-3"><summary className="cursor-pointer text-sm font-medium">Outros parâmetros e referências detalhadas</summary>
  <ChildTable table="pharmacokinetic_parameters" title="Parâmetro" rows={rows as never} specs={specs} defaults={{substance_id:form.substance_id,formulation_id:form.id,formulation_label:form.label,route:form.route,confidence:"desconhecida",data_nature:"nao_classificado"}}
   validate={v=>{const p=PK_PARAMETERS.find(x=>x.key===v.parameter);if(!v.parameter)return ["Escolha o parâmetro."];if(p){v.category=p.category;if(!v.unit)v.unit=p.unit;}const vals=[v.range_min,v.range_max,v.value_numeric].filter(x=>x!=null&&x!=="").map(Number);if(vals.some(x=>!Number.isFinite(x)||x<0||(v.unit==="%"&&x>100)))return ["Confira os valores e a unidade."];if(v.range_min!=null&&v.range_max!=null&&Number(v.range_min)>Number(v.range_max))return ["Mínimo maior que máximo."];return [];}}
   columns={[{key:"parameter",label:"Parâmetro",render:r=>PK_PARAMETERS.find(p=>p.key===r.parameter)?.label??String(r.parameter)},{key:"range",label:"Valor",render:r=>r.range_min!=null||r.range_max!=null?String(r.range_min??"—")+"–"+String(r.range_max??"—")+" "+String(r.unit??""):String(r.value_numeric??r.value_text??"—")+" "+String(r.unit??"")},{key:"source_text",label:"Fonte"}]}/>
 </details></Section>;
}

function TargetSelection({form,ws}:{form:FormulationRow;ws:Workspace}){
 const mutate=useMutate();
 const {draft,setDraft,revision,stale,accept,reload}=useVersionedDraft(form);
 const spec=productSpecOf(draft.product_spec);
 const all=ws.pdTargets.filter(t=>t.substance_id===form.substance_id);
 const raw=spec.pharmacodynamicTargetIds;
 const configured=Array.isArray(raw)?raw.filter((x):x is string=>typeof x==="string"):null;
 const ids=configured??all.map(t=>t.id);
 const context=typeof spec.pharmacodynamicContext==="string"?spec.pharmacodynamicContext:"";
 const setSpec=(patch:Record<string,unknown>)=>setDraft(old=>{
  const raw=old.product_spec&&typeof old.product_spec==="object"&&!Array.isArray(old.product_spec)?old.product_spec:{};
  return {...old,product_spec:{...raw,...patch} as never};
 });
 const [busy,setBusy]=useState(false);
 async function save(){
  if(busy)return;
  setBusy(true);try{
   if(draft.product_spec&&typeof draft.product_spec==="object"&&"version" in draft.product_spec&&draft.product_spec.version!==1)throw Error("Versão desconhecida do produto.");
   const raw=draft.product_spec&&typeof draft.product_spec==="object"&&!Array.isArray(draft.product_spec)?draft.product_spec:{};
   const saved=await mutate(()=>updateRow("substance_formulations",form.id,{product_spec:{...raw,pharmacodynamicTargetIds:ids,pharmacodynamicContext:context} as never},revision));
   accept(saved);
   toast.success("Contexto farmacodinâmico da apresentação salvo.");
  }catch(e){toast.error((e as Error).message)}finally{setBusy(false)}
 }
 return <Section title="Alvos desta apresentação" description="Selecione os alvos moleculares cadastrados para contextualizar esta apresentação. Via e formulação não alteram automaticamente a afinidade intrínseca.">
  <fieldset disabled={busy}>
  {stale&&<p role="status" className="mb-2 text-xs">A apresentação mudou enquanto você editava. Seu rascunho foi mantido. <button className="underline" onClick={reload}>Descartar rascunho e recarregar</button></p>}
  <RowDialog table="pharmacodynamic_targets" title="Novo alvo molecular" trigger={<Button size="sm" variant="outline">Adicionar alvo</Button>} defaults={{substance_id:form.substance_id,confidence:"desconhecida",role:"nao_definido"}} specs={[{key:"target",label:"Alvo"},{key:"target_type",label:"Tipo",type:"select",options:TARGET_TYPES},{key:"action",label:"Ação",type:"select",options:PD_ACTIONS,allowCustom:true},{key:"system",label:"Sistema"},{key:"source_text",label:"Fonte"}]} validate={v=>String(v.target??"").trim()?[]:["Informe o alvo."]}/>
  {all.length?all.map(t=><label key={t.id} className="flex items-center gap-2 border-b py-2 text-sm"><input type="checkbox" checked={ids.includes(t.id)} onChange={e=>setSpec({pharmacodynamicTargetIds:e.target.checked?[...ids,t.id]:ids.filter(x=>x!==t.id)})}/><span>{t.target} · {t.action||"ação não informada"}</span></label>):<p className="text-sm text-muted-foreground">Cadastre os alvos moleculares na seção de dados da substância abaixo.</p>}
  <label className="mt-3 block text-sm">Contexto farmacodinâmico desta apresentação<Input value={context} onChange={e=>setSpec({pharmacodynamicContext:e.target.value})} placeholder="Condição, diferenças documentadas, referência"/></label>
  <Button className="mt-2" disabled={busy} onClick={()=>void save()}>Salvar alvos da apresentação</Button>
 </fieldset></Section>;
}

function PotentialSlider({row,specs,validate,simple}:{row:PdProfileRow;specs:FieldSpec[];validate:(v:Record<string,unknown>)=>string[];simple:boolean}){
 const mutate=useMutate();
 const {draft,setDraft,dirty,revision,stale,accept,reload}=useVersionedDraft(row);
 const value=draft.peak_intensity;
 const valid=value===null||(Number.isInteger(value)&&value>=0&&value<=100);
 const [busy,setBusy]=useState(false);
 const setValue=(next:number|null)=>setDraft(old=>({...old,peak_intensity:next}));
 async function save(){
  if(busy||!valid)return;
  setBusy(true);
  try{const saved=await mutate(()=>updateRow("pd_effect_profiles",row.id,{peak_intensity:value},revision));accept(saved);toast.success("Potencial salvo.");}
  catch(e){toast.error((e as Error).message)}finally{setBusy(false)}
 }
 async function remove(){
  if(busy)return;
  setBusy(true);
  try{await mutate(()=>deleteRow("pd_effect_profiles",row.id));toast.success("Efeito removido desta apresentação.");}
  catch(e){toast.error((e as Error).message)}finally{setBusy(false)}
 }
 return <fieldset disabled={busy} className="rounded border p-3">
  <div className="flex justify-between gap-2 text-sm"><strong>{row.effect_name}</strong><label className="flex items-center gap-1"><Input aria-label={"Valor numérico de "+row.effect_name} className="w-20" type="number" min={0} max={100} step={1} placeholder="—" value={value??""} onChange={e=>setValue(e.target.value===""?null:Number(e.target.value))} aria-invalid={!valid}/> / 100</label></div>
  <input aria-label={"Intensidade de "+row.effect_name} aria-valuetext={value===null?"Não informado":String(value)} className="my-2 w-full accent-primary" type="range" min={0} max={100} value={value??0} onChange={e=>setValue(Number(e.target.value))}/>
  {value===null&&<p className="text-xs text-muted-foreground">Intensidade não informada.</p>}
  {row.source_text&&<p className="mb-2 break-words text-xs text-muted-foreground">Fonte / contexto: {row.source_text}</p>}
  {stale&&<p role="status" className="text-xs">Há uma versão mais recente deste efeito. Seu rascunho foi mantido. <button className="underline" onClick={reload}>Descartar rascunho e recarregar</button></p>}
  <div className="flex flex-wrap items-center justify-between gap-1"><Button type="button" size="sm" variant="ghost" onClick={()=>setValue(null)}>Não informado</Button><Button type="button" size="sm" variant="outline" disabled={busy||!valid||!dirty} onClick={()=>void save()}>{busy?"Salvando…":"Salvar intensidade"}</Button></div>
  {simple&&<div className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2">
   <RowDialog table="pd_effect_profiles" title={"Editar efeito: "+row.effect_name} row={row as unknown as Record<string,unknown>} specs={specs} validate={validate} trigger={<Button type="button" size="sm" variant="outline" disabled={dirty}>Editar detalhes</Button>}/>
   <ConfirmButton variant="ghost" title={"Remover "+row.effect_name+" desta apresentação?"} description="Os demais efeitos e os intervalos gerais da apresentação serão preservados." onConfirm={remove}>Remover efeito</ConfirmButton>
   {dirty&&<p className="w-full text-xs text-muted-foreground">Salve a intensidade antes de editar os demais detalhes.</p>}
  </div>}
 </fieldset>;
}
function PotentialProfiles({form,profile,ws,simple}:{simple:boolean;form:FormulationRow;profile:CurveRow;ws:Workspace}){
 const rows=ws.pdProfiles.filter(p=>p.substance_id===form.substance_id&&p.curve_profile_id===profile.id);
 const names=[...new Set(ws.effects.filter(e=>e.substance_id===form.substance_id&&!e.dose_entry_id).map(e=>e.effect_name))];
 const mutate=useMutate();
 const [name,setName]=useState("");
 const [rating,setRating]=useState("");
 const [source,setSource]=useState("");
 const [busy,setBusy]=useState(false);
 const intensity=rating===""?null:Number(rating);
 const substance=ws.substances?.find(s=>s.id===form.substance_id);
 const reference=clinicalEffectReference(substance?.generic||substance?.name||"",form.route);
 const duplicate=rows.some(r=>normalize(r.effect_name)===normalize(name.trim()));
 const canAdd=Boolean(name.trim())&&!duplicate&&(intensity===null||(Number.isInteger(intensity)&&intensity>=0&&intensity<=100));
 async function addEffect(){
   if(!canAdd||busy)return;
   setBusy(true);
   try {
     await mutate(()=>insertRow("pd_effect_profiles",{substance_id:form.substance_id,curve_profile_id:profile.id,effect_name:name.trim(),peak_intensity:intensity,source_text:source.trim(),confidence:"desconhecida"}));
     setName("");setRating("");setSource("");toast.success("Efeito adicionado à apresentação.");
   } catch(error){toast.error((error as Error).message);} finally {setBusy(false);}
 }
 const specs:FieldSpec[]=[{key:"effect_name",label:"Efeito",type:"text",hint:names.length?"Efeitos já cadastrados: "+names.join(", "):"Nome do efeito documentado"},{key:"category",label:"Categoria"},{key:"peak_intensity",label:"Intensidade relativa 0–100",type:"slider"},{key:"source_text",label:"Fonte / contexto"},{key:"confidence",label:"Confiança",type:"select",options:[...CONFIDENCE]},
 {key:"onset_min",label:"Início específico (min, opcional)",type:"number"},{key:"peak_start_min",label:"Início do pico (min)",type:"number"},{key:"peak_end_min",label:"Fim do pico (min)",type:"number"},{key:"offset_end_min",label:"Fim do declínio (min)",type:"number"},{key:"residual_end_min",label:"Fim residual (min)",type:"number"},{key:"limitations",label:"Limitações",type:"textarea"}];
 const validate=(v:Record<string,unknown>)=>[...(!String(v.effect_name??"").trim()?["Informe o efeito."]:[]),...pdRangeErrors(v),...(rows.some(r=>r.id!==v.id&&normalize(r.effect_name)===normalize(String(v.effect_name??"").trim()))?["Já existe um perfil para este efeito. Edite o existente."]:[])];
 return <Section title="Potenciais específicos da apresentação" description="Ajuste 0–100 por efeito. Se os tempos específicos ficarem vazios, o motor usa a cronologia geral deste perfil, sem assumir resposta individual.">
 <div className="grid gap-2 md:grid-cols-2">{rows.map(r=><PotentialSlider key={r.id} row={r} specs={specs} validate={validate} simple={simple}/>)}</div>
 {reference&&<div className="my-3 rounded-lg border p-3 text-sm"><strong>Efeitos descritos para revisão</strong>
   <p className="text-xs">{reference.effects.join(" ")} {reference.source&&<a className="underline" href={reference.source.url}>{reference.source.label}</a>}</p>
   {simple&&<div className="mt-2 flex flex-wrap gap-2">{reference.names.filter(n=>!rows.some(r=>normalize(r.effect_name)===normalize(n))).map(n=><Button key={n} type="button" variant="outline" size="sm" onClick={()=>{setName(n);setSource(reference.source?.url??"");setRating("");}}>{n}</Button>)}</div>}
 </div>}
 {simple?<form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();void addEffect();}}>
   <label>Efeito<Input value={name} onChange={e=>setName(e.target.value)} list={"effects-"+profile.id}/></label>
   <datalist id={"effects-"+profile.id}>{names.map(n=><option key={n} value={n}/>)}</datalist>
   <label>Intensidade (0–100)<Input type="number" min={0} max={100} step={1} value={rating} placeholder="Desconhecida" onChange={e=>setRating(e.target.value)}/></label>
   <label>Fonte ou contexto<Input value={source} onChange={e=>setSource(e.target.value)}/></label>
   <Button type="submit" disabled={!canAdd||busy}>Adicionar efeito</Button>
   {duplicate&&<p className="w-full text-xs">Este efeito já está na lista acima.</p>}
 </form>:<ChildTable table="pd_effect_profiles" title="Efeito" rows={rows as never} specs={specs} defaults={{substance_id:form.substance_id,curve_profile_id:profile.id,confidence:"desconhecida"}}
 validate={validate}
 columns={[{key:"effect_name",label:"Efeito"},{key:"peak_intensity",label:"0–100"},{key:"source_text",label:"Fonte"}]}/>}
 </Section>;
}

function previewModel(profile:CurveRow,form:FormulationRow,ws:Workspace){
 const p={...curveRowToProfile(profile),model:"temporal_proxy" as const,superpositionValidated:false};
 const problems=validateCurveProfile(p);
 const row=ws.substances.find(s=>s.id===form.substance_id);
 const substance=row?substanceRowToLegacy(row,ws):undefined;
 // A dry run of the same resolver used by the actual exposure screen. No dose or
 // patient history is created; no amount or dose-dependent scaling is inferred.
 const log={id:"preview-only",demo:false,substanceId:form.substance_id,substanceName:row?.name??"",formulationId:form.id,structuredProduct:true,route:form.route,formulation:form.label||form.presentation,at:"2026-01-01T00:00:00Z",amount:"",unit:"",context:"",notes:"",effects:""};
 const matched=substance?matchVisualCurveProfile(substance,log):null;
 const proxy=substance?visualPkProxyForDose(substance,log):null;
 const pk=Boolean(proxy&&matched?.id===profile.id);
 const pd=matched?.id===profile.id&&!problems.length?configuredEffectWindow(matched):null;
 const pkEnd=pk?p.tmaxMax!+4*p.halfLifeMax!:0;
 const pdEnd=pd?.end??0;
 return {p,problems,matched,pk,pd,proxy,pkEnd,pdEnd};
}

function ProfilePreview({profile,original,form,ws,ambiguous}:{profile:CurveRow;original?:CurveRow;form:FormulationRow;ws:Workspace;ambiguous:boolean}){
 const [focus,setFocus]=useState<"all"|"pk"|"pd">("all");
 const current=previewModel(profile,form,original?{...ws,curves:ws.curves.map(c=>c.id===profile.id?profile:c)}:ws);
 const before=original?previewModel(original,form,ws):null;
 const {problems,matched,pk,pd}=current;
 const hasPk=Boolean(pk||before?.pk),hasPd=Boolean(pd||before?.pd);
 const showPk=hasPk&&(!hasPd||focus!=="pd"),showPd=hasPd&&(!hasPk||focus!=="pk");
 const end=Math.max(showPk?Math.max(current.pkEnd,before?.pkEnd??0):0,showPd?Math.max(current.pdEnd,before?.pdEnd??0):0);
 const anchors=(m:typeof current)=>[...(m.pk?[(m.p.tmaxMin!+m.p.tmaxMax!)/2]:[]),...(m.pd?.schematic?.points.map(x=>x[0])??[])];
 const pkAt=(m:typeof current|null,t:number)=>showPk&&m?.pk&&m.proxy&&t<=m.pkEnd?relativeCurveAt(m.proxy.profile,t):undefined;
 const pdAt=(m:typeof current|null,t:number)=>showPd&&m?.pd?.schematic?schematicHeight(m.pd.schematic.points,t)??undefined:undefined;
 const points=end>0?[...new Set([...Array.from({length:161},(_,i)=>end*i/160),...anchors(current),...(before?anchors(before):[])])].filter(t=>t<=end).sort((a,b)=>a-b).map(t=>({t,pk:pkAt(current,t),pd:pdAt(current,t),savedPk:pkAt(before,t),savedPd:pdAt(before,t)})):[];
 const unit=end>=180?"h":"min";
 return <Section title={original?"Comparar perfil salvo e rascunho":"Prévia da apresentação selecionada"} description={original?"Mesma escala de tempo. Traço fino pontilhado: perfil salvo. Traço destacado: rascunho. Simulação relativa de uma tomada da apresentação atual.":"Forma relativa dos parâmetros salvos para uma tomada desta apresentação."}>
  <div className="mb-3 flex flex-wrap gap-2"><Badge variant="outline">Vínculo: {profile.formulation_id===form.id?"confirmado":"ausente"}</Badge><Badge variant="outline">{pk?"Proxy PK disponível":"PK incompleta / não aplicável"}</Badge><Badge variant="outline">{pd?"Cronologia configurada":"Cronologia incompleta"}</Badge></div>
  {!matched&&<p className="text-sm text-destructive">O mesmo resolvedor das exposições não encontrou um perfil único. Confira o vínculo e a via antes de registrar.</p>}
  {ambiguous&&<p className="text-sm text-destructive">Múltiplos perfis vinculados: a exposição ainda pode ficar ambígua.</p>}
  {problems.map(x=><p key={x} className="text-sm text-destructive">{x}</p>)}
  {!pk&&<p className="text-xs text-muted-foreground">PK: confira Tmax e meia-vida com os dois limites e fonte apropriada à via. IV não usa Tmax de absorção.</p>}
  {!pd&&<p className="text-xs text-muted-foreground">Cronologia: confira onset, come-up, pico e declínio, com mínimo e máximo de cada fase.</p>}
  {hasPk&&hasPd&&<div role="group" aria-label="Escala temporal da prévia" className="mt-3 flex gap-2">{(["all","pk","pd"] as const).map(k=><Button key={k} size="sm" variant={focus===k?"default":"outline"} aria-pressed={focus===k} onClick={()=>setFocus(k)}>{{all:"Comparar",pk:"Somente PK",pd:"Somente efeitos"}[k]}</Button>)}</div>}
  {!!points.length&&<div className="mt-3 h-64"><ResponsiveContainer width="100%" height="100%"><LineChart data={points}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="t" type="number" domain={[0,end]} tickFormatter={n=>Number((n/(unit==="h"?60:1)).toPrecision(3))+" "+unit}/><YAxis domain={[0,1]} tickFormatter={n=>Math.round(n*100)+"%"}/><Tooltip labelFormatter={n=>Number(n).toFixed(2)+" min"}/>{before&&showPk&&<Line dataKey="savedPk" name="PK salva" stroke="var(--pk)" strokeDasharray="2 4" dot={false} isAnimationActive={false}/>} {before&&showPd&&<Line dataKey="savedPd" name="Fases salvas" stroke="var(--pd)" strokeDasharray="2 4" dot={false} isAnimationActive={false}/>} {showPk&&<Line strokeWidth={2.5} dataKey="pk" name="Proxy PK" stroke="var(--pk)" dot={false} isAnimationActive={false}/>} {showPd&&<Line strokeWidth={2.5} dataKey="pd" name="Cronologia PD ilustrativa" stroke="var(--pd)" strokeDasharray="5 3" dot={false} isAnimationActive={false}/>}</LineChart></ResponsiveContainer></div>}
  <p className="mt-2 text-xs text-muted-foreground">A presença de uma prévia não confirma validade quantitativa. Fonte, modelo, formulação e contexto ainda precisam ser avaliados.</p>
 </Section>;
}
