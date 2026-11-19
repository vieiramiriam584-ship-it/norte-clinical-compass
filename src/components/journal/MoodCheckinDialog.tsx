import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { currentUser, insertRow, useMutate } from "@/lib/db/workspace";
import { assignCheckin, usePatientMutate } from "@/lib/db/patients";
import { useApp } from "@/lib/db/use-app";
import { useMedicationInventory } from "@/lib/db/medication-inventory";
import { requireAccountPatient } from "@/lib/db/account-patient";
import { CLINICAL_SCORE_FIELDS } from "@/lib/engine/longitudinal-checkins";
import { fromLocalInput, toLocalInput, localTimeZone } from "@/lib/format";

type Mode = "basal" | "livre";
type MedicationAssessment = { medicationId:string; medicationName:string; impression:string; symptom:string; onset:string; note:string };
const EMPTY_MED = {medicationId:"",medicationName:"",impression:"indeterminado",symptom:"",onset:"desconhecido",note:""};
const num = (v:string) => v.trim() ? Number(v.replace(",", ".")) : null;
const fields = Object.entries(CLINICAL_SCORE_FIELDS);
export function MoodCheckinDialog({trigger,relatedDoseIds=[],patientId,includeSleep=true,initialMode="livre"}:{
  trigger:ReactNode;relatedDoseIds?:string[];patientId?:string;includeSleep?:boolean;initialMode?:Mode;
}){
  const mutate=useMutate(), patientMutate=usePatientMutate();
  const {patient}=useApp();
  const inventory=useMedicationInventory(patient?.id ?? "");
  const medications=(inventory.data?.medications??[]).filter(m=>m.status==="ativo");
  const [open,setOpen]=useState(false);
  const [mode,setMode]=useState<Mode>(initialMode);
  const [at,setAt]=useState(new Date().toISOString());
  const [overall,setOverall]=useState("regular");
  const [notes,setNotes]=useState("");
  const [scores,setScores]=useState<Record<string,string>>({});
  const [hours,setHours]=useState(""),[latency,setLatency]=useState(""),[wakeUps,setWakeUps]=useState("");
  const [bedtime,setBedtime]=useState(""),[waking,setWaking]=useState("");
  const [sleepStatus,setSleepStatus]=useState("nao_informado"),[restorative,setRestorative]=useState("nao_avaliado");
  const [sleepContext,setSleepContext]=useState(""),[confounders,setConfounders]=useState("");
  const [clinicalNote,setClinicalNote]=useState("");
  const [selectedMed,setSelectedMed]=useState(""),[impression,setImpression]=useState("indeterminado");
  const [symptom,setSymptom]=useState(""),[onset,setOnset]=useState("desconhecido"),[medNote,setMedNote]=useState("");
  const [medAssessments,setMedAssessments]=useState<MedicationAssessment[]>([]);
  const [busy,setBusy]=useState(false);

  const addAssessment=()=>{
    const medication=medications.find(m=>m.id===selectedMed);
    if(!medication) {toast.error("Selecione um medicamento do prontuário.");return;}
    if(!symptom.trim()&&!medNote.trim()) {toast.error("Descreva o efeito ou a observação clínica.");return;}
    setMedAssessments(list=>[...list,{...EMPTY_MED,medicationId:medication.id,medicationName:medication.medication_name,
      impression,symptom:symptom.trim(),onset,note:medNote.trim()}]);
    setSymptom("");setMedNote("");
  };
  const save=async()=>{
    const parsed=Object.entries(scores).filter(([,v])=>v.trim()).map(([k,v])=>[k,num(v)] as const);
    if(parsed.some(([,v])=>v===null||!Number.isFinite(v)||v<0||v>100)){toast.error("As escalas devem estar entre 0 e 100.");return;}
    const sleep={hours:num(hours),latencyMinutes:num(latency),awakenings:num(wakeUps)};
    if(Object.entries(sleep).some(([,v])=>v!==null&&(!Number.isFinite(v)||v<0))
      ||sleep.hours!==null&&sleep.hours>24
      ||sleep.awakenings!==null&&!Number.isInteger(sleep.awakenings)){toast.error("Confira os dados de sono.");return;}
    if(mode==="basal"&&!notes.trim()&&!parsed.length&&sleep.hours===null&&!sleepContext.trim()&&sleepStatus==="nao_informado"){
      toast.error("Registre ao menos um dado basal antes de salvar.");return;
    }
    setBusy(true);
    try{
      const {id:activeId}=await requireAccountPatient();
      if(patientId&&patientId!==activeId)throw new Error("O paciente informado não é o perfil ativo.");
      const user=await currentUser();
      const saved=await mutate(()=>insertRow("checkins",{
        user_id:user.id, at, kind:mode, overall, notes:notes.trim(),
        timezone:localTimeZone(), certainty:"autorrelato",
        scores:Object.fromEntries(parsed),
        sleep:{
          ...sleep,bedtime:bedtime||null,waking:waking||null,
          status:sleepStatus,restorative,context:sleepContext.trim(),confounders:confounders.trim(),
          clinical:{note:clinicalNote.trim(),medications:medAssessments},
        },
        related_dose_ids:relatedDoseIds,
      }));
      try{await patientMutate(()=>assignCheckin(activeId,saved.id));}
      catch(e){toast.error("Check-in salvo, porém não vinculado ao prontuário: "+(e as Error).message);setOpen(false);return;}
      toast.success(mode==="basal"?"Check-in basal registrado.":"Check-in registrado.");
      setOpen(false);setNotes("");setScores({});setMedAssessments([]);setClinicalNote("");
    }catch(e){toast.error((e as Error).message);}finally{setBusy(false);}
  };
  return <Dialog open={open} onOpenChange={v=>{setOpen(v);if(v){setAt(new Date().toISOString());setMode(initialMode);}}}>
    <DialogTrigger asChild>{trigger}</DialogTrigger>
    <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
      <DialogHeader><DialogTitle>{mode==="basal"?"Check-in basal · ao acordar":"Check-in clínico · registro livre"}</DialogTitle></DialogHeader>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant={mode==="basal"?"default":"outline"} onClick={()=>setMode("basal")}>Basal / despertar</Button>
        <Button type="button" variant={mode==="livre"?"default":"outline"} onClick={()=>setMode("livre")}>Livre / durante o dia</Button>
      </div>
      <p className="text-xs text-muted-foreground">Sem necessidade de criar sessão. Todos os campos opcionais permanecem como não avaliados; não serão presumidos escores 50/100.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Data e hora<Input type="datetime-local" className="mt-1" value={toLocalInput(at)} onChange={e=>e.target.value&&setAt(fromLocalInput(e.target.value))}/></label>
        <label className="text-sm">Estado geral<select className="mt-1 h-10 w-full rounded border border-input bg-background px-2" value={overall} onChange={e=>setOverall(e.target.value)}>
          <option value="bem">Bem</option><option value="regular">Regular</option><option value="mal">Mal</option><option value="muito_mal">Muito mal</option>
        </select></label>
      </div>
      {includeSleep&&<fieldset className="space-y-2 rounded-lg border p-3">
        <legend className="px-1 text-sm font-semibold">{mode==="basal"?"Sono anterior ao despertar":"Sono e fadiga (preencha se pertinente)"}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <label className="text-xs">Horas dormidas<Input type="number" min="0" max="24" step=".25" value={hours} onChange={e=>setHours(e.target.value)}/></label>
          <label className="text-xs">Latência (min)<Input type="number" min="0" step="1" value={latency} onChange={e=>setLatency(e.target.value)}/></label>
          <label className="text-xs">Despertares<Input type="number" min="0" step="1" value={wakeUps} onChange={e=>setWakeUps(e.target.value)}/></label>
          <label className="text-xs">Deitou-se às<Input type="time" value={bedtime} onChange={e=>setBedtime(e.target.value)}/></label>
          <label className="text-xs">Acordou às<Input type="time" value={waking} onChange={e=>setWaking(e.target.value)}/></label>
          <label className="text-xs">Padrão<select className="h-10 w-full rounded border border-input bg-background px-2" value={sleepStatus} onChange={e=>setSleepStatus(e.target.value)}>
            <option value="nao_informado">Não informado</option><option value="regular">Dormiu habitualmente</option>
            <option value="parcial">Privação parcial</option><option value="total">Privação total</option>
            <option value="fragmentado">Sono fragmentado</option><option value="invertido">Ciclo invertido</option>
          </select></label>
          <label className="col-span-2 text-xs sm:col-span-3">Sensação de sono reparador<select className="h-10 w-full rounded border border-input bg-background px-2" value={restorative} onChange={e=>setRestorative(e.target.value)}>
            <option value="nao_avaliado">Não avaliado</option><option value="sim">Reparador</option>
            <option value="parcial">Parcialmente reparador</option><option value="nao">Não reparador</option>
          </select></label>
        </div>
        <label className="block text-xs">Descrição do sono: pesadelos, despertares, sonolência matinal, horários, fatores ambientais<Textarea rows={2} value={sleepContext} onChange={e=>setSleepContext(e.target.value)}/></label>
      </fieldset>}
      <fieldset className="rounded-lg border p-3">
        <legend className="px-1 text-sm font-semibold">Sintomas e funcionamento · escalas 0–100</legend>
        <p className="mb-2 text-xs text-muted-foreground">Selecione somente os itens efetivamente avaliados. Valores maiores significam MAIS daquele atributo (inclusive ansiedade ou insônia).</p>
        <div className="grid gap-2 sm:grid-cols-2">{fields.map(([key,meta])=><label key={key} className="flex items-center justify-between gap-2 text-xs">
          <span>{meta.label}</span><Input aria-label={meta.label} className="w-20" type="number" inputMode="numeric" min="0" max="100" step="1"
            placeholder="—" value={scores[key]??""} onChange={e=>setScores(prev=>({...prev,[key]:e.target.value}))}/>
        </label>)}</div>
      </fieldset>
      <label className="block text-sm">Relato e sintomas observados agora<Textarea rows={3} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Descreva espontaneamente sintomas novos, duração, intensidade, início e mudanças."/></label>
      <label className="block text-sm">Fatores de confusão e contexto<Textarea rows={2} value={confounders} onChange={e=>setConfounders(e.target.value)} placeholder="Estresse, cafeína, privação de sono, infecção, outras substâncias, eventos do dia…"/></label>
      <fieldset className="space-y-2 rounded-lg border p-3">
        <legend className="px-1 text-sm font-semibold">Avaliação individual dos medicamentos · profissional</legend>
        <p className="text-xs text-muted-foreground">Associação clínica anotada não equivale a reação adversa confirmada. Data de início, dose, latência, dechallenge/rechallenge e causas concorrentes precisam ser avaliadas.</p>
        <select aria-label="Medicamento avaliado" className="h-10 w-full rounded border border-input bg-background px-2 text-sm" value={selectedMed} onChange={e=>setSelectedMed(e.target.value)}>
          <option value="">Selecione medicamento ativo do prontuário</option>
          {medications.map(m=><option key={m.id} value={m.id}>{m.medication_name} · {m.formulation}</option>)}
        </select>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs">Impressão<select className="h-10 w-full rounded border border-input bg-background px-2" value={impression} onChange={e=>setImpression(e.target.value)}>
            <option value="indeterminado">Indeterminado</option><option value="beneficio_suspeito">Benefício suspeito</option>
            <option value="efeito_adverso_suspeito">Efeito adverso suspeito</option><option value="sem_alteracao_percebida">Sem alteração percebida</option>
          </select></label>
          <label className="text-xs">Relação temporal<select className="h-10 w-full rounded border border-input bg-background px-2" value={onset} onChange={e=>setOnset(e.target.value)}>
            <option value="desconhecido">Não estabelecida</option><option value="apos_dose">Após administração</option>
            <option value="apos_inicio">Após início do tratamento</option><option value="apos_ajuste">Após ajuste de dose</option>
            <option value="preexistente">Preexistente ao medicamento</option><option value="persistente">Persistente durante uso estável</option>
          </select></label>
        </div>
        <Input aria-label="Sintoma ou efeito associado" placeholder="Sintoma/benefício, ex.: aumento de ansiedade" value={symptom} onChange={e=>setSymptom(e.target.value)}/>
        <Textarea rows={2} placeholder="Nota médica: raciocínio, hipóteses e alternativas" value={medNote} onChange={e=>setMedNote(e.target.value)}/>
        <Button type="button" variant="secondary" onClick={addAssessment}>+ Registrar avaliação deste medicamento</Button>
        {medAssessments.map((a,i)=><div key={i} className="flex items-start justify-between gap-2 rounded border p-2 text-xs">
          <p><strong>{a.medicationName}</strong> · {a.impression} · {a.symptom}<span className="block text-muted-foreground">{a.note}</span></p>
          <Button type="button" size="sm" variant="ghost" onClick={()=>setMedAssessments(v=>v.filter((_,j)=>j!==i))}>Remover</Button>
        </div>)}
        <label className="block text-xs">Síntese clínica livre (sem atribuição automática)<Textarea rows={3} value={clinicalNote} onChange={e=>setClinicalNote(e.target.value)}/></label>
      </fieldset>
      {relatedDoseIds.length>0&&<p className="text-xs text-muted-foreground">Vínculo com {relatedDoseIds.length} administração(ões). Proximidade temporal não prova causalidade.</p>}
      <DialogFooter><Button type="button" variant="outline" onClick={()=>setOpen(false)}>Cancelar</Button><Button disabled={busy} onClick={()=>void save()}>Salvar check-in</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
