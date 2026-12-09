import {useMemo,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {Link} from "@tanstack/react-router";
import {Brain,RefreshCw} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Section} from "@/components/kit";
import {buildClinicalDigest,copilotFacts,DIGEST_SECTIONS,type DigestFact} from "@/lib/engine/clinical-digest";
import {synthesizeClinicalDigest} from "@/lib/ai/clinical-digest.functions";
import {clinicalDateTime} from "@/lib/engine/clinical-workbench";

type Props=Parameters<typeof buildClinicalDigest>[0]&{onNavigate:(tab:string)=>void;onRefresh:()=>void};
const labels={registro:"Registrado",modelo:"Modelo / comparação",hipótese:"Hipótese clínica",limitação:"Limitação"};
const destination:Record<string,string>={"Momento e exposições":"moment","Interações":"moment","Evolução":"longitudinal","Associações clínicas":"longitudinal","Contexto do tratamento":"treatment","Lacunas":"knowledge"};
function Fact({fact}:{fact:DigestFact}){
 return <article className="rounded-lg border bg-card p-3 text-sm"><div className="flex flex-wrap items-baseline gap-2"><strong>{fact.title}</strong><span className="text-xs text-muted-foreground">{labels[fact.kind]}</span></div><p className="mt-1 whitespace-pre-wrap break-words">{fact.text}</p><span className="mt-1 block text-xs text-muted-foreground">{fact.id} · {fact.sourceKeys.length} referência(s) local(is)</span></article>;
}
export function ClinicalCopilot(props:Props){
 const {ws,data,patient,medications,referenceTime,lookbackHours,preferences,onNavigate,onRefresh}=props;
 const digest=useMemo(()=>buildClinicalDigest({ws,data,patient,medications,referenceTime,lookbackHours,preferences}),[ws,data,patient,medications,referenceTime,lookbackHours,preferences]);
 const facts=useMemo(()=>copilotFacts(digest),[digest]);
 const [enabled,setEnabled]=useState(false);
 const synthesize=useServerFn(synthesizeClinicalDigest);
 const query=useQuery({queryKey:["clinical-copilot-v1",patient.id,facts],queryFn:()=>synthesize({data:{facts}}),enabled:enabled&&facts.length>0,staleTime:Infinity,gcTime:0,retry:false,refetchOnWindowFocus:false,refetchOnReconnect:false,refetchOnMount:false});
 const byId=new Map(digest.facts.map(f=>[f.id,f]));
 return <div className="space-y-4">
  <section className="rounded-xl border bg-card p-4 sm:p-5">
   <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-medium text-primary">PharmCore · análise automática</p><h2 className="mt-1 text-xl font-semibold">O que o prontuário indica agora?</h2><p className="mt-1 text-sm text-muted-foreground">{clinicalDateTime(referenceTime)} · janela de {lookbackHours} h, comparação longitudinal de 7 + 7 dias. Nenhum formulário obrigatório.</p></div><Button size="sm" variant="outline" onClick={onRefresh}><RefreshCw className="mr-1 size-4"/>Atualizar agora</Button></div>
   <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Administrações",digest.coverage.doses],["Check-ins",digest.coverage.checkins],["Sinais vitais",digest.coverage.vitals],["Sintomas",digest.coverage.symptoms]].map(([label,value])=><div key={label} className="rounded-lg bg-muted/40 p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="text-2xl font-semibold tabular-nums">{value}</p></div>)}</div>
   <p className="mt-2 text-xs text-muted-foreground">{digest.coverage.retained} exposição(ões) anterior(es) preservada(s) pelo contexto temporal. A atualização não modifica registros.</p>
   <div className="mt-3 flex flex-wrap gap-3 text-xs"><Link to="/curvas" className="underline">Explorar curvas</Link><Link to="/diario" className="underline">Diário</Link><Link to="/interacoes" className="underline">Regras de interação</Link><Link to="/pacientes" className="underline">Prontuário</Link></div>
  </section>
  <Section title="Síntese com IA" description="A síntese local abaixo é automática. A IA generativa cruza as referências estruturadas, encontra relações relevantes e organiza hipóteses concorrentes.">
   <div className="rounded-lg border p-3">
    <p className="text-sm">Para usar a IA, autorize o envio dos fatos clínicos selecionados ao gateway configurado do aplicativo nesta sessão. Nomes e identificadores técnicos do paciente não são incluídos diretamente; relatos podem conter informações identificáveis. A consulta pode consumir créditos de IA. Não há gravação automática no prontuário.</p>
    <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" onClick={()=>setEnabled(v=>!v)} aria-pressed={enabled}><Brain className="mr-1 size-4"/>{enabled?"Desativar IA automática":"Ativar IA automática nesta sessão"}</Button>{enabled&&<Button size="sm" variant="outline" disabled={query.isFetching||!facts.length} onClick={()=>void query.refetch()}>Reanalisar dados atuais</Button>}</div>
    {enabled&&query.isFetching&&<p role="status" className="mt-2 text-sm">Gerando síntese dos registros selecionados…</p>}
    {enabled&&(query.isError||query.data?.ok===false)&&<p role="status" className="mt-2 text-sm text-muted-foreground">{query.data?.error??"Falha no gateway."} A análise local permanece disponível.</p>}
    {enabled&&query.data?.ok&&<div className="mt-3 space-y-2">{query.data.items.map((item,i)=><article key={i} className="rounded-lg border p-3 text-sm"><p className="text-xs text-muted-foreground">{item.section} · {labels[item.kind]} · síntese IA</p><h3 className="mt-1 font-semibold">{item.title}</h3><p className="mt-1 whitespace-pre-wrap">{item.text}</p><details className="mt-2 text-xs"><summary className="cursor-pointer">Conferir dados utilizados ({item.ids.length})</summary><div className="mt-2 space-y-2">{item.ids.map(id=>{const f=byId.get(id);return f?<Fact key={id} fact={f}/>:null;})}</div></details></article>)}</div>}
   </div>
  </Section>
  <div className="grid gap-3 lg:grid-cols-2">{DIGEST_SECTIONS.map(section=>{
   const items=digest.facts.filter(f=>f.section===section);
   return <Section key={section} title={section} actions={<Button size="sm" variant="ghost" onClick={()=>onNavigate(destination[section])}>Inspecionar</Button>}>
    <div className="space-y-2">{items.slice(0,3).map(f=><Fact key={f.id} fact={f}/>)}{!items.length&&<p className="text-sm text-muted-foreground">Sem achados documentados nesta seção para os dados selecionados.</p>}
    {items.length>3&&<details><summary className="cursor-pointer text-sm text-primary">Ver mais {items.length-3} achado(s)</summary><div className="mt-2 space-y-2">{items.slice(3).map(f=><Fact key={f.id} fact={f}/>)}</div></details>}</div>
   </Section>;
  })}</div>
  <p className="text-xs text-muted-foreground">Análise de suporte, não diagnóstico nem prescrição. Os cartões são limitados por seção; consulte os módulos de origem para a análise completa.{digest.omitted>0?" "+digest.omitted+" achado(s) adicionais não incluídos na síntese.":""} A IA não altera regras de gravidade, parâmetros PK/PD ou registros.</p>
 </div>;
}
