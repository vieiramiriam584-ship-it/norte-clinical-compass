import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileUp, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Section } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { normalize } from "@/lib/domain";
import { invalidateWorkspace } from "@/lib/db/workspace";
import { executeImport, type ImportReport } from "@/lib/migration/execute";
import { parseFractonBackup, type FractonSummary } from "@/lib/migration/fracton";

type Preview = ReturnType<typeof parseFractonBackup>;
export function FractonImporter() {
  const qc=useQueryClient();
  const {ws}=useApp();
  const [raw,setRaw]=useState<unknown>(null);
  const [fileName,setFileName]=useState("");
  const [offset,setOffset]=useState("-03:00");
  const [confirmed,setConfirmed]=useState(false);
  const [preview,setPreview]=useState<Preview|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState("");
  const [report,setReport]=useState<ImportReport|null>(null);
  const matches=useMemo(()=>preview?.summary.sourceNames.map(name=>{
    const s=ws.substances.find(v=>!v.archived && [v.name,v.generic,...v.synonyms].some(x=>normalize(x)===normalize(name)));
    return {name,matched:s?.name??null};
  })??[],[preview,ws.substances]);
  const parse=(input:unknown,sourceName:string,tz:string)=>{
    try{const p=parseFractonBackup(input,sourceName,tz);setPreview(p);setError("");}
    catch(e){setPreview(null);setError((e as Error).message);}
  };
  const load=async(files:FileList|null)=>{
    setRaw(null);setPreview(null);setConfirmed(false);setReport(null);
    const file=files?.[0];if(!file)return;
    if(file.size>10*1024*1024){setError("Arquivo excede 10 MB.");return;}
    try{const data:unknown=JSON.parse(await file.text());setRaw(data);setFileName(file.name);parse(data,file.name,offset);}
    catch(e){setError("JSON inválido: "+(e as Error).message);}
  };
  const run=async()=>{
    if(!preview||!confirmed)return;
    setBusy("Importando registros privados...");
    try{
      const r=await executeImport(preview.bundle,{ownerKeys:new Set(["sem_proprietario"]),includeDemo:false},setBusy);
      setReport(r);await invalidateWorkspace(qc);
      const n=r.entities.reduce((v,e)=>v+e.inserted,0);
      toast.success(n+" registro(s) criado(s); conferir relatório e vínculos.");
    }catch(e){toast.error("Importação não concluída: "+(e as Error).message);}
    finally{setBusy("");}
  };
  const metrics=(s:FractonSummary)=>[
    ["Sessões",s.sessions],["Administrações",s.administrations],["Notas",s.timedNotes],
    ["Check-ins",s.checkIns],["Sem fuso",s.naiveTimes],["Tempos inválidos",s.invalidTimes],
    ["Cronologias a revisar",s.unverifiedTimings],
  ] as const;
  return <Section title="Importar backup Fracton Journal (JSON)" description="Importação privada e idempotente: escolhe o arquivo no próprio dispositivo, pré-visualiza e confirma. Não cria fichas globais, não preenche PK/PD sem evidência e não envia o arquivo ao GitHub.">
    <label className="mb-3 flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed p-5 text-center text-sm hover:border-primary">
      <FileUp className="size-5"/>Selecionar fracton-journal-backup.json
      <span className="text-xs text-muted-foreground">Lido no navegador; nenhum dado é gravado até você confirmar.</span>
      <input type="file" className="sr-only" accept=".json,application/json" onChange={e=>{void load(e.target.files);e.target.value="";}}/>
    </label>
    {raw!==null&&<div className="space-y-2">
      <label className="block text-sm font-medium">Offset de origem para horários sem timezone (ex.: −03:00)
        <Input className="mt-1 max-w-48" value={offset} onChange={e=>{setOffset(e.target.value);setConfirmed(false);parse(raw,fileName,e.target.value)}} placeholder="-03:00"/>
      </label>
      <p className="text-xs text-muted-foreground">43+ eventos de backups semelhantes podem incluir timestamps UTC e horas locais misturados. Só os horários sem offset usarão este valor; confirme-o com o aplicativo de origem.</p>
    </div>}
    {error&&<p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    {preview&&<div className="mt-3 space-y-3">
      <p className="text-sm font-medium">{fileName} · Fracton Journal v1</p>
      <div className="flex flex-wrap gap-2">{metrics(preview.summary).map(([k,v])=><Badge key={k} variant="outline">{k}: {v}</Badge>)}</div>
      <div className="rounded-md border p-3">
        <p className="mb-2 text-sm font-medium">Correspondência com fichas pessoais</p>
        <div className="grid gap-1 sm:grid-cols-2">{matches.map(m=><p key={m.name} className="text-xs">{m.name} → <span className={m.matched?"text-success":"text-sev-moderate"}>{m.matched??"Sem correspondência; importará evento sem vínculo farmacológico"}</span></p>)}</div>
      </div>
      <div className="rounded-md border p-3 text-xs text-muted-foreground">
        <strong>Fidelidade da importação:</strong> notas e check-ins são anexados às sessões; entradas permanecem separadas e com IDs históricos para impedir duplicação. Cronologias subjetivas do backup permanecem apenas no histórico bruto, com origem e incerteza, sem se tornar curvas farmacológicas oficiais.
      </div>
      {preview.bundle.warnings.length>0&&<ul className="list-disc space-y-1 pl-5 text-xs text-sev-moderate">{preview.bundle.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul>}
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} className="mt-1"/>
        <span>Confirmo que o arquivo pertence à conta clínica correta, que conferi o fuso dos horários e que desejo importar estes dados privados sem substituir registros anteriores.</span>
      </label>
      <Button disabled={!confirmed||!!busy||preview.summary.invalidTimes>0} onClick={()=>{void run()}}><ShieldCheck className="size-4"/>{busy||"Confirmar importação segura"}</Button>
      {report&&<div className="rounded-md border p-3 text-sm">
        <strong>Resultado do lote {report.batchId}</strong>
        <div className="mt-2 grid gap-1">{report.entities.map(e=><p key={e.entity}>{e.entity}: {e.inserted} incluídos · {e.duplicates} duplicados ignorados · {e.unlinked} sem vínculo · {e.errors.length} erros</p>)}</div>
        {!!report.entities.flatMap(e=>e.errors).length&&<p className="mt-2 text-destructive">Erros: {report.entities.flatMap(e=>e.errors).slice(0,8).join(" | ")}</p>}
      </div>}
    </div>}
  </Section>;
}
