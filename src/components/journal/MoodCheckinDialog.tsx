import { requireAccountPatient } from "@/lib/db/account-patient";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { currentUser, insertRow, useMutate } from "@/lib/db/workspace";
import { assignCheckin, usePatientMutate } from "@/lib/db/patients";
import { fromLocalInput, toLocalInput, localTimeZone } from "@/lib/format";

export function MoodCheckinDialog({trigger,relatedDoseIds=[],patientId}:{trigger:React.ReactNode;relatedDoseIds?:string[];patientId?:string}){
  const mutate=useMutate();
  const patientMutate=usePatientMutate();
  const [open,setOpen]=useState(false);
  const [at,setAt]=useState(new Date().toISOString());
  const [overall,setOverall]=useState("regular");
  const [notes,setNotes]=useState("");
  const [mood,setMood]=useState(50);
  const [anxiety,setAnxiety]=useState(50);
  const [energy,setEnergy]=useState(50);
  const [sleepQuality,setSleepQuality]=useState(50);
  const [hours,setHours]=useState("");
  const [latency,setLatency]=useState("");
  const [wakeUps,setWakeUps]=useState("");
  const [busy,setBusy]=useState(false);
  const save=async()=>{
    setBusy(true);
    try{
      const {id: activeId}=await requireAccountPatient();
      if(patientId && patientId !== activeId) throw new Error("Perfil indisponível.");
      const user=await currentUser();
      const sleep = {
        hours:hours.trim()===""?null:Number(hours),
        latencyMinutes:latency.trim()===""?null:Number(latency),
        awakenings:wakeUps.trim()===""?null:Number(wakeUps),
      };
      if(Object.values(sleep).some(v=>v!=null&&(!Number.isFinite(v)||v<0)) || (sleep.hours!=null&&sleep.hours>24)){
        toast.error("Confira os dados de sono.");return;
      }
      const saved=await mutate(()=>insertRow("checkins",{
        user_id:user.id,at,kind:"humor",overall,notes,
        timezone:localTimeZone(),certainty:"autorrelato",
        scores:{humor:mood,ansiedade:anxiety,energia:energy,qualidade_sono:sleepQuality},
        sleep,related_dose_ids:relatedDoseIds,
      }));
      {try{await patientMutate(()=>assignCheckin(activeId,saved.id));}
        catch(e){toast.error("Check-in salvo, mas não foi vinculado ao paciente: "+(e as Error).message);setOpen(false);return;}}
      toast.success("Check-in de humor registrado.");
      setOpen(false);setNotes("");
    }catch(e){toast.error((e as Error).message);}
    finally{setBusy(false);}
  };
  const sliders=[["Humor",mood,setMood],["Ansiedade",anxiety,setAnxiety],["Energia",energy,setEnergy],["Qualidade do sono",sleepQuality,setSleepQuality]] as const;
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild>{trigger}</DialogTrigger>
    <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
      <DialogHeader><DialogTitle>Check-in de humor, sono e sintomas</DialogTitle></DialogHeader>
      <label className="text-sm">Data e hora<Input className="mt-1" type="datetime-local" value={toLocalInput(at)} onChange={e=>e.target.value&&setAt(fromLocalInput(e.target.value))}/></label>
      <label className="text-sm">Avaliação geral<select className="mt-1 h-9 w-full rounded border border-input bg-card px-2" value={overall} onChange={e=>setOverall(e.target.value)}>
        <option value="bem">Bem</option><option value="regular">Regular</option><option value="mal">Mal</option><option value="muito_mal">Muito mal</option>
      </select></label>
      <p className="text-xs text-muted-foreground">Escalas 0–100 são avaliações feitas por você, não calculadas por farmacocinética.</p>
      {sliders.map(([label,value,setter])=><label key={label} className="block text-sm">
        <span className="flex justify-between"><span>{label}</span><strong>{value}/100</strong></span>
        <input type="range" className="mt-1 w-full accent-primary" min={0} max={100} value={value} onChange={e=>setter(Number(e.target.value))}/>
      </label>)}
      <div className="grid grid-cols-3 gap-2">
        <label className="text-xs">Horas dormidas<Input type="number" inputMode="decimal" min="0" max="24" step=".25" value={hours} onChange={e=>setHours(e.target.value)}/></label>
        <label className="text-xs">Latência (min)<Input type="number" inputMode="numeric" min="0" value={latency} onChange={e=>setLatency(e.target.value)}/></label>
        <label className="text-xs">Despertares<Input type="number" inputMode="numeric" min="0" value={wakeUps} onChange={e=>setWakeUps(e.target.value)}/></label>
      </div>
      <label className="text-sm">Notas: sintomas, contexto, cafeína, estresse, fatores de confusão
        <Textarea className="mt-1" rows={4} value={notes} onChange={e=>setNotes(e.target.value)}/>
      </label>
      {relatedDoseIds.length>0&&<p className="text-xs text-muted-foreground">O check-in será vinculado a {relatedDoseIds.length} exposição(ões) selecionadas. Vínculo não estabelece causalidade.</p>}
      <DialogFooter><Button variant="outline" onClick={()=>setOpen(false)}>Cancelar</Button><Button disabled={busy} onClick={()=>void save()}>Salvar check-in</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
