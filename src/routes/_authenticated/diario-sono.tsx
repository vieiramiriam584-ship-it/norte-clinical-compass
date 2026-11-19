import {useState} from "react";
import {createFileRoute} from "@tanstack/react-router";
import {toast} from "sonner";
import {PageHeader,Section,Field} from "@/components/kit";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {PatientAnalysisGate} from "@/components/patients/PatientAnalysisGate";
import {useApp} from "@/lib/db/use-app";
import {currentUser,insertRow,updateRow,useMutate} from "@/lib/db/workspace";
import {requireAccountPatient} from "@/lib/db/account-patient";
import {localTimeZone} from "@/lib/format";
import {displayDay,localDay,previousDay,nightsFrom} from "@/lib/engine/night-diary";

export const Route=createFileRoute("/_authenticated/diario-sono")({component:()=> <PatientAnalysisGate area="Diário do sono"><SleepDiary/></PatientAnalysisGate>});
function SleepDiary(){
 const {ws,patient}=useApp(),mutate=useMutate();
 const nights=nightsFrom(ws.checkins);
 const [date,setDate]=useState(()=>localDay(new Date()));
 const current=nights.find(n=>n.day===date);
 const [draft,setDraft]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false);
 const value=(k:string)=>draft[k]??String(current?.s[k]??"");
 const change=(k:string,v:string)=>setDraft(old=>({...old,[k]:v}));
 const choose=(d:string)=>{if(d){setDate(d);setDraft({});}};
 async function save(){
   if(!patient||busy)return;
   setBusy(true);
   try{
     if((await requireAccountPatient()).id!==patient.id)throw new Error("O paciente ativo mudou.");
     if(!Object.keys(draft).length)throw new Error("Preencha pelo menos um campo.");
     const sleep={...current?.s,diary:"night",patient_id:patient.id,wakeDate:date,
       bedDate:value("bedDate")||previousDay(date),bedtime:value("bedtime"),waking:value("waking"),context:value("context"),terror:value("terror"),restorative:value("restorative"),status:value("status"),
       goalHours:value("goalHours")!==""?Number(value("goalHours")):null,hours:value("hours")!==""?Number(value("hours")):null,awakenings:value("awakenings")!==""?Number(value("awakenings")):null,latencyMinutes:value("latencyMinutes")!==""?Number(value("latencyMinutes")):null};
     if(sleep.bedtime&&sleep.waking&&new Date(sleep.bedDate+"T"+sleep.bedtime)>new Date(date+"T"+sleep.waking))throw new Error("O horário de deitar precisa anteceder o despertar.");
     const at=new Date(date+"T"+(sleep.waking||"12:00")).toISOString();
     const payload={at,sleep:JSON.parse(JSON.stringify(sleep)),timezone:localTimeZone()};
     if(current?.s.diary==="night")await mutate(()=>updateRow("checkins",current.row.id,payload));
     else {
       const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(patient.id+"|sleep|"+date)));
       const h=Array.from(digest.slice(0,16),b=>b.toString(16).padStart(2,"0")).join("");
       const id=[h.slice(0,8),h.slice(8,12),"4"+h.slice(13,16),"8"+h.slice(17,20),h.slice(20)].join("-");
       const user=await currentUser();
       await mutate(()=>insertRow("checkins",{...payload,id,user_id:user.id,kind:"livre",certainty:"autorrelato",overall:"",notes:""}));
     }
     setDraft({});toast.success("Noite registrada.");
   }catch(e){toast.error((e as Error).message);}finally{setBusy(false);}
 }
 return <div><PageHeader eyebrow="Acompanhamento longitudinal" title="Diário do sono" description="Escolha a data em que acordou para registrar a noite anterior."/>
 <Section title={"Noite de "+displayDay(previousDay(date))+" para "+displayDay(date)}>
 <form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();void save();}}>
 <Field label="Data do despertar"><Input type="date" required value={date} max={localDay(new Date())} onChange={e=>choose(e.target.value)}/></Field>
 <Field label="Data em que se deitou"><Input type="date" value={value("bedDate")||previousDay(date)} max={date} onChange={e=>change("bedDate",e.target.value)}/></Field>
 {([["bedtime","Deitou-se às"],["waking","Acordou às"]] as const).map(([k,label])=><Field key={k} label={label}><Input type="time" value={value(k)} onChange={e=>change(k,e.target.value)}/></Field>)}
 {([["hours","Horas efetivamente dormidas",24,.01],["goalHours","Duração habitual desejada (h)",24,.01],["awakenings","Despertares estimados",undefined,1],["latencyMinutes","Minutos até adormecer",undefined,1]] as const).map(([k,label,max,step])=><Field key={k} label={label}><Input type="number" min={0} max={max} step={step} value={value(k)} onChange={e=>change(k,e.target.value)}/></Field>)}
 {([["terror","Episódio percebido como terror noturno?",["Sim","Não","Incerto"]],["restorative","Sentiu o sono reparador?",["Sim","Parcialmente","Não"]],["status","Padrão percebido",["regular","fragmentado","parcial","total","invertido"]]] as const).map(([k,label,options])=><Field key={k} label={label}><select value={value(k)} onChange={e=>change(k,e.target.value)}><option value="">Não informado</option>{options.map(o=><option key={o}>{o}</option>)}</select></Field>)}
 <Field label="Como foi a noite?"><Textarea value={value("context")} onChange={e=>change("context",e.target.value)} placeholder="Pesadelos, dor, ruído, sonolência ao despertar…"/></Field>
 <Button type="submit" disabled={busy}>{current?.s.diary==="night"?"Atualizar noite":"Salvar noite"}</Button></form></Section>
 <Section className="mt-4" title="Noites registradas">{nights.length?nights.map(n=><button key={n.day} className="block w-full border-b p-2 text-left text-sm" onClick={()=>choose(n.day)}>{displayDay(n.day)} · {n.s.hours==null?"Duração não informada":String(n.s.hours)+" h"} · despertares: {String(n.s.awakenings??"—")} · reparador: {String(n.s.restorative||"—")}</button>):<p>Nenhuma noite registrada.</p>}</Section></div>;
}
