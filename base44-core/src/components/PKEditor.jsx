import React,{useEffect,useState} from "react";
import {base44} from "@/api/base44Client";
import {toast} from "sonner";

const fields=[
 ["tmax","Tmax plasmático","h","tmax_low_h","tmax_high_h"],
 ["half","Meia-vida terminal","h","half_life_low_h","half_life_high_h"],
 ["onset","Onset subjetivo","min","onset_min","onset_max"],
 ["comeup","Come-up subjetivo","min","comeup_min","comeup_max"],
 ["peak","Duração de pico subjetivo","min","peak_min","peak_max"],
 ["offset","Declínio subjetivo","min","offset_min","offset_max"],
 ["after","Efeitos residuais","min","after_min","after_max"]
];
export default function PKEditor({profile}){
 const [editing,setEditing]=useState(false),[saving,setSaving]=useState(false),[draft,setDraft]=useState(profile);
 useEffect(()=>{setDraft(profile);setEditing(false)},[profile.id]);
 const update=(key,value)=>setDraft(p=>({...p,[key]:value}));
 async function save(){
  for(const [name,label,unit,lo,hi] of fields){
   const a=draft[lo],b=draft[hi];
   if(a!=null&&(!Number.isFinite(Number(a))||Number(a)<0))return toast.error(label+": mínimo inválido.");
   if(b!=null&&(!Number.isFinite(Number(b))||Number(b)<0))return toast.error(label+": máximo inválido.");
   if(a!=null&&b!=null&&Number(a)>Number(b))return toast.error(label+": mínimo maior que máximo.");
  }
  if(profile.route_approved===false && profile.substance_key==="methylphenidate"){
   const pkFields=["tmax_low_h","tmax_high_h","half_life_low_h","half_life_high_h"];
   if(pkFields.some(key=>draft[key]!=null))return toast.error("A via intranasal de comprimido IR não pode receber PK quantitativa sem estudos adequados e revisão especializada.");
  }
  const patch={};
  for(const f of fields){for(const key of [f[3],f[4]])patch[key]=draft[key]===null||draft[key]===""?null:Number(draft[key])}
  patch.source_pk=draft.source_pk||"";
  patch.source_subjective=draft.source_subjective||"";
  patch.limitations=draft.limitations||"";
  patch.review_status="revisao_pendente";
  setSaving(true);
  try{await base44.entities.PKProfile.update(profile.id,patch);toast.success("Parâmetros salvos; revisão científica pendente.");setEditing(false);location.reload()}
  catch(e){toast.error((e&&e.message||"Não foi possível salvar.")+" Edição de catálogo exige perfil administrador.");}
  finally{setSaving(false)}
 }
 return <div style={{marginTop:13}}>
  <button className="secondary sm" onClick={()=>setEditing(x=>!x)}>{editing?"Fechar edição":"Editar parâmetros"}</button>
  {editing&&<div className="editor"><h3>Parâmetros · {profile.route}</h3><p>Preencha somente informações sustentadas pela fonte. PK plasmática e duração subjetiva não são equivalentes.</p>
  {fields.map(([key,label,unit,lo,hi])=><div className="editor-line" key={key}>
   <span>{label} ({unit})</span>
   <input type="number" min="0" step="any" value={draft[lo]??""} placeholder="Mín" onChange={e=>update(lo,e.target.value===""?null:Number(e.target.value))}/>
   <input type="number" min="0" step="any" value={draft[hi]??""} placeholder="Máx" onChange={e=>update(hi,e.target.value===""?null:Number(e.target.value))}/>
  </div>)}
  <div className="form">
   <label>Fonte PK<input value={draft.source_pk||""} onChange={e=>update("source_pk",e.target.value)}/></label>
   <label>Fonte fases subjetivas<input value={draft.source_subjective||""} onChange={e=>update("source_subjective",e.target.value)}/></label>
   <label>Limitações<textarea value={draft.limitations||""} onChange={e=>update("limitations",e.target.value)}/></label>
  </div>
  <p className="dim">A ficha permanece com status pendente de revisão. Edições devem ser feitas apenas pelo responsável autorizado.</p>
  <button className="primary" disabled={saving} onClick={save}>{saving?"Salvando…":"Salvar dados"}</button></div>}
 </div>;
}