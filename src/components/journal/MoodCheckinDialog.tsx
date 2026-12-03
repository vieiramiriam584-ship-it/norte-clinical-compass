import {useServerFn} from "@tanstack/react-start";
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
import { patientTargets,treatmentQuestions,initialCheckinQuestions,readLocalSymptoms,type CheckinFrame } from "@/lib/engine/treatment-checkin";
import { checkinContext } from "@/lib/engine/checkin-context";
import { interpretWithAI } from "@/lib/ai/interpret.functions";
import { fromLocalInput, toLocalInput, localTimeZone } from "@/lib/format";

type Mode = "basal" | "livre";
const num = (v:string) => v.trim() ? Number(v.replace(",", ".")) : null;

type CheckinProps={trigger:ReactNode;relatedDoseIds?:string[];patientId?:string;includeSleep?:boolean;initialMode?:Mode};

function useModeField<T>(mode:Mode,initial:T):[T,(value:T)=>void] {
  const [values,setValues]=useState({basal:initial,livre:initial});
  return [values[mode],value=>setValues(previous=>({...previous,[mode]:value}))];
}

export function MoodCheckinDialog(props:CheckinProps){
  const [session,setSession]=useState(0);
  return <CheckinForm key={session} {...props} finish={()=>setSession(n=>n+1)}/>;
}

