import {Link} from "@tanstack/react-router";
import {useState} from "react";
import {toast} from "sonner";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {Badge} from "@/components/ui/badge";
import {RowDialog, type FieldSpec} from "@/components/forms";
import {Section} from "@/components/kit";
import type {Workspace} from "@/lib/db/workspace";
import {createInventoryLot,createPatientMedication,medicationStockTotal,moveInventory,stockBalance,
  setMedicationStatus,useMedicationInventory,useMedicationInventoryMutate} from "@/lib/db/medication-inventory";
import {STOCK_UNITS,stockQuantityError,treatmentFormulations} from "@/lib/patients/treatment-inputs";

const treatmentFields: FieldSpec[] = [
 {key:"medication_name",label:"Nome no tratamento"}, {key:"indication",label:"Indicação"},
 {key:"formulation",label:"Apresentação"}, {key:"route",label:"Via"},
 {key:"prescribed_dose",label:"Dose prescrita"}, {key:"frequency",label:"Frequência e horários"},
 {key:"prescriber",label:"Prescritor / fonte"}, {key:"notes",label:"Observações",type:"textarea"}
];
const fmt=(n:number)=>n.toLocaleString("pt-BR",{maximumFractionDigits:3});
export function TreatmentInventoryPanel({patientId,ws}:{patientId:string;ws:Workspace}){
 const q=useMedicationInventory(patientId),run=useMedicationInventoryMutate(patientId);
 const [substanceId,setSubstanceId]=useState("");
 const [selectedFormulationId,setSelectedFormulationId]=useState("");
 const [indication,setIndication]=useState("");
 const [prescribedDose,setPrescribedDose]=useState("");
 const [frequency,setFrequency]=useState("");
 const [prescriber,setPrescriber]=useState("");
 const [notes,setNotes]=useState("");
 const [busy,setBusy]=useState(false);
 const [lotFor,setLotFor]=useState("");
 const [lotCode,setLotCode]=useState("");
 const [expiry,setExpiry]=useState("");
 const [opening,setOpening]=useState("");
 const [threshold,setThreshold]=useState("");
 const [inventoryUnit,setInventoryUnit]=useState("comprimido(s)");
 const [moveLot,setMoveLot]=useState("");
 const [moveQty,setMoveQty]=useState("");
 const [moveKind,setMoveKind]=useState("entrada");
 const [moveNote,setMoveNote]=useState("");
 const [showInactive,setShowInactive]=useState(false);
 const sub=ws.substances.find(x=>x.id===substanceId&&!x.archived);
 const forms=treatmentFormulations(ws.formulations,substanceId);
 const form=forms.find(f=>f.id===selectedFormulationId);
 const data=q.data;
 const create=async()=>{
  if(!sub||!form){toast.error("Selecione uma substância ativa e a apresentação/via correspondente.");return;}
  setBusy(true);
  try {
   await run(()=>createPatientMedication(patientId,{
    substance_id:sub.id,medication_name:sub.name,indication:indication.trim(),
    formulation:form.label,route:form.route,
    prescribed_dose:prescribedDose.trim(),frequency:frequency.trim(),
    prescriber:prescriber.trim(),notes:notes.trim(),
   }));
   setSubstanceId("");setSelectedFormulationId("");setIndication("");setPrescribedDose("");setFrequency("");setPrescriber("");setNotes("");
   toast.success("Medicamento incluído no tratamento; sem administração ou movimentação automática de estoque.");
  }catch(e){toast.error((e as Error).message)}finally{setBusy(false)}
 };
 const makeLot=async()=>{
  const qty=Number(opening.replace(",", ".")),limit=threshold?Number(threshold.replace(",",".")):0;
  if(!lotFor||opening.trim()===""){toast.error("Escolha um medicamento e informe a quantidade inicial.");return;}
  const quantityError=stockQuantityError(qty,inventoryUnit,true)||stockQuantityError(limit,inventoryUnit,true);
  if(quantityError){toast.error(quantityError);return;}
  setBusy(true);
  try{
   await run(()=>createInventoryLot({patient_medication_id:lotFor,lot_code:lotCode.trim(),
    expiry_date:expiry||null,unit:inventoryUnit.trim()||"unidade(s)",opening_quantity:qty,
    low_stock_threshold:limit,storage_notes:""}));
   toast.success("Lote de estoque cadastrado.");setLotCode("");setExpiry("");setOpening("");setThreshold("");setLotFor("");
  }catch(e){toast.error((e as Error).message)}finally{setBusy(false)}
 };
 const move=async()=>{
  const qty=Number(moveQty.replace(",","."));
  const selectedLot=data?.lots.find(l=>l.id===moveLot);
  if(!selectedLot){toast.error("Selecione um lote válido.");return;}
  const quantityError=stockQuantityError(qty,selectedLot.unit);
  if(quantityError){toast.error(quantityError);return;}
  const available=stockBalance(selectedLot,data?.movements??[]);
  if(!Number.isFinite(available)||available<0){toast.error("Saldo do lote inconsistente. Atualize os registros antes de continuar.");return;}
  if(moveKind==="saida"&&qty>available){toast.error("Saldo insuficiente neste lote.");return;}
  setBusy(true);
  try{
   await run(()=>moveInventory(moveLot,moveKind==="saida"?-qty:qty,
    moveKind==="saida"?"Dispensação/saída registrada":"Reposição/entrada registrada",moveNote));
   setMoveQty("");setMoveNote("");toast.success("Movimentação salva no histórico de estoque.");
  }catch(e){toast.error((e as Error).message)}finally{setBusy(false)}
 };
 const meds=(data?.medications??[]).filter(m=>showInactive||m.status!=="encerrado");
 const lots=data?.lots??[],movements=data?.movements??[];
 return <Section title="Tratamento e estoque" description="Tratamentos por paciente, vinculados a uma ficha farmacológica. Estoque por lote com entradas e saídas explícitas e histórico auditável.">
  {q.isLoading?<p className="text-sm text-muted-foreground">Carregando medicamentos do paciente…</p>:
  q.error?<p role="alert" className="text-sm text-destructive">{String(q.error)}</p>:
  <>
   <div className="rounded-xl border border-border bg-card p-4">
    <h3 className="font-semibold">Adicionar medicamento ao tratamento</h3>
    <p className="mt-1 text-xs text-muted-foreground">Selecione a substância e, separadamente, uma apresentação e via cadastradas. A via não é inferida nem escolhida automaticamente; posologia e prescritor são campos informados.</p>
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
     <label className="text-sm">Substância
      <select value={substanceId} onChange={e=>{setSubstanceId(e.target.value);setSelectedFormulationId("");}}
        className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2">
       <option value="">Selecione uma ficha ativa</option>
       {[...ws.substances].filter(s=>!s.archived).sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"))
         .map(s=><option value={s.id} key={s.id}>{s.name} {s.generic&&s.generic!==s.name?" · "+s.generic:""}</option>)}
      </select>
     </label>
     <label className="text-sm">Motivo / indicação informada<Input className="mt-1" value={indication} onChange={e=>setIndication(e.target.value)} placeholder="Ex.: indicação clínica confirmada"/></label>
     <label className="text-sm">Posologia prescrita (texto livre, opcional)<Input className="mt-1" value={prescribedDose} onChange={e=>setPrescribedDose(e.target.value)} placeholder="Somente conforme prescrição conferida"/></label>
     <label className="text-sm">Frequência / horários prescritos<Input className="mt-1" value={frequency} onChange={e=>setFrequency(e.target.value)} placeholder="Horários ou frequência informados"/></label>
     <label className="text-sm">Prescritor / fonte<Input className="mt-1" value={prescriber} onChange={e=>setPrescriber(e.target.value)} placeholder="Origem da prescrição"/></label>
     <label className="text-sm">Apresentação e via (seleção obrigatória)
      <select aria-label="Apresentação e via" className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2" value={selectedFormulationId} disabled={!sub||!forms.length} onChange={e=>setSelectedFormulationId(e.target.value)}>
       <option value="">{sub&&!forms.length?"Sem apresentação com via cadastrada":"Selecione a apresentação e via"}</option>
       {forms.map(f=><option value={f.id} key={f.id}>{f.label} · {f.route}</option>)}
      </select>
     </label>
    </div>
    <label className="mt-2 block text-sm">Observações de acompanhamento<Textarea className="mt-1" rows={2} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
    <Button className="mt-3" disabled={busy||!sub||!form} onClick={()=>void create()}>+ Salvar no tratamento</Button>
   </div>
   <div className="mt-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Medicamentos e saldo</h3><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={showInactive} onChange={e=>setShowInactive(e.target.checked)}/>Mostrar encerrados</label></div>
    {meds.length===0?<p className="text-sm text-muted-foreground">Nenhum medicamento associado a este paciente. As fichas da biblioteca não constituem prescrições.</p>:meds.map(m=>{
     const balances=medicationStockTotal(m.id,lots,movements);
     return <article className="rounded-xl border border-border bg-card p-3" key={m.id}>
      <div className="flex flex-wrap items-center justify-between gap-2">
       <div><h4 className="font-semibold">{m.medication_name}</h4><p className="text-xs text-muted-foreground">{m.formulation||"Formulação não informada"} · {m.route||"via não informada"}</p>{m.substance_id&&<Link to="/substancias/$id" params={{id:m.substance_id}} className="mt-1 inline-block text-xs underline">Abrir farmacologia integrada →</Link>}</div>
       <div className="flex flex-wrap items-center gap-2">
        <RowDialog table="patient_medications" title="Editar tratamento" row={m} specs={treatmentFields}
          validate={v=>String(v.medication_name??"").trim()?[]:["Informe o nome do medicamento."]}
          onSaved={()=>void q.refetch()} trigger={<Button size="sm" variant="outline">Editar tratamento</Button>}/>
        <Badge variant="outline">{m.status}</Badge>
        <select aria-label={"Status do tratamento para "+m.medication_name} value={m.status}
         className="h-8 rounded border border-input bg-background px-1 text-xs" onChange={async e=>{
          try{await run(()=>setMedicationStatus(m.id,e.target.value as "ativo"|"pausado"|"encerrado"));toast.success("Status atualizado.");}catch(err){toast.error((err as Error).message)}
         }}>
         <option value="ativo">Ativo</option><option value="pausado">Pausado</option><option value="encerrado">Encerrado</option>
        </select>
       </div>
      </div>
      {m.indication&&<p className="mt-1 text-sm">Indicação informada: {m.indication}</p>}
      {(m.prescribed_dose||m.frequency)&&<p className="mt-1 text-xs text-muted-foreground">Prescrição registrada: {[m.prescribed_dose,m.frequency].filter(Boolean).join(" · ")}</p>}
      {m.prescriber&&<p className="mt-1 text-xs text-muted-foreground">Fonte: {m.prescriber}</p>}
      {m.notes&&<p className="mt-1 text-xs text-muted-foreground">{m.notes}</p>}
      {balances.length===0?<p className="mt-2 text-xs text-muted-foreground">Estoque ainda não registrado.</p>:
      <div className="mt-2 space-y-1">{balances.map(({lot,balance})=>{
       const expired=lot.expiry_date&&lot.expiry_date<new Date().toISOString().slice(0,10);
       const low=balance<=Number(lot.low_stock_threshold);
       return <div key={lot.id} className="flex flex-wrap justify-between gap-2 rounded-md border border-border/60 p-2 text-xs">
        <span>{lot.lot_code||"Lote sem código"}{lot.expiry_date?" · vence "+lot.expiry_date:""}</span>
        <span className="font-semibold">{fmt(balance)} {lot.unit}</span>
        {expired&&<Badge variant="destructive">Vencido</Badge>}
        {low&&<Badge variant="outline">Estoque baixo</Badge>}
       </div>;
      })}</div>}
      <Button className="mt-3" size="sm" variant="outline" onClick={()=>setLotFor(m.id)}>+ Adicionar lote</Button>
     </article>;
    })}
   </div>
   {lotFor&&<div className="mt-4 rounded-xl border border-border bg-card p-4">
    <h3 className="font-semibold">Novo lote · {data?.medications.find(m=>m.id===lotFor)?.medication_name}</h3>
    <div className="mt-3 grid gap-2 sm:grid-cols-3">
     <label className="text-xs">Código do lote<Input value={lotCode} onChange={e=>setLotCode(e.target.value)} placeholder="Opcional"/></label>
     <label className="text-xs">Validade<Input type="date" value={expiry} onChange={e=>setExpiry(e.target.value)}/></label>
     <label className="text-xs">Unidade física<select className="mt-1 h-10 w-full rounded border border-input bg-background px-2" value={inventoryUnit} onChange={e=>setInventoryUnit(e.target.value)}>{STOCK_UNITS.map(u=><option key={u.value} value={u.value}>{u.label}</option>)}</select></label>
     <label className="text-xs">Quantidade inicial<Input type="number" min="0" step={inventoryUnit==="mL"?".001":"1"} value={opening} onChange={e=>setOpening(e.target.value)}/></label>
     <label className="text-xs">Aviso quando saldo ≤<Input type="number" min="0" step={inventoryUnit==="mL"?".001":"1"} value={threshold} onChange={e=>setThreshold(e.target.value)}/></label>
    </div>
    <div className="mt-3 flex gap-2"><Button disabled={busy||opening.trim()===""} onClick={()=>void makeLot()}>Salvar lote</Button><Button variant="outline" onClick={()=>setLotFor("")}>Cancelar</Button></div>
   </div>}
   {!!lots.length&&<div className="mt-4 rounded-xl border border-border bg-card p-4">
    <h3 className="font-semibold">Registrar entrada ou saída de estoque</h3>
    <p className="mt-1 text-xs text-muted-foreground">Não há baixa automática por exposição relatada; saída representa dispensação/consumo registrado. O servidor bloqueia saldos negativos e preserva o livro de movimentos.</p>
    <div className="mt-3 grid gap-2 sm:grid-cols-3">
     <label className="text-xs sm:col-span-2">Lote<select className="mt-1 h-10 w-full rounded border border-input bg-background px-2" value={moveLot} onChange={e=>setMoveLot(e.target.value)}>
      <option value="">Escolha o lote</option>
      {lots.map(l=><option key={l.id} value={l.id}>{data?.medications.find(m=>m.id===l.patient_medication_id)?.medication_name} · {l.lot_code||"sem lote"} · saldo {fmt(Number(l.opening_quantity)+movements.filter(t=>t.lot_id===l.id).reduce((a,t)=>a+Number(t.delta),0))}</option>)}
     </select></label>
     <label className="text-xs">Operação<select className="mt-1 h-10 w-full rounded border border-input bg-background px-2" value={moveKind} onChange={e=>setMoveKind(e.target.value)}><option value="entrada">Entrada / reposição</option><option value="saida">Saída / dispensação</option></select></label>
     <label className="text-xs">Quantidade {data?.lots.find(l=>l.id===moveLot)?.unit||""}<Input type="number" min={data?.lots.find(l=>l.id===moveLot)?.unit==="mL"?".001":"1"} step={data?.lots.find(l=>l.id===moveLot)?.unit==="mL"?".001":"1"} value={moveQty} onChange={e=>setMoveQty(e.target.value)}/></label>
     <label className="text-xs sm:col-span-2">Motivo / observação<Input value={moveNote} onChange={e=>setMoveNote(e.target.value)} placeholder="Ex.: retirada documentada, reposição recebida"/></label>
    </div>
    <Button className="mt-3" disabled={busy||!moveLot||!moveQty} onClick={()=>void move()}>Confirmar movimentação</Button>
   </div>}
   <p className="mt-3 text-xs text-muted-foreground">Em pacientes com risco de ingestão impulsiva ou suicidabilidade, documente a guarda em local trancado e o responsável pelo acesso no plano de segurança. Saldo de estoque não comprova adesão nem consumo.</p>
  </>}
 </Section>;
}

