import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Section } from "@/components/kit";
import { deleteRow, insertRow, updateRow, useMutate, type FormulationRow, type SubstanceRow } from "@/lib/db/workspace";
import { emptyEvidence, emptyProduct, productSpecOf, validateProduct, molarityOf, reunitProductStrength, type ProductSpec, type ProductActive } from "@/lib/pharma/product-spec";
import { productReference } from "@/lib/pharma/product-reference";
import { modelOf } from "@/lib/pharma/mechanistic-pk";

const forms=["Comprimido","Cápsula","Comprimido orodispersível","Solução oral","Solução injetável","Suspensão","Pó","Adesivo","Depot","Outra"];
const routes=["Oral","Sublingual","Intravenosa","Intramuscular","Subcutânea","Transdérmica","Intranasal","Fumada"];
const technologies=["IR","XR","ER","XL","DR","OROS","Bifásica","Pulsátil","Depot","Transdérmica","Lipossomal","Não documentada"];
function Select({label,value,options,change}:{label:string;value:string;options:string[];change:(v:string)=>void}) {
 return <label className="grid gap-1 text-sm">{label}<select className="h-10 rounded border bg-background px-2" value={value} onChange={e=>change(e.target.value)}><option value="">Selecionar</option>{[...new Set([...options,value].filter(Boolean))].map(o=><option key={o}>{o}</option>)}</select></label>;
}
function Editor({s,row,close}:{s:SubstanceRow;row?:FormulationRow;close:()=>void}){
 const mutate=useMutate();
 const [revision]=useState(row?.updated_at);
 const [spec,setSpec]=useState(()=>productSpecOf(row?.product_spec,s.generic||s.name));
 const [name,setName]=useState(row?.label??"");
 const [legacyForm]=useState(row?.presentation??"");
 const [route,setRoute]=useState(row?.route??"");
 const [tech,setTech]=useState(row?.release_type??"");
 const [source,setSource]=useState(row?.source_text??"");
 const [mechanism,setMechanism]=useState(row?.release_mechanism??"");
 const [model,setModel]=useState(spec.pkModel?JSON.stringify(spec.pkModel,null,2):"");
 const [foodModels,setFoodModels]=useState(spec.foodModels?JSON.stringify(spec.foodModels,null,2):"");
 const [busy,setBusy]=useState(false);
 const patch=(v:Partial<ProductSpec>)=>setSpec(old=>({...old,...v}));
 const active=(i:number,v:Partial<ProductActive>)=>setSpec(old=>({...old,actives:old.actives.map((a,j)=>j===i?{...a,...v}:a)}));
 const molecules=(s.advanced as {molecularProperties?:Record<string,string>[]} | null)?.molecularProperties;
 const inheritedMolar=(basis:string)=>Array.isArray(molecules)?molecules.find(x=>x.propriedade?.trim().toLowerCase()==="massa molar"&&x.espécie?.trim().toLowerCase()===basis.trim().toLowerCase()&&basis.trim()&&x.unidade==="g/mol"&&Number(x.valor)>0&&x.status==="documentado"&&x.fonte?.trim()):undefined;
 const ref=productReference(s.name,name,tech,route);
 const save=async()=>{
  if(busy)return;
  try {
   if(row?.product_spec&&typeof row.product_spec==="object"&&"version" in row.product_spec&&row.product_spec.version!==1)throw Error("Versão do produto desconhecida. A gravação foi bloqueada para preservar os dados.");
   if(!name.trim()||!route||!tech)throw Error("Informe nome, via e liberação (ou não documentada).");
   const pkModel=model.trim()?JSON.parse(model):null;
   if(pkModel&&tech==="IR"&&route==="Oral"&&pkModel.input.kind!=="first_order")throw Error("Confira a entrada da apresentação oral imediata.");
   if(pkModel?.linearSuperposition && !pkModel.superpositionSource?.trim())throw Error("Informe superpositionSource com a evidência de linearidade e sobreposição.");
   if(pkModel&&(!modelOf(pkModel)||pkModel.product!==name.trim()||pkModel.route!==route))throw Error("Confira produto, via, fontes, unidades e parâmetros do modelo.");
   if(pkModel&&["OROS","DR","Bifásica","Pulsátil","XR","XL","ER"].includes(tech)&&pkModel.input.kind==="first_order"&&!pkModel.input.transit&&!(tech==="DR"&&pkModel.input.lag.value>0))throw Error("Esta tecnologia exige entrada específica de liberação ou trânsito documentado.");
   const variants=foodModels.trim()?JSON.parse(foodModels):[];
   if(!Array.isArray(variants)||variants.some(raw=>{const m=modelOf(raw);return !m||m.product!==name.trim()||m.route!==route||!m.foodContext?.source?.trim()||!["Em jejum","Após refeição"].includes(m.foodContext.state);}))throw Error("Confira a identidade do produto, o contexto alimentar e a fonte de cada variante.");
   const product={...spec,form:spec.form||legacyForm,technology:tech,pkModel,foodModels:variants};const errors=validateProduct(product);if(errors.length)throw Error(errors[0]);
   const strength=product.actives.filter(a=>a.strength.value!==null).map(a=>a.strength.value+" "+a.strength.unit+(spec.kind==="liquido"?"/mL":"/unidade")).join(" + ");
   const data={label:name.trim(),substance_id:s.id,route,release_type:tech,presentation:product.form,strength:strength||row?.strength||"",source_text:source,release_mechanism:mechanism,product_spec:product as never};
   setBusy(true);
   const saved=await mutate(()=>row?updateRow("substance_formulations",row.id,data,revision):insertRow("substance_formulations",data));
   if(!saved.product_spec)throw Error("O produto não retornou na gravação.");
   toast.success("Apresentação salva.");close();
  }catch(error){toast.error((error as Error).message);}finally{setBusy(false);}
 };
 return <div className="space-y-4 rounded border p-4"><div className="grid gap-3 md:grid-cols-2">
 <label>Nome da apresentação<Input value={name} onChange={e=>setName(e.target.value)} placeholder="Dimesilato de lisdexanfetamina"/></label><label>Substância vinculada<Input value={s.name} readOnly/></label>
 <Select label="Forma farmacêutica" options={forms} value={spec.form||legacyForm} change={form=>{setModel("");setFoodModels("");const kind=/Solução|Suspensão/.test(form)?"liquido":form==="Adesivo"?"adesivo":"solido";patch({form,kind,...(kind!==spec.kind?{actives:spec.actives.map(a=>({...a,strength:emptyProduct(a.name).actives[0].strength}))}:{})});}}/>
 <Select label="Via de administração" options={routes} value={route} change={v=>{setRoute(v);setModel("");}}/>
 {spec.actives.map((a,i)=><div className="grid gap-2 rounded border p-3" key={i}><label>Princípio ativo<Input value={a.name} onChange={e=>active(i,{name:e.target.value})}/></label>
 <label>{spec.kind==="liquido"?"Concentração":"Quantidade por unidade"}<Input type="number" step="any" min="0" value={a.strength.value==null?"":a.strength.value*(spec.kind==="liquido"&&a.displayVolumeUnit==="L"?1000:1)} onChange={e=>active(i,{strength:{...a.strength,value:e.target.value===""?null:Number(e.target.value)/(spec.kind==="liquido"&&a.displayVolumeUnit==="L"?1000:1),status:"personalizado"}})}/></label>
 <Select label="Unidade" options={["mg","µg","g"].flatMap(u=>spec.kind==="liquido"?[u+"/mL",u+"/L"]:[u])} value={a.strength.unit+(spec.kind==="liquido"?"/"+(a.displayVolumeUnit??"mL"):"")} change={u=>{const [unit,den]=u.split("/");const converted=reunitProductStrength(a,unit,spec.kind==="liquido"?(den==="L"?"L":"mL"):undefined);active(i,converted);}}/>
 <label>Espécie química declarada no rótulo (sal ou base)<Input value={a.basis} onChange={e=>active(i,{basis:e.target.value})}/></label>
 <label>Fonte do teor<Input value={a.strength.source} onChange={e=>active(i,{strength:{...a.strength,source:e.target.value,status:"personalizado"}})}/></label>
 <label><input type="checkbox" checked={a.strength.status==="documentado"} onChange={e=>active(i,{strength:{...a.strength,status:e.target.checked?"documentado":"personalizado",reviewedAt:new Date().toISOString().slice(0,10)}})}/> Teor conferido na fonte</label></div>)}
 <Select label="Sistema de liberação" value={tech} options={technologies} change={v=>{setTech(v);setModel("");}}/>
 <label>Fabricante ou produto de referência<Input value={spec.manufacturer} onChange={e=>patch({manufacturer:e.target.value})}/></label></div>
 {spec.kind==="liquido"&&<label>Volume por administração de referência (mL)<Input type="number" step="any" value={spec.doseVolume.value??""} onChange={e=>patch({doseVolume:{...spec.doseVolume,value:e.target.value?Number(e.target.value):null,status:"personalizado"}})}/></label>}
 {spec.kind==="adesivo"&&(["patchRate","patchDuration"] as const).map(k=><label key={k}>{k==="patchRate"?"Taxa nominal (mg/h)":"Período de aplicação (h)"}<Input type="number" step="any" value={spec[k].value??""} onChange={e=>patch({[k]:{...spec[k],value:e.target.value?Number(e.target.value):null,status:"personalizado"}})}/></label>)}
 {ref&&<aside className="rounded border p-3 text-sm"><strong>{ref.title}</strong><p>{ref.detail}</p><a href={ref.source} target="_blank" rel="noreferrer" className="underline">Consultar monografia</a></aside>}
 <details><summary>Parâmetros farmacotécnicos avançados</summary><div className="grid gap-3 py-3">
 <Button variant="outline" onClick={()=>patch({actives:[...spec.actives,emptyProduct("").actives[0]]})}>Adicionar princípio ativo</Button>
 {spec.actives.map((a,i)=><div key={i} className="grid gap-2 sm:grid-cols-2">{inheritedMolar(a.basis)&&<Button variant="outline" onClick={()=>{const v=inheritedMolar(a.basis)!;active(i,{molarMass:{value:Number(v.valor),unit:"g/mol",status:"documentado",source:v.fonte,conditions:v.condições||"",reviewedAt:v.revisão||""}});patch({inheritance:"Massa molar da espécie "+a.basis+" · substância "+s.id+" · versão "+s.updated_at});}}>Usar massa molar documentada da substância</Button>}
 <label>Massa molar da espécie declarada (g/mol)<Input type="number" step="any" value={a.molarMass.value??""} onChange={e=>active(i,{molarMass:{...a.molarMass,value:e.target.value?Number(e.target.value):null,status:"personalizado"}})}/></label><label>Fonte da massa molar<Input value={a.molarMass.source} onChange={e=>active(i,{molarMass:{...a.molarMass,source:e.target.value,status:"personalizado"}})}/></label><label><input type="checkbox" checked={a.molarMass.status==="documentado"} onChange={e=>active(i,{molarMass:{...a.molarMass,status:e.target.checked?"documentado":"personalizado",reviewedAt:new Date().toISOString().slice(0,10)}})}/> Massa molar conferida para a mesma espécie</label></div>)}
 <label>Mecanismo de liberação<Input value={mechanism} onChange={e=>setMechanism(e.target.value)}/></label>
 {spec.kind==="adesivo"&&(["patchRate","patchDuration"] as const).map(k=><label key={k}>Fonte de {k==="patchRate"?"taxa de entrega":"duração de aplicação"}<Input value={spec[k].source} onChange={e=>patch({[k]:{...spec[k],source:e.target.value,status:"personalizado"}})}/><input type="checkbox" checked={spec[k].status==="documentado"} onChange={e=>patch({[k]:{...spec[k],status:e.target.checked?"documentado":"personalizado",reviewedAt:new Date().toISOString().slice(0,10)}})}/> Conferido</label>)}
 <label>Referência da apresentação<Input value={source} onChange={e=>setSource(e.target.value)}/></label>
 <Select label="Fracionamento" options={["não documentado","não divisível","divisível em metades"]} value={spec.divisible} change={divisible=>patch({divisible})}/>
 <Button variant="outline" onClick={()=>{if(model.trim())return;const rate=emptyEvidence("1/h"),fraction=emptyEvidence("fração"),time=emptyEvidence("h");
 const input=route==="Intravenosa"?{kind:"iv_bolus",lag:time}:tech==="OROS"?{kind:"mixed",lag:time,ka:rate,pulses:[{time,fraction}],segments:[{start:time,duration:time,fraction}]}:
 ["XR","XL","ER","Depot","Transdérmica","Bifásica"].includes(tech)?{kind:"finite",lag:time,ka:rate,segments:[{start:time,duration:time,fraction}]}:
 tech==="Pulsátil"?{kind:"pulses",lag:time,ka:rate,pulses:[{time,fraction}]}:{kind:"first_order",lag:time,ka:rate};
 setModel(JSON.stringify({version:1,product:name.trim(),route,species:spec.actives[0]?.basis,source:"",conditions:"",reviewedAt:"",doseDomain:{minMg:null,maxMg:null,source:""},input,bioavailability:fraction,volume:emptyEvidence("L"),clearance:emptyEvidence("L/h"),linearSuperposition:false},null,2));}} disabled={!!model.trim()}>Preparar campos do modelo sem constantes predefinidas</Button>
 <label>Modelo quantitativo documentado (JSON versionado)<textarea className="block w-full rounded border p-2 font-mono text-xs" rows={5} value={model} onChange={e=>setModel(e.target.value)} /></label>
 <label>Modelos específicos de alimento (lista JSON opcional)<textarea className="block w-full rounded border p-2 font-mono text-xs" value={foodModels} onChange={e=>setFoodModels(e.target.value)} placeholder='Cada modelo precisa de foodContext.state e foodContext.source.' /></label>
 {spec.kind==="liquido"&&<p>{molarityOf(spec).value??"Molaridade indisponível"} · {molarityOf(spec).reason}</p>}
 </div></details><Button disabled={busy} onClick={()=>void save()}>Salvar apresentação</Button> <Button variant="outline" onClick={close}>Cancelar</Button></div>;
}
export function FormulationsTab({s,rows,onConfigure}:{s:SubstanceRow;rows:FormulationRow[];onConfigure?:(id:string)=>void}){
 const mutate=useMutate();
 const [edit,setEdit]=useState<FormulationRow|"new"|null>(null);
 return <Section title="Formulações e apresentações" actions={<Button onClick={()=>setEdit("new")}>Adicionar apresentação</Button>}>
 {edit&&<Editor key={edit==="new"?"new":edit.id} s={s} row={edit==="new"?undefined:edit} close={()=>setEdit(null)}/>}
 {rows.map(f=><div key={f.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-3"><div><strong>{f.label}</strong><p className="text-sm">{[f.presentation,f.route,f.release_type,f.strength].filter(Boolean).join(" · ")}</p></div>{onConfigure&&<Button size="sm" onClick={()=>onConfigure(f.id)}>Configurar PK/PD</Button>}<Button variant="outline" onClick={()=>setEdit(f)}>Editar</Button><Button variant="ghost" aria-label={"Excluir "+f.label} onClick={async()=>{if(!window.confirm("Excluir esta apresentação do cadastro?"))return;try{await mutate(()=>deleteRow("substance_formulations",f.id));if(edit!=="new"&&edit?.id===f.id)setEdit(null);}catch(e){toast.error((e as Error).message);}}}>Excluir</Button></div>)}</Section>;
}