function CheckinForm({trigger,relatedDoseIds=[],patientId,includeSleep=true,initialMode="livre",finish}:CheckinProps&{finish:()=>void}){
  const interpretText=useServerFn(interpretWithAI);
  const mutate=useMutate(), patientMutate=usePatientMutate();
  const {patient,ws,data}=useApp();
  const inventory=useMedicationInventory(patient?.id ?? "");

  const [mode,setMode]=useState<Mode>(initialMode);
  const [additional,setAdditional]=useModeField(mode,false),[doseRef,setDoseRef]=useModeField(mode,"");
  const [purpose,setPurpose]=useState("Rápido"),[unrated,setUnrated]=useModeField<Record<string,string>>(mode,{});
  const [open,setOpen]=useState(false);

  const [at,setAt]=useState(new Date().toISOString());
  const [overall,setOverall]=useModeField(mode,"");
  const [notes,setNotes]=useModeField(mode,"");
  const [scores,setScores]=useModeField<Record<string,string>>(mode,{});
  const [hours,setHours]=useModeField(mode,""),[latency,setLatency]=useModeField(mode,""),[wakeUps,setWakeUps]=useModeField(mode,"");
  const [bedtime,setBedtime]=useModeField(mode,""),[waking,setWaking]=useModeField(mode,"");
  const [sleepStatus,setSleepStatus]=useState("nao_informado"),[restorative,setRestorative]=useState("nao_avaliado");
  const [sleepContext,setSleepContext]=useModeField(mode,""),[confounders,setConfounders]=useModeField(mode,"");
  const [clinicalNote,setClinicalNote]=useModeField(mode,"");
  const [perceived,setPerceived]=useModeField<Record<string,string>>(mode,{});
  const [readings,setReadings]=useModeField<CheckinFrame["readings"]>(mode,[]);
  const [reading,setReading]=useState(false),[busy,setBusy]=useState(false);
  const [pending,setPending]=useState<{patient:string;id:string}|null>(null);
  const day=toLocalInput(at).slice(0,10);
  const medications=(inventory.data?.medications??[]).filter(m=>m.status==="ativo"&&(!m.start_date||m.start_date<=day)&&(!m.end_date||m.end_date>=day));
  const questions=treatmentQuestions(medications,patientTargets(ws,patient?.id??""),ws.effects,mode);
  const targetKeys=new Set(patientTargets(ws,patient?.id??"").map(t=>t.key));
  const mainQuestions=initialCheckinQuestions(mode,questions,targetKeys);
  const shown=additional?questions:mainQuestions;
  const [morningDose,setMorningDose]=useState("");
  const earlier=ws.doses.filter(d=>!d.demo&&!d.archived&&Date.parse(d.at)<=Date.parse(at)).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  const referenceDose=mode==="livre"&&purpose==="Pós-dose"?earlier.find(d=>d.id===(doseRef||relatedDoseIds[0])):undefined;
  const interpret=async()=>{
    setReading(true);try{
      const r=await interpretText({data:{text:notes,knownSubstances:medications.map(m=>m.medication_name)}});
      if(!r.ok){setReadings(readLocalSymptoms(notes));toast.info((r.error??"IA indisponível.")+" Leitura local por termos aplicada.");return;}
      const items=r.items.filter(i=>i.kind==="symptom"&&i.symptom?.trim()&&i.evidence_span.trim()&&notes.includes(i.evidence_span)).map(i=>({quote:i.evidence_span,meaning:(i.negated?"Negado":i.uncertain?"Incerto":"Mencionado")+" · "+i.symptom}));
      setReadings(items);if(!items.length)toast.info("Nenhuma manifestação explícita identificada.");
    }catch{setReadings(readLocalSymptoms(notes));toast.info("Leitura local por termos aplicada.");}finally{setReading(false);}
  };
  const save=async()=>{
    if(busy)return;
    if(pending){
      setBusy(true);
      try{const active=await requireAccountPatient();if(active.id!==pending.patient)throw new Error("Reabra o prontuário original.");
        await patientMutate(()=>assignCheckin(active.id,pending.id));finish();toast.success("Check-in vinculado.");
      }catch(e){toast.error((e as Error).message);}finally{setBusy(false);}
      return;
    }
    if(mode==="livre"&&purpose==="Pós-dose"&&!referenceDose){toast.error("Vincule uma administração registrada antes deste check-in.");return;}
    const parsed=Object.entries(scores).filter(([k,v])=>v.trim()&&questions.some(q=>q.key===k)).map(([k,v])=>[k,num(v)] as const);
    if(parsed.some(([,v])=>v===null||!Number.isFinite(v)||v<0||v>100)){toast.error("As escalas devem estar entre 0 e 100.");return;}
    const withSleep=mode==="basal"&&includeSleep;
    const sleep={hours:withSleep?num(hours):null,latencyMinutes:withSleep?num(latency):null,awakenings:withSleep?num(wakeUps):null};
    if(Object.entries(sleep).some(([,v])=>v!==null&&(!Number.isFinite(v)||v<0))
      ||sleep.hours!==null&&sleep.hours>24
      ||sleep.awakenings!==null&&!Number.isInteger(sleep.awakenings)){toast.error("Confira os dados de sono.");return;}
    if(inventory.isLoading||inventory.isError){toast.error("A lista de tratamentos precisa ser carregada.");return;}
    if(!overall&&!clinicalNote.trim()&&!confounders.trim()&&!(mode==="basal"&&morningDose)&&!referenceDose&&!Object.values(unrated).some(Boolean)&&!Object.values(perceived).some(v=>v.trim())&&!notes.trim()&&!parsed.length&&sleep.latencyMinutes===null&&sleep.awakenings===null&&(!withSleep||(!waking&&!bedtime&&restorative==="nao_avaliado"))&&sleep.hours===null&&(!withSleep||(!sleepContext.trim()&&sleepStatus==="nao_informado"))){
      toast.error("Registre pelo menos uma observação antes de salvar.");return;
    }
    setBusy(true);
    try{
      const {id:activeId}=await requireAccountPatient();
      if(patientId&&patientId!==activeId)throw new Error("O paciente informado não é o perfil ativo.");
      if(patient?.id!==activeId)throw new Error("O prontuário ativo mudou. Reabra o check-in.");
      const frame=checkinContext(ws,data,at,medications,questions,perceived,readings,referenceDose?[...new Set([...relatedDoseIds,referenceDose.id])]:relatedDoseIds);
      const user=await currentUser();
      const saved=await mutate(()=>insertRow("checkins",{
        user_id:user.id, at, kind:mode, overall, notes:notes.trim(),
        timezone:localTimeZone(), certainty:"autorrelato",
        scores:Object.fromEntries(parsed),
        sleep:{
          ...sleep,bedtime:withSleep&&bedtime||null,waking:withSleep&&waking||null,
          status:withSleep?sleepStatus:"nao_informado",restorative:withSleep?restorative:"nao_avaliado",context:withSleep?sleepContext.trim():"",confounders:confounders.trim(),
          clinical:{morning_dose_context:mode==="basal"?morningDose:null,reference_dose_id:referenceDose?.id??null,purpose:mode==="basal"?"Basal":purpose,unrated:Object.fromEntries(Object.entries(unrated).filter(([k,v])=>v&&!scores[k]?.trim()&&questions.some(q=>q.key===k))),effect_summary:clinicalNote.trim(),unified:JSON.parse(JSON.stringify(frame))},
        },
        related_dose_ids:frame.exposures.map(d=>d.id),
      }));
      try{await patientMutate(()=>assignCheckin(activeId,saved.id));}
      catch(e){toast.error("Check-in salvo, porém não vinculado ao prontuário: "+(e as Error).message);setPending({patient:activeId,id:saved.id});return;}
      toast.success(mode==="basal"?"Check-in basal registrado.":"Check-in registrado.");
      finish();
    }catch(e){toast.error((e as Error).message);}finally{setBusy(false);}
  };
  return <Dialog open={open} onOpenChange={v=>{if(busy||reading)return;if(!v&&!pending){finish();return;}setOpen(v);if(v&&!pending){setAt(new Date().toISOString());setMode(initialMode);}}}>
    <DialogTrigger asChild>{trigger}</DialogTrigger>
    <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
      <DialogHeader><DialogTitle>{mode==="basal"?"Check-in basal · ao acordar":"Check-in clínico · registro livre"}</DialogTitle></DialogHeader>
      {pending?<p role="status">O registro já foi salvo. Tente concluir o vínculo ao prontuário.</p>:<>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant={mode==="basal"?"default":"outline"} disabled={reading||busy} onClick={()=>setMode("basal")}>Basal / despertar</Button>
        <Button type="button" variant={mode==="livre"?"default":"outline"} disabled={reading||busy} onClick={()=>setMode("livre")}>Livre / durante o dia</Button>
      </div>
      {mode==="livre"&&<label>Modalidade <select value={purpose} onChange={e=>setPurpose(e.target.value)}>{["Rápido","Diário","Pós-dose","Avaliação periódica"].map(v=><option key={v}>{v}</option>)}</select></label>}
      {mode==="livre"&&purpose==="Pós-dose"&&<label>Administração de referência <select value={referenceDose?.id??""} onChange={e=>setDoseRef(e.target.value)}><option value="">Escolher uma tomada registrada</option>{earlier.map(d=><option key={d.id} value={d.id}>{d.substance_name} · {toLocalInput(d.at).replace("T"," ")} · {d.amount} {d.unit}</option>)}</select></label>}
      <p className="text-xs text-muted-foreground">Sem necessidade de criar sessão. Todos os campos opcionais permanecem como não avaliados; não serão presumidos escores 50/100.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Data e hora<Input type="datetime-local" className="mt-1" value={toLocalInput(at)} onChange={e=>e.target.value&&setAt(fromLocalInput(e.target.value))}/></label>
        <label className="text-sm">{mode==="basal"?"Como você acordou?":"Como você está agora?"}<select className="mt-1 h-10 w-full rounded border border-input bg-background px-2" value={overall} onChange={e=>setOverall(e.target.value)}>
          <option value="">Não informado</option><option value="bem">Bem</option><option value="regular">Regular</option><option value="mal">Mal</option><option value="muito_mal">Muito mal</option>
        </select></label>
      </div>
      <label className="block text-sm">{mode==="basal"?"O que percebeu no corpo e no humor ao despertar?":"O que aconteceu desde o último registro?"}<Textarea rows={3} maxLength={4000} disabled={reading} value={notes} onChange={e=>{setNotes(e.target.value);setReadings([]);}} placeholder={mode==="basal"?"Como foi sair da cama? Algum efeito da noite persistiu?":"O que estava fazendo, o que mudou e como isso afetou sua atividade?"}/></label>
      <label className="block text-sm">{mode==="basal"?"O que pode ter influenciado esta manhã?":"O que ajudou ou dificultou nesse momento?"}<Textarea rows={2} value={confounders} onChange={e=>setConfounders(e.target.value)} placeholder="Estresse, cafeína, privação de sono, infecção, outras substâncias, eventos do dia…"/></label>
      {mode==="basal"&&includeSleep&&<fieldset className="space-y-2 rounded-lg border p-3">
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
        <p className="mb-2 text-xs text-muted-foreground">Avalie uma vez cada item. Deixe em branco o que não observou ou não teve oportunidade de avaliar.</p>
        {questions.length>mainQuestions.length&&<Button type="button" variant="outline" onClick={()=>setAdditional(!additional)}>{additional?"Exibir itens pertinentes":"Avaliar outros sintomas"}</Button>}
        {shown.map(q=><div key={q.key} className="my-2 flex items-center justify-between gap-3 border-b pb-2 text-xs">
          <span><strong>{q.label}</strong> · {q.question}<small className="block">0 = {q.direction==="up"?"capacidade mínima":"ausente"} · 100 = {q.direction==="up"?"capacidade máxima":"intensidade máxima"}</small>
          <small>{[...new Set([...q.targets,...q.monitor,...q.adverse])].map(id=>medications.find(m=>m.id===id)?.medication_name).filter(Boolean).join(" · ")}</small></span>
          <div><select aria-label={"Situação de "+q.label} value={unrated[q.key]??""} onChange={e=>{setUnrated({...unrated,[q.key]:e.target.value});if(e.target.value)setScores({...scores,[q.key]:""});}}><option value="">Pontuar</option><option>Não avaliado</option><option>Não se aplica</option><option>Não sei</option></select><Input disabled={!!unrated[q.key]} aria-label={q.label} className="w-20 shrink-0" type="number" min="0" max="100" placeholder="—" value={scores[q.key]??""} onChange={e=>setScores({...scores,[q.key]:e.target.value})}/></div></div>)}
      </fieldset>
      <Button type="button" variant="outline" disabled={reading||!notes.trim()} onClick={()=>void interpret()}>Interpretar manifestações do relato</Button>
      {readings.map((r,i)=><div key={i} className="text-xs">{r.meaning} · “{r.quote}” <button onClick={()=>setReadings(readings.filter((_,j)=>j!==i))}>Remover interpretação</button></div>)}
      <fieldset className="space-y-2 rounded border p-3"><legend>{mode==="basal"?"Medicações e efeitos ao acordar":"Efeitos percebidos desde o último registro"}</legend>
        {mode==="basal"&&<label className="block text-sm">Em relação às medicações da manhã, este registro foi feito
          <select className="ml-2 rounded border bg-background" value={morningDose} onChange={e=>setMorningDose(e.target.value)}>
            <option value="">Não informado</option>{["Antes da primeira tomada","Após uma tomada","Sem medicação prevista pela manhã","Não lembro"].map(v=><option key={v}>{v}</option>)}
          </select></label>}
        <label className="block text-sm">{mode==="basal"?"Resumo dos efeitos da noite e da manhã":"Algum efeito que valha registrar em uma frase?"}<Textarea rows={mode==="basal"?3:1} value={clinicalNote} onChange={e=>setClinicalNote(e.target.value)}/></label>
        <details key={mode} open={mode==="basal"||undefined}><summary className="cursor-pointer text-sm">Detalhar por medicamento ({medications.length})</summary>
        {inventory.isLoading&&<p>Carregando tratamentos…</p>}{inventory.isError&&<button onClick={()=>void inventory.refetch()}>Recarregar tratamentos</button>}
        {medications.map(m=><label key={m.id} className="block text-xs"><strong>{m.medication_name}</strong> · {m.formulation} · {m.prescribed_dose}
        <Input aria-label={"Percepção sobre "+m.medication_name} placeholder="Percebeu benefício, desconforto ou outra mudança?" value={perceived[m.id]??""} onChange={e=>setPerceived({...perceived,[m.id]:e.target.value})}/></label>)}
        </details>
      </fieldset>
      {relatedDoseIds.length>0&&<p className="text-xs text-muted-foreground">Vínculo com {relatedDoseIds.length} administração(ões). Proximidade temporal não prova causalidade.</p>}
      </>}
      <DialogFooter><Button type="button" variant="outline" disabled={busy||reading} onClick={()=>pending?setOpen(false):finish()}>Cancelar</Button><Button disabled={busy||reading||inventory.isLoading||inventory.isError} onClick={()=>void save()}>{pending?"Concluir vínculo":"Salvar check-in"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
