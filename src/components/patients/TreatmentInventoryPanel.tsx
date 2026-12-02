import {MedicationGoals} from "./MedicationGoals";
import {Link} from "@tanstack/react-router";
import {useState} from "react";
import {toast} from "sonner";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {Badge} from "@/components/ui/badge";
import {PatientTargets} from "./PatientTargets";
import {MedicationOrderEditor} from "./MedicationOrderEditor";
import {DoseDialog} from "@/components/doses/DoseDialog";
import {recentTreatmentDays,totalForDay,treatmentStreak} from "@/lib/patients/regimen";
import {Section} from "@/components/kit";
import type {Workspace} from "@/lib/db/workspace";
import {createInventoryLot,medicationStockTotal,moveInventory,stockBalance,
  setMedicationStatus,useMedicationInventory,useMedicationInventoryMutate} from "@/lib/db/medication-inventory";
import {STOCK_UNITS,stockQuantityError} from "@/lib/patients/treatment-inputs";

const fmt=(n:number)=>n.toLocaleString("pt-BR",{maximumFractionDigits:3});
export function TreatmentInventoryPanel({patientId,ws,diagnoses}:{patientId:string;ws:Workspace;diagnoses:string[]}){
 const q=useMedicationInventory(patientId),run=useMedicationInventoryMutate(patientId);
 const [editing,setEditing]=useState<string|null>(null);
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
 const data=q.data;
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
   <PatientTargets key={patientId} ws={ws} id={patientId}/>
   {editing==="new" ? <MedicationOrderEditor patientId={patientId} ws={ws} diagnoses={diagnoses} close={()=>setEditing(null)}/> : <Button onClick={()=>setEditing("new")}>Adicionar medicamento</Button>}
   <div className="mt-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Medicamentos e saldo</h3><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={showInactive} onChange={e=>setShowInactive(e.target.checked)}/>Mostrar encerrados</label></div>
    {meds.length===0?<p className="text-sm text-muted-foreground">Nenhum medicamento associado a este paciente. As fichas da biblioteca não constituem prescrições.</p>:meds.map(m=>{
     const balances=medicationStockTotal(m.id,lots,movements);
     const ambiguous = meds.some(other => other.id !== m.id && other.status === "ativo" &&
       other.substance_id === m.substance_id && other.route === m.route && other.formulation === m.formulation);
     const streak = !ambiguous && m.status === "ativo" ? treatmentStreak(ws.doses, m, m.regimen ?? {}) : null;
     return <article className="rounded-xl border border-border bg-card p-3" key={m.id}>
      <div className="flex flex-wrap items-center justify-between gap-2">
       <div><h4 className="font-semibold">{m.medication_name}</h4><p className="text-xs text-muted-foreground">{m.formulation||"Formulação não informada"} · {m.route||"via não informada"}</p>{m.substance_id&&<Link to="/substancias/$id" params={{id:m.substance_id}} className="mt-1 inline-block text-xs underline">Abrir farmacologia integrada →</Link>}</div>
       <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={()=>setEditing(m.id)}>Editar tratamento</Button>
        <Badge variant="outline">{m.status}</Badge>
        <select aria-label={"Status do tratamento para "+m.medication_name} value={m.status}
         className="h-8 rounded border border-input bg-background px-1 text-xs" onChange={async e=>{
          try{await run(()=>setMedicationStatus(m.id,e.target.value as "ativo"|"pausado"|"encerrado"));toast.success("Status atualizado.");}catch(err){toast.error((err as Error).message)}
         }}>
         <option value="ativo">Ativo</option><option value="pausado">Pausado</option><option value="encerrado">Encerrado</option>
        </select>
       </div>
      </div>
      {m.status === "ativo" && !streak && <p className="mt-2 text-xs text-muted-foreground">{ambiguous ? "Sequência indisponível enquanto houver prescrições iguais ativas." : "Para acompanhar dias seguidos, confirme a dose e o número de tomadas diárias no tratamento."}</p>}
      {streak && <div className="my-3 flex flex-wrap items-baseline gap-x-3 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2" aria-live="polite">
        <strong className="text-sm text-primary">{streak.daysInRow === 1 ? "1 dia seguido" : streak.daysInRow + " dias seguidos"}</strong>
        <span className="text-xs text-muted-foreground">{streak.todayComplete ? "Registros de hoje completos" : streak.daysInRow ? "Sequência até ontem" : "Aguardando um dia completo"} · conforme dose e frequência do esquema atual</span>
      </div>}
      {editing!==m.id&&<MedicationGoals m={m} ws={ws} diagnoses={diagnoses}/>}
      {editing===m.id && <MedicationOrderEditor key={m.id} medication={m} patientId={patientId} ws={ws} diagnoses={diagnoses} close={()=>setEditing(null)}/>}
      {m.regimen?.amount && <div className="my-2 space-y-1 text-sm">
        <p>{m.regimen.strength} {m.regimen.unit} por unidade · {m.regimen.amount} {m.regimen.unit} por tomada · {m.regimen.time || "horário livre de registro"}</p>
        <p>{m.start_date} — {m.regimen.continuous?"uso contínuo":m.end_date} · {m.regimen.diagnoses?.join(", ")}</p>
        <p>Tolerância clínica · {m.regimen.tolerance}</p>
        {m.regimen.reviews?.map(v=><p className="text-xs" key={v.at}>{new Date(v.at).toLocaleDateString("pt-BR")} · {v.level}</p>)}
        {m.status==="ativo" && (()=>{const unit=m.regimen.unit??"",day=totalForDay(ws.doses,m,unit);
          const overlapping=ambiguous;
          const limit=overlapping?0:Number(m.regimen.amount)*Number(m.regimen.dailyFrequency);
          return <p>Hoje · {day.count} registro(s) · {day.total} {unit} comparáveis{day.unknown?" · "+day.unknown+" registro(s) com dose ou apresentação a conferir":""}
          {overlapping?" · prescrições simultâneas: reconciliação necessária":""}
          {day.validDate && limit>0 ? " · prescrito "+limit+" "+unit+"/dia":""}
          {day.validDate && limit>0 && day.total>limit && <strong> · Acima do prescrito. Revisar exposições e tolerância.</strong>}</p>;})()}
      </div>}
      {m.regimen?.amount && <details className="my-2 text-sm"><summary>Exposição nos últimos sete dias</summary>
        {recentTreatmentDays(ws.doses,m,m.regimen.unit??"").map(d=><p key={d.date}>{d.date} · {d.count} tomada(s) registrada(s) · {d.total} {m.regimen?.unit} comparáveis{d.unknown?" · registros incompletos: "+d.unknown:""}</p>)}
        <small>A graduação da tolerância pode ser revista em Editar tratamento. Dias sem registro não comprovam interrupção.</small>
      </details>}
      {m.status==="ativo" && m.regimen?.amount && <DoseDialog ws={ws} preset={{substance_id:m.substance_id,substance_name:m.medication_name,amount:m.regimen.amount,unit:m.regimen.unit,route:m.route,formulation:m.formulation,formulation_id:ws.formulations.find(f=>f.substance_id===m.substance_id&&f.label===m.formulation&&f.route===m.route)?.id??null,is_background_med:m.regimen.continuous}} trigger={<Button variant="outline" size="sm">Registrar tomada desta prescrição</Button>}/>}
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
