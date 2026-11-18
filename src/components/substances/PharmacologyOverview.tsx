import {Badge} from "@/components/ui/badge";
import {Section} from "@/components/kit";
import type {Workspace,SubstanceRow} from "@/lib/db/workspace";
import {canonicalExposureRoute,isMethylphenidate} from "@/lib/pharma/dose-selection";

type RecordLike=Record<string,unknown>;
const objects=(value:unknown):RecordLike[]=>Array.isArray(value)?value.filter((x):x is RecordLike=>Boolean(x)&&typeof x==="object"&&!Array.isArray(x)):[];
const txt=(x:unknown)=>typeof x==="string"?x:"";
const safeUrl=(x:string)=>/^https:\/\//i.test(x);
const pkValue=(p:{value_numeric:number|null;value_text:string;range_min:number|null;range_max:number|null;unit:string})=>
 p.value_text.trim()|| (p.range_min!=null&&p.range_max!=null?p.range_min+"–"+p.range_max+" "+p.unit:
 p.value_numeric!=null?String(p.value_numeric)+" "+p.unit:"Não quantificado");
export function PharmacologyOverview({s,ws}:{s:SubstanceRow;ws:Workspace}){
 const forms=ws.formulations.filter(x=>x.substance_id===s.id);
 const pk=ws.pkParams.filter(x=>x.substance_id===s.id);
 const pd=ws.pdTargets.filter(x=>x.substance_id===s.id);
 const curves=ws.curves.filter(x=>x.substance_id===s.id);
 const sources=ws.sources.filter(x=>x.substance_id===s.id);
 const rules=ws.rules.filter(x=>!x.archived&&
  (x.owner_substance_id===s.id||ws.participants.some(p=>p.rule_id===x.id&&p.substance_id===s.id)));
 const advanced=s.advanced&&typeof s.advanced==="object"&&!Array.isArray(s.advanced)?s.advanced as RecordLike:{};
 const metabolic=objects(advanced.metabolicFactors),metabolites=objects(advanced.metabolites),monitor=objects(advanced.monitoring);
 const interactions=Array.isArray(advanced.interactions)?advanced.interactions.map(txt).filter(Boolean):[];
 return <div className="space-y-4">
  <Section title="PharmaCore · monografia integrada" description="Mecanismos, PK/PD, vias, fontes e limitações, sem inventar concentração ou ocupação de receptores.">
   <div className="flex flex-wrap gap-2 text-xs"><Badge variant="outline">{s.drug_class||"Classe ausente"}</Badge>
    <Badge variant="outline">Ficha: {s.review_status.replaceAll("_"," ")}</Badge><Badge variant="outline">Fonte: {s.source_status.replaceAll("_"," ")}</Badge></div>
   <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
    {[[forms.length,"Formulações"],[pk.length,"Parâmetros PK"],[pd.length,"Alvos PD"],[sources.length,"Fontes documentadas"]].map(([n,l])=>
     <div key={l} className="rounded-lg border border-border p-3"><p className="text-xl font-semibold">{n}</p><p className="text-xs text-muted-foreground">{l}</p></div>)}
   </div>
   <h3 className="mt-4 font-semibold">Mecanismos e redes farmacológicas</h3>
   <p className="mt-1 whitespace-pre-wrap text-sm">{s.mechanism||"Mecanismo não documentado."}</p>
   {!!s.targets.length&&<p className="mt-2 text-sm"><strong>Alvos:</strong> {s.targets.join(" · ")}</p>}
   {!!s.indications&&<p className="mt-2 text-sm"><strong>Indicações documentadas:</strong> {s.indications}</p>}
   {!!s.profile_notes&&<p className="mt-2 text-xs text-muted-foreground">{s.profile_notes}</p>}
  </Section>
  <Section title="Matriz de formulações e vias" description="IR/XR é liberação, enquanto oral/intranasal é via. Cada combinação precisa de fontes e modelo próprios.">
   {!forms.length&&<p className="text-sm text-muted-foreground">Sem formulações cadastradas.</p>}
   <div className="grid gap-2 sm:grid-cols-2">{forms.map(f=>{
     const nasal=isMethylphenidate(s)&&canonicalExposureRoute(f.route)==="intranasal";
     const linked=curves.filter(c=>canonicalExposureRoute(c.route)===canonicalExposureRoute(f.route)&&
       (c.formulation_id===f.id||c.formulation===f.label&&c.release===f.release_type));
     return <article key={f.id} className="rounded-lg border border-border p-3">
       <div className="flex flex-wrap gap-2"><Badge variant="outline">{f.route}</Badge><Badge variant="outline">{f.release_type||"Liberação incerta"}</Badge>
        {nasal&&<Badge variant="destructive">Via não aprovada</Badge>}</div>
       <h4 className="mt-2 font-semibold text-sm">{nasal?"Comprimido IR administrado por via intranasal":f.label}</h4>
       <p className="mt-1 text-xs text-muted-foreground">{f.presentation}</p>
       <p className="mt-2 text-xs">{linked.length?linked.length+" perfil(is) específicos para esta via.":"Sem PK quantitativa específica validada para esta combinação."}</p>
       {nasal&&<p className="mt-1 text-xs text-amber-500">A apresentação de origem é oral. Não transferir Tmax, absorção ou curva da via oral para intranasal.</p>}
     </article>;
   })}</div>
  </Section>
  <div className="grid gap-4 lg:grid-cols-2">
   <Section title="Farmacocinética ADME" description="Valores documentados por via/população; não são estimativas individuais.">
    {pk.length?pk.map(p=><article key={p.id} className="border-b border-border/70 py-2 last:border-b-0">
     <p className="text-sm font-semibold">{p.parameter} · {pkValue(p)}</p>
     <p className="text-xs text-muted-foreground">{[p.category,p.route,p.formulation_label,p.population].filter(Boolean).join(" · ")||"Condições não especificadas"}</p>
     {p.limitations&&<p className="mt-1 text-xs text-amber-500">{p.limitations}</p>}
     {p.source_text&&<p className="mt-1 text-xs break-words">{safeUrl(p.source_text)?<a href={p.source_text} target="_blank" rel="noreferrer" className="underline">Consultar fonte PK</a>:p.source_text}</p>}
    </article>):<p className="text-sm text-muted-foreground">Nenhum parâmetro estruturado na ficha.</p>}
   </Section>
   <Section title="Farmacodinâmica e alvos" description="Atividade de alvo não traduz automaticamente efeito clínico ou sedação.">
    {pd.length?pd.map(t=><article key={t.id} className="border-b border-border/70 py-2 last:border-b-0">
     <p className="text-sm font-semibold">{t.target} · {t.action}</p>
     <p className="text-xs text-muted-foreground">{[t.target_type,t.system,t.role,t.experimental_context].filter(Boolean).join(" · ")}</p>
     {t.affinity_value!=null&&<p className="text-xs">Afinidade: {t.affinity_value} {t.affinity_unit||t.affinity_metric}</p>}
     {t.functional_notes&&<p className="mt-1 text-xs">{t.functional_notes}</p>}
     {t.source_text&&<p className="mt-1 text-xs">{safeUrl(t.source_text)?<a href={t.source_text} target="_blank" rel="noreferrer" className="underline">Consultar fonte PD</a>:t.source_text}</p>}
    </article>):<p className="text-sm text-muted-foreground">Nenhum alvo PD estruturado na ficha.</p>}
   </Section>
  </div>
  <Section title="Metabolismo, interações e acompanhamento" description="Metabólitos, fatores clínicos e regras estruturadas devem ser interpretados junto às exposições e condições do paciente.">
   <div className="grid gap-4 sm:grid-cols-2">
    {!!metabolic.length&&<div><h3 className="font-semibold text-sm">Enzimas e transportadores</h3>{metabolic.map((e,i)=><p className="mt-1 text-xs" key={i}>{txt(e.name)} — {txt(e.role)} {txt(e.effect)}</p>)}</div>}
    {!!metabolites.length&&<div><h3 className="font-semibold text-sm">Metabólitos</h3>{metabolites.map((e,i)=><p className="mt-1 text-xs" key={i}>{txt(e.name)} · {e.active===true?"ativo":"atividade não informada"} · {txt(e.relevance)}</p>)}</div>}
    {!!monitor.length&&<div><h3 className="font-semibold text-sm">Monitorização descrita</h3>{monitor.map((e,i)=><p className="mt-1 text-xs" key={i}>{txt(e.parameter)} — {txt(e.rationale)}</p>)}</div>}
    {!!interactions.length&&<div><h3 className="font-semibold text-sm">Interações de referência</h3>{interactions.map((e,i)=><p className="mt-1 text-xs" key={i}>{e}</p>)}</div>}
   </div>
   <p className="mt-2 text-xs text-muted-foreground">{rules.length} regra(s) adicionais vinculadas. A avaliação temporal não substitui revisão de dose, via, comorbidades e incerteza.</p>
  </Section>
  <Section title="Segurança e rastreabilidade" description="Informação não verificada continua marcada como tal; ausência de registro não significa ausência de risco.">
   {!!s.warnings&&<p className="text-sm"><strong>Advertências:</strong> {s.warnings}</p>}
   {!!s.contraindications&&<p className="mt-2 text-sm"><strong>Contraindicações:</strong> {s.contraindications}</p>}
   {!!s.emergency_signs&&<p className="mt-2 text-sm"><strong>Sinais de emergência:</strong> {s.emergency_signs}</p>}
   <div className="mt-3 space-y-2">
    {sources.map(e=><p key={e.id} className="text-xs">
     <Badge variant="outline" className="mr-1">{e.status.replaceAll("_"," ")}</Badge>
     {safeUrl(e.url)?<a href={e.url} className="underline" target="_blank" rel="noreferrer">{e.title||e.organization||e.url}</a>:e.title}
     {e.limitations&&<span className="ml-1 text-muted-foreground">{e.limitations}</span>}
    </p>)}
    {!sources.length&&!s.source_links.length&&<p className="text-sm text-muted-foreground">Sem fontes. Não considerar monografia verificada.</p>}
   </div>
  </Section>
 </div>;
}
