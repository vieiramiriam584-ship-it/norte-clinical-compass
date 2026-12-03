import {useState} from "react";
import {toast} from "sonner";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {PatientTargets} from "./PatientTargets";
import {MedicationOrderEditor} from "./MedicationOrderEditor";
import {TreatmentMedicationCard} from "./TreatmentMedicationCard";
import {Section} from "@/components/kit";
import type {Workspace} from "@/lib/db/workspace";
import {createInventoryLot,moveInventory,stockBalance,
  useMedicationInventory,useMedicationInventoryMutate} from "@/lib/db/medication-inventory";
import {STOCK_UNITS,stockQuantityError} from "@/lib/patients/treatment-inputs";

const fmt=(n:number)=>n.toLocaleString("pt-BR",{maximumFractionDigits:3});
export function TreatmentInventoryPanel({patientId,ws,diagnoses}:{patientId:string;ws:Workspace;diagnoses:string[]}){
 const q=useMedicationInventory(patientId),run=useMedicationInventoryMutate(patientId);
 const [editing,setEditing]=useState<string|null>(null);
 const [goalEditing,setGoalEditing]=useState<string|null>(null);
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
 const [search,setSearch]=useState("");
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
 const allMedications=data?.medications??[];
 const meds=allMedications.filter(m=>(showInactive||m.status==="ativo")&&[m.medication_name,m.formulation,m.indication].join(" ").toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR")));
 const lots=data?.lots??[],movements=data?.movements??[];
 return <Section title="Tratamentos e medicamentos" description="Edite o esquema planejado e confira as doses efetivamente registradas. As exposições são relacionadas ao tratamento pela identidade, apresentação, via e vigência; diferenças ficam disponíveis para revisão.">
  {q.isLoading?<p className="text-sm text-muted-foreground">Carregando medicamentos do paciente…</p>:
  q.error?<p role="alert" className="text-sm text-destructive">{String(q.error)}</p>:
  <>
   <PatientTargets key={patientId} ws={ws} id={patientId}/>
   <div className="my-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
    <span>{allMedications.filter(m=>m.status==="ativo").length} ativo(s)</span>
    <span>· {allMedications.filter(m=>m.status==="pausado").length} pausado(s)</span>
    <span>· {allMedications.filter(m=>m.status==="encerrado").length} encerrado(s)</span>
   </div>
   {editing==="new" ? <MedicationOrderEditor key={"new:"+patientId} patientId={patientId} ws={ws} diagnoses={diagnoses} close={()=>setEditing(null)}/>
    : <Button disabled={Boolean(editing||goalEditing)} onClick={()=>setEditing("new")}>Adicionar medicamento</Button>}
   <div className="mt-4 space-y-3">
    <div className="flex flex-wrap items-end justify-between gap-3">
     <label className="text-sm">Buscar tratamento<Input disabled={Boolean(editing||goalEditing)} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Medicamento, apresentação ou finalidade"/></label>
     <label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={Boolean(editing||goalEditing)} checked={showInactive} onChange={e=>setShowInactive(e.target.checked)}/>Mostrar pausados e encerrados</label>
    </div>
    {meds.length===0?<p className="text-sm text-muted-foreground">{allMedications.length ? "Nenhum tratamento corresponde aos filtros atuais." : "Nenhum medicamento associado a este paciente. Adicione o tratamento para organizar o planejado e os registros."}</p>
     : meds.map(m=><TreatmentMedicationCard key={patientId+":"+m.id} medication={m} medications={allMedications}
       patientId={patientId} ws={ws} diagnoses={diagnoses} lots={lots} movements={movements}
       editing={editing===m.id} anotherEditing={Boolean((editing||goalEditing)&&(editing||goalEditing)!==m.id)}
       onEdit={()=>setEditing(m.id)} closeEditor={()=>setEditing(null)} onAddLot={()=>setLotFor(m.id)}
       onGoalsEditingChange={value=>setGoalEditing(value?m.id:null)}/>)}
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
   <p className="mt-3 text-xs text-muted-foreground">Saldo de estoque não comprova adesão nem consumo. Cada exposição pode ser conferida e corrigida no registro de origem.</p>
  </>}
 </Section>;
}
