import { useMemo, useState, useEffect } from "react";
import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LoadingBlock, PageHeader, Section } from "@/components/kit";
import { DoseDialog } from "@/components/doses/DoseDialog";
import { MoodCheckinDialog } from "@/components/journal/MoodCheckinDialog";
import { AssessmentView } from "@/components/interactions/AssessmentView";
import { useApp } from "@/lib/db/use-app";
import { usePatientWorkspace, usePatientMutate, updatePatient, assignDose, unassignDose, scopeIds } from "@/lib/db/patients";
import { buildPatientNarrative } from "@/lib/engine/patient-context";
import { exposureVisibility } from "@/lib/engine/exposure-visibility";
import { TreatmentInventoryPanel } from "@/components/patients/TreatmentInventoryPanel";
import { MethylphenidateRouteSketch } from "@/components/curves/MethylphenidateRouteSketch";
import { buildPkSeries, pkValueAt, sampleTimes } from "@/lib/engine/curves";
import { estimateCurve, phaseAt, relativeCurveAt } from "@/lib/pharma/curve-engine";
import { assessCombination } from "@/lib/engine/interactions";
import { toAppData } from "@/lib/db/adapter";
import { resolveExposureData } from "@/lib/engine/exposure-resolution";
import { fmtDateTime } from "@/lib/format";

