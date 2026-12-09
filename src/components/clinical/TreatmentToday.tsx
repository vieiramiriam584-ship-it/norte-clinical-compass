import {useMemo} from "react";
import {useMedicationInventory} from "@/lib/db/medication-inventory";
import type {Workspace} from "@/lib/db/workspace";
import {analyzeTreatmentExposure} from "@/lib/engine/treatment-exposure";
import {CLINICAL_ZONE} from "@/lib/engine/clinical-workbench";

export function TreatmentToday({ws,patientId,now}:{ws:Workspace;patientId:string;now:number}){
  const inventory=useMedicationInventory(patientId);
  const medications=inventory.data?.medications;
  const rows=useMemo(()=>(medications??[]).filter(m=>m.status==="ativo").map(m=>{
    const analysis=analyzeTreatmentExposure(m,ws.doses,medications??[],{patientId,now:new Date(now),timeZone:CLINICAL_ZONE,formulations:ws.formulations,days:1});
    return {m,today:analysis.days[0],streak:analysis.streak.daysInRow};
  }),[medications,patientId,ws.doses,ws.formulations,now]);
  return <section className="rounded-xl border bg-card p-4">
    <h3 className="font-semibold">Meu tratamento hoje</h3>
    {inventory.isLoading?<p>Carregando esquemas…</p>:inventory.error?<p role="alert">Falha ao consultar o tratamento.</p>:<>
      <p className="my-2 text-sm">{rows.filter(r=>r.today?.recorded).length} de {rows.length} esquemas ativos com tomada registrada hoje</p>
      <ul className="divide-y">{rows.map(({m,today,streak})=><li key={m.id} className="py-2 text-sm">
        <strong>{m.medication_name}</strong> · {m.route} · {today?.recorded??0}{today?.expected!=null?" de "+today.expected:""} tomada(s)
        <p>{today?.complete?"Esquema do dia completo":today?.recorded?"Registro reconhecido":"Aguardando registro"}</p>
        {today?.findings.some(f=>f.kind==="difference")&&<p>{[...new Set(today.findings.filter(f=>f.kind==="difference").map(f=>f.label))].join(" · ")}</p>}
        {streak>0&&<p className="text-xs text-primary">{streak} dia(s) consecutivos com esquema completo{streak>=3?" · Selo de "+([30,14,7,3].find(n=>streak>=n))+" dias":""}</p>}
      </li>)}</ul></>}
  </section>;
}