export const Route=createFileRoute("/_authenticated/pacientes/$patientId")({component:PatientPage});
const H=3600000;
const palette=["#f43f5e","#60a5fa","#fbbf24","#c084fc","#2dd4bf","#fb923c","#a3e635"];
type Diag={name:string;status:string;source:string};
function diagnoses(v:unknown):Diag[]{
 return Array.isArray(v)?v.filter((x):x is Diag=>!!x&&typeof x==="object"&&!Array.isArray(x)&&typeof x.name==="string"&&typeof x.status==="string").map(x=>({name:x.name,status:x.status,source:String(x.source??"")})):[];
}
function PatientPage(){
 const {patientId}=Route.useParams();
 const {ws,isLoading:appLoading}=useApp();
 const pq=usePatientWorkspace();
 const mutate=usePatientMutate();
 const patient=pq.data?.patients.find(p=>p.id===patientId);
 const [form,setForm]=useState<Record<string,string>>({});
 const [diagnosisName,setDiagnosisName]=useState("");
 const [diagnosisSource,setDiagnosisSource]=useState("");
 const [confirmed,setConfirmed]=useState(false);
 const [saving,setSaving]=useState(false);
 const [assignId,setAssignId]=useState("");
 const [windowHours,setWindowHours]=useState(48);
 const [activeTab,setActiveTab]=useState("prontuario");
 const hash=useLocation({select:l=>l.hash});
 useEffect(()=>{
  if(hash==="#curvas"||hash==="curvas")setActiveTab("curvas");
  if(hash==="#interpretacao"||hash==="interpretacao")setActiveTab("interpretacao");
  if(hash==="#tratamento-estoque"||hash==="tratamento-estoque")setActiveTab("tratamento");
 },[hash]);
 const [showHistory,setShowHistory]=useState(false);
 const [at,setAt]=useState<number|null>(null);
 useEffect(()=>{
  if(!patient)return;
  setForm({
   psychiatric:patient.psychiatric,neurodevelopmental:patient.neurodevelopmental,
   cognitive_baseline:patient.cognitive_baseline,substance_use_history:patient.substance_use_history,
   current_treatment:patient.current_treatment,risk_history:patient.risk_history,
   safety_plan:patient.safety_plan,care_notes:patient.care_notes,
  });
 },[patient?.id,patient?.updated_at]);
 const doseIds=pq.data?scopeIds(pq.data,patientId).doseIds:new Set<string>();
 const checkinIds=pq.data?scopeIds(pq.data,patientId).checkinIds:new Set<string>();
 const scopedWs=useMemo(()=>({...ws,
  doses:ws.doses.filter(d=>doseIds.has(d.id)),
  checkins:ws.checkins.filter(c=>checkinIds.has(c.id)),
  // Existing global profile and tolerance records are NOT attributed to this patient.
  profile:null,tolerance:[],vitals:[],orthostatics:[],symptoms:[],journal:[],
 }),[ws,[...doseIds].sort().join(","),[...checkinIds].sort().join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
 const scopedData=useMemo(()=>resolveExposureData(toAppData(scopedWs)).data,[scopedWs]);
 const doseRows=scopedWs.doses.filter(d=>!d.archived).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
 const times=doseRows.map(d=>Date.parse(d.at)).filter(Number.isFinite);
 const last=times.length?Math.max(...times):Date.now();
 const now=Date.now();
 const recent=times.some(t=>t<=now&&now-t<24*H);
 const end=recent?now+2*H:last+6*H;
 const start=end-windowHours*H;
 const cursor=Math.min(end,Math.max(start,at??(recent?now:last)));
 const classified=doseRows.map(d=>{
   const log=scopedData.logs.find(l=>l.id===d.id);
   const substance=scopedData.substances.find(s=>s.id===log?.substanceId);
   return {d,state:log?exposureVisibility(log,substance,cursor).state:"history"};
 });
 const visible=classified.filter(x=>showHistory||x.state==="current"||x.state==="uncertain").map(x=>x.d);
 const residual=classified.filter(x=>x.state==="residual").map(x=>x.d);
 const pk=useMemo(()=>buildPkSeries(scopedData,visible.map(d=>d.id),end),[scopedData,visible.map(d=>d.id).join(","),end]); // eslint-disable-line react-hooks/exhaustive-deps
 const graph=useMemo(()=>sampleTimes(start,end,220).map(t=>{
  const result:Record<string,number>={t};
  pk.series.forEach((s,i)=>{result["s"+i]=Number(pkValueAt(s,scopedData,t).toFixed(4))});
  return result;
 }),[start,end,pk,scopedData]);
 const identity=(d:typeof doseRows[number])=>(d.substance_id||d.substance_name)+"|"+d.route.toLowerCase();
 const names=[...new Set(visible.map(identity))];
 const color=(key:string)=>palette[Math.max(0,names.indexOf(key))%palette.length];
 const colorForDose=(d:typeof doseRows[number])=>color(identity(d));
 const relevantIds=[...visible,...residual].filter(d=>Date.parse(d.at)<=cursor).map(d=>d.id);
 const assessment=useMemo(()=>assessCombination(scopedWs,scopedData,{doseIds:relevantIds,referenceTime:cursor}),
  [scopedWs,scopedData,relevantIds.join(","),cursor]); // eslint-disable-line react-hooks/exhaustive-deps
 const narratives=patient?buildPatientNarrative(patient,doseRows.map(d=>({id:d.id,at:d.at,name:d.substance_name,
  amount:d.amount,unit:d.unit,route:d.route})),scopedWs.checkins.map(c=>({id:c.id,at:c.at,overall:c.overall,notes:c.notes,scores:c.scores,sleep:c.sleep}))):[];
 const unassigned=pq.data?ws.doses.filter(d=>!d.archived&&!pq.data!.exposures.some(l=>l.dose_entry_id===d.id)):[];
 const patch=(k:string,v:string)=>setForm(x=>({...x,[k]:v}));
 const save=async()=>{
  if(!patient)return;setSaving(true);
  try{await mutate(()=>updatePatient(patientId,form));toast.success("Contexto clínico atualizado.");}
  catch(e){toast.error((e as Error).message)}finally{setSaving(false)}
 };
 const appendDiagnosis=async()=>{
  if(!patient||!diagnosisName.trim()||!confirmed){toast.error("Informe diagnóstico e confirme a origem do dado.");return;}
  const all=diagnoses(patient.confirmed_diagnoses);
  if(all.some(x=>x.name.toLocaleLowerCase()===diagnosisName.trim().toLocaleLowerCase())){toast.error("Diagnóstico já cadastrado.");return;}
  try{await mutate(()=>updatePatient(patientId,{confirmed_diagnoses:[...all,{name:diagnosisName.trim(),status:"confirmado",source:diagnosisSource.trim()||"Confirmado pelo profissional"}]}));setDiagnosisName("");setDiagnosisSource("");setConfirmed(false);toast.success("Diagnóstico confirmado registrado.");}
  catch(e){toast.error((e as Error).message)}
 };
 const link=async()=>{
  if(!assignId)return;
  try{await mutate(()=>assignDose(patientId,assignId));setAssignId("");toast.success("Exposição atribuída ao paciente.");}
  catch(e){toast.error((e as Error).message)}
 };
 if(appLoading||pq.isLoading)return <LoadingBlock/>;
 if(pq.error)return <p className="text-destructive">Erro ao carregar prontuários: {String(pq.error)}</p>;
 if(!patient)return <div><p>Paciente não encontrado ou sem permissão.</p><Button asChild><Link to="/pacientes">Voltar</Link></Button></div>;
 return <div className="space-y-5">
  <div className="flex flex-wrap items-center gap-2"><Button variant="outline" size="sm" asChild><Link to="/pacientes">← Pacientes</Link></Button><Badge variant="outline">{patient.code}</Badge></div>
  <PageHeader eyebrow="Prontuário individual" title={patient.display_label||patient.code} description="Todos os indicadores e análises desta tela incluem apenas registros explicitamente atribuídos ao paciente."/>
  <section className="flex flex-wrap gap-2">
    <DoseDialog ws={ws} presetPatientId={patientId} trigger={<Button>+ Registrar exposição</Button>}/>
    <MoodCheckinDialog patientId={patientId} trigger={<Button variant="secondary">+ Check-in</Button>}/>
    <Button variant="outline" onClick={()=>setActiveTab("tratamento")}>Tratamento e estoque</Button>
  </section>
  <Tabs value={activeTab} onValueChange={setActiveTab}>
   <div className="-mx-1 overflow-x-auto px-1 mb-4">
    <TabsList className="h-auto min-h-10 w-max flex-wrap">
     <TabsTrigger value="prontuario">Prontuário</TabsTrigger>
     <TabsTrigger value="curvas">Curvas e interações</TabsTrigger>
     <TabsTrigger value="tratamento">Tratamento e estoque</TabsTrigger>
     <TabsTrigger value="interpretacao">Interpretação clínica</TabsTrigger>
    </TabsList>
   </div>
   <TabsContent value="curvas" className="space-y-4">
  <Section title="Exposição longitudinal: PK e eventos" description="O marcador indica horário registrado. A curva, quando existe, representa somente PK plasmática relativa e não intensidade clínica ou ocupação de receptores.">
   {!doseRows.length?<p className="text-sm text-muted-foreground">Nenhuma exposição atribuída. Registre uma nova ou vincule um histórico após conferência.</p>:<>
    <div className="mb-3 flex flex-wrap gap-2">{[24,48,72,168].map(n=><Button key={n} size="sm" variant={windowHours===n?"default":"outline"} onClick={()=>setWindowHours(n)}>{n<=72?n+" h":"7 dias"}</Button>)}</div>
    <label className="mb-3 flex items-center gap-2 text-xs"><input type="checkbox" checked={showHistory} onChange={e=>setShowHistory(e.target.checked)}/>Exibir histórico no gráfico (fora da seleção atual)</label>
    <p className="mb-2 text-xs text-muted-foreground">{visible.length} administrações recentes/relevantes · {residual.length} exposições com resíduo PK separadas do gráfico</p>
    <div className="h-72 w-full">
     <ResponsiveContainer width="100%" height="100%"><ComposedChart data={graph} margin={{top:10,right:4,bottom:10,left:-16}}>
      <CartesianGrid stroke="var(--border)" strokeOpacity={0.35} vertical={false}/>
      <XAxis dataKey="t" type="number" domain={[start,end]} scale="time" tick={{fontSize:10}} tickFormatter={x=>new Date(Number(x)).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}/>
      <YAxis domain={[0,1.15]} tickFormatter={x=>String(Math.round(Number(x)*100))} tick={{fontSize:10}}/>
      <Tooltip labelFormatter={x=>fmtDateTime(new Date(Number(x)).toISOString())}/>
      {pk.series.map((s,i)=><Area key={s.key} type="monotone" dataKey={"s"+i} name={s.label} fill={colorForDose(visible.find(d=>s.doseIds.includes(d.id))||visible[0]!)} fillOpacity={0.1} stroke={colorForDose(visible.find(d=>s.doseIds.includes(d.id))||visible[0]!)} strokeWidth={2} dot={false} isAnimationActive={false}/>)}
      {visible.filter(d=>Date.parse(d.at)>=start&&Date.parse(d.at)<=end).map(d=><Scatter key={d.id} name={d.substance_name+" · "+d.route+" · administração"} dataKey="event" data={[{t:Date.parse(d.at),event:0.035}]} fill={colorForDose(d)} legendType="circle"/>)}
      <ReferenceLine x={cursor} stroke="#f8fafc" strokeWidth={2}/>
     </ComposedChart></ResponsiveContainer>
    </div>
    <input className="mt-1 w-full accent-primary" aria-label="Mover cursor temporal do paciente" type="range" min={start} max={end} step={60000} value={cursor} onChange={e=>setAt(Number(e.target.value))}/>
    <p className="text-xs text-muted-foreground">Cursor: {fmtDateTime(new Date(cursor).toISOString())} · {pk.series.length} curvas fundamentadas · {pk.unavailable.length} exposições sem curva válida</p>
    <div className="mt-3 space-y-2">{visible.filter(d=>Date.parse(d.at)<=cursor).slice(-40).map(d=>{
      const log=scopedData.logs.find(l=>l.id===d.id);const substance=scopedData.substances.find(s=>s.id===log?.substanceId);
      const model=log&&substance?estimateCurve(substance,log,cursor):null;
      const phase=model?phaseAt(model.profile,(cursor-Date.parse(d.at))/60000):"não estimável";
      const idx=model?relativeCurveAt(model.profile,(cursor-Date.parse(d.at))/60000):null;
      return <div key={d.id} className="rounded-lg border border-border bg-card p-3 text-sm">
        <p className="font-semibold">{d.substance_name} · {d.is_unknown_dose?"dose desconhecida":d.amount+" "+d.unit}</p>
        <p className="text-xs text-muted-foreground">{fmtDateTime(d.at)} · {d.route} · {phase} · {idx!=null?Math.round(idx*100)+"% da curva PK relativa":"sem percentual estimável"}</p>
      </div>;
    })}</div>
    {!!pk.unavailable.length&&<p className="mt-2 text-xs text-muted-foreground">{pk.unavailable.length} registro(s) sem perfil adequado. Permanecem na lista; nenhuma curva PK foi fabricada.</p>}
    <div className="mt-2 flex flex-wrap gap-2 text-xs">{visible.map(d=><span className="flex items-center gap-1" key={d.id}><i className="inline-block size-2 rounded-full" style={{backgroundColor:colorForDose(d)}}/>{d.substance_name} · {d.route}</span>)}</div>
    {visible.some(d=>/metilfenidato/i.test(d.substance_name)&&/intranasal/i.test(d.route)) &&
      visible.some(d=>/metilfenidato/i.test(d.substance_name)&&/oral/i.test(d.route)) &&
      <div className="mt-3"><MethylphenidateRouteSketch/></div>}
    {!showHistory&&residual.length>0&&<div className="mt-2 rounded-md border border-border p-3 text-xs">
      <strong>Resíduos PK a revisar — continuam incluídos nas interações:</strong>
      {residual.slice(-12).map(d=><p key={d.id}>{d.substance_name} · {fmtDateTime(d.at)}</p>)}
    </div>}
    {visible.some(d=>/metilfenidato/i.test(d.substance_name)&&/intranasal/i.test(d.route))&&<div className="mt-3 rounded-lg border border-border p-3">
      <h3 className="text-sm font-semibold">Via intranasal: evidência quantitativa insuficiente</h3>
      <p className="mt-1 text-xs text-muted-foreground">A administração intranasal foi registrada e diferenciada da oral. Há relatos de subida de efeitos mais rápida em uso não aprovado, mas não há base validada para indicar Tmax, concentração ou duração de comprimidos intranasais em escala cronológica. A linha oral não é reutilizada.</p>
      <a className="text-xs underline" href="https://www.ncbi.nlm.nih.gov/books/NBK576550/" target="_blank" rel="noreferrer">SAMHSA — limitações das vias não aprovadas</a>
    </div>}
   </>}
  </Section>
  <Section title="Interações no instante selecionado" description="A avaliação considera apenas exposições vinculadas a este paciente e não usa o perfil genérico da conta.">
   <AssessmentView res={assessment}/>
  </Section>
   </TabsContent>
   <TabsContent value="interpretacao" className="space-y-4">
  <Section title="Interpretação clínica contextualizada" description="Distingue eventos recentes, risco longitudinal, diagnósticos confirmados e ausência de evidência. Não faz diagnóstico causal nem recomenda desmame automático.">
   <div className="space-y-3">{narratives.map(n=><article key={n.id} className="rounded-xl border border-border bg-card p-4">
    <div className="flex flex-wrap gap-2"><Badge variant="outline">{n.area}</Badge>{n.severity==="crítico"&&<Badge variant="destructive">Avaliar segurança</Badge>}</div>
    <h3 className="mt-2 font-semibold">{n.heading}</h3>
    <p className="mt-2 text-sm"><strong>Base:</strong> {n.evidence}</p>
    <p className="mt-2 text-sm"><strong>Interpretação:</strong> {n.interpretation}</p>
    <p className="mt-2 text-sm"><strong>Avaliação sugerida:</strong> {n.nextSteps}</p>
    <p className="mt-2 text-xs text-muted-foreground">{n.caveat}</p>
    <a className="mt-2 inline-block text-xs underline" href={n.source} target="_blank" rel="noreferrer">Diretriz de referência</a>
   </article>)}</div>
  </Section>
   </TabsContent>
   <TabsContent value="tratamento" className="space-y-4">
   <div id="tratamento-estoque" className="scroll-mt-24"><TreatmentInventoryPanel patientId={patientId} ws={ws}/></div>
   </TabsContent>
   <TabsContent value="prontuario" className="space-y-4">
  <Section title="Anamnese e diagnósticos confirmados" description="Dados contextuais, com origem. A ausência de diagnóstico confirmado não equivale a ausência de doença.">
   <div className="grid gap-3 md:grid-cols-2">{([
    ["psychiatric","História psiquiátrica"],["neurodevelopmental","Neurodesenvolvimento e TDAH"],["cognitive_baseline","Linha de base neurocognitiva"],
    ["substance_use_history","Padrão de substâncias, abstinência e recaídas"],["current_treatment","Tratamentos e prescrições"],
    ["risk_history","Histórico de autoagressão e fatores de risco"],["safety_plan","Plano de segurança e acesso a medicamentos"],["care_notes","Notas clínicas"],
   ] as const).map(([key,label])=><label key={key} className="text-sm">{label}<Textarea className="mt-1" rows={3} value={form[key]??""} onChange={e=>patch(key,e.target.value)}/></label>)}</div>
   <Button className="mt-3" disabled={saving} onClick={()=>void save()}>Salvar contexto</Button>
   <div className="mt-4 space-y-2"><h3 className="font-semibold">Diagnósticos confirmados e origem</h3>
    {diagnoses(patient.confirmed_diagnoses).map((d,i)=><p key={i} className="text-sm">{d.name} · {d.status} · {d.source}</p>)}
    <Input placeholder="Diagnóstico, por exemplo TDAH (somente se confirmado)" value={diagnosisName} onChange={e=>setDiagnosisName(e.target.value)}/>
    <Input placeholder="Fonte: avaliação, documento, data" value={diagnosisSource} onChange={e=>setDiagnosisSource(e.target.value)}/>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Confirmo que o diagnóstico foi estabelecido clinicamente e que a fonte foi conferida.</label>
    <Button size="sm" disabled={!confirmed||!diagnosisName.trim()} onClick={()=>void appendDiagnosis()}>Adicionar diagnóstico confirmado</Button>
   </div>
  </Section>
  <Section title="Atribuição manual de registros históricos" description="Dados importados não são vinculados automaticamente. Atribua somente exposições identificadas com segurança.">
   {unassigned.length?<div className="flex flex-wrap gap-2">
    <select className="h-10 min-w-48 flex-1 rounded-lg border border-input bg-card px-2 text-sm" value={assignId} onChange={e=>setAssignId(e.target.value)}>
     <option value="">Escolher exposição sem paciente</option>
     {unassigned.map(d=><option key={d.id} value={d.id}>{fmtDateTime(d.at)} · {d.substance_name} · {d.amount} {d.unit}</option>)}
    </select>
    <Button disabled={!assignId} onClick={()=>void link()}>Atribuir a este paciente</Button>
   </div>:<p className="text-sm text-muted-foreground">Não há exposições não atribuídas.</p>}
   <p className="mt-2 text-xs text-muted-foreground">Vínculos podem ser retirados sem apagar a exposição histórica. Não atribua registros de terceiros por proximidade temporal.</p>
   <div className="mt-3 flex flex-wrap gap-2">{doseRows.slice(-8).map(d=><Button key={d.id} variant="outline" size="sm" onClick={async()=>{
    try{await mutate(()=>unassignDose(d.id));toast.success("Vínculo retirado, histórico preservado.");}catch(e){toast.error((e as Error).message)}
   }}>Desvincular {d.substance_name} · {new Date(d.at).toLocaleDateString("pt-BR")}</Button>)}</div>
  </Section>
   </TabsContent>
  </Tabs>
 </div>;
}
