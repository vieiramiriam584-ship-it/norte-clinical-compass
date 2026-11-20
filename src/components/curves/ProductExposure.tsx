import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DoseRow } from "@/lib/db/workspace";
import { modelOf,simulatePk,type PkPoint } from "@/lib/pharma/mechanistic-pk";
import { convertProductDose,productSpecOf } from "@/lib/pharma/product-spec";

const H=3600000;
const format=(t:number)=>new Date(t).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
function calculate(d:DoseRow,end:number){
 const snap=d.product_snapshot as {product_spec?:unknown;id?:string;label?:string;route?:string;version_at?:string}|null;
 const product=productSpecOf(snap?.product_spec),m=modelOf(product.pkModel);
 if(!snap||!m)return {reason:snap?"Modelo quantitativo e parâmetros documentados ausentes na versão administrada.":"Registro histórico sem versão da apresentação."};
 if(m.product!==snap.label||m.route!==d.route||m.route!==snap.route||product.actives.length!==1||product.actives[0].basis!==m.species)return {reason:"Via, produto ou espécie química incompatíveis com o modelo."};
 if(d.is_unknown_dose||d.is_dose_estimate)return {reason:"Dose exata indisponível."};
 const mass=convertProductDose(product,Number(String(d.amount).replace(",",".")),d.unit,"mg");
 if(mass.value===null||mass.value<=0)return {reason:mass.reason};
 const at=Date.parse(d.at),hours=(end-at)/H;
 if(hours<=0||!Number.isFinite(hours))return {reason:"Dose fora do intervalo até o fim da janela."};
 const step=Math.max(1/120,hours/12000);
 const result=simulatePk(m,mass.value,hours,step);
 if(result.reasons.length)return {reason:result.reasons.join(" ")};
 return {reason:"",result,at,m,step,mass,group:JSON.stringify([snap.id,snap.version_at,m]),summable:m.linearSuperposition&&Boolean(m.superpositionSource?.trim())&&!m.nonlinear};
}
function interpolate(points:PkPoint[],h:number,key:"concentration"|"metabolite"|"effect"){
 if(h<0)return 0;
 let l=0,r=points.length-1;
 while(l<r){const mid=(l+r)>>1;if(points[mid].t<h)l=mid+1;else r=mid;}
 const b=points[l],a=points[Math.max(l-1,0)],v=a[key],w=b[key];
 if(v==null||w==null)return null;
 return b.t===a.t?w:v+(w-v)*(h-a.t)/(b.t-a.t);
}
export function ProductExposure({doses,start,end,now}:{doses:DoseRow[];start:number;end:number;now:number}){
 const calcs=useMemo(()=>doses.map(d=>({d,...calculate(d,end)})),[doses,end]);
 const groups=new Map<string,typeof calcs>();
 for(const c of calcs)if(c.group&&c.summable)groups.set(c.group,[...(groups.get(c.group)??[]),c]);
 const cols=calcs.filter(c=>c.result).flatMap(c=>[{key:c.d.id,label:c.d.substance_name+" "+format(c.at!),unit:"mg/L"},...(c.m?.metabolite?[{key:c.d.id+"met",label:c.m.metabolite.name+" "+format(c.at!),unit:"mg/L"}]:[]),...(c.m?.effect?[{key:c.d.id+"pd",label:c.m.effect.endpoint,unit:"efeito"}]:[])]);
 for(const list of groups.values())if(list.length>1)cols.push({key:"sum"+list[0].d.id,label:"Total · "+list[0].d.substance_name,unit:"mg/L"});
 const times=[...new Set([...Array.from({length:241},(_,i)=>start+(end-start)*i/240),...calcs.flatMap(c=>c.result?[c.at!,c.at!+(c.result.tmax??0)*H]:[]).filter(t=>t>=start&&t<=end)])].sort((a,b)=>a-b);
 const rows=cols.length?times.map(t=>{
  const row:Record<string,number|null>={t};
  for(const c of calcs)if(c.result&&c.at!==undefined){const h=(t-c.at)/H;row[c.d.id]=interpolate(c.result.points,h,"concentration");row[c.d.id+"met"]=interpolate(c.result.points,h,"metabolite");row[c.d.id+"pd"]=interpolate(c.result.points,h,"effect");}
  for(const list of groups.values())if(list.length>1)row["sum"+list[0].d.id]=list.reduce((n,c)=>n+(row[c.d.id]??0),0);
  return row;
 }):[];
 return <section className="my-4 space-y-2 rounded border bg-card p-4"><h2 className="font-semibold">Concentração estimada por apresentação</h2>
 {cols.length===0?<p className="text-sm">Estimativa farmacocinética indisponível. Consulte o motivo por tomada abaixo.</p>:
 <ResponsiveContainer width="100%" height={260}><LineChart data={rows}><CartesianGrid strokeDasharray="3 5"/><XAxis type="number" dataKey="t" domain={[start,end]} tickFormatter={format}/><YAxis yAxisId="mass" unit=" mg/L"/>{cols.some(c=>c.unit==="efeito")&&<YAxis orientation="right" yAxisId="effect"/>}<Tooltip labelFormatter={t=>format(Number(t))}/>{now>=start&&now<=end&&<ReferenceLine yAxisId="mass" x={now} label="Agora"/>}
 {cols.map((c,i)=><Line yAxisId={c.unit==="efeito"?"effect":"mass"} key={c.key} name={c.label} dataKey={c.key} dot={false} isAnimationActive={false} stroke={"var(--chart-"+(i%5+1)+")"}/>)}</LineChart></ResponsiveContainer>}
 <details><summary>Inspecionar cálculo</summary>{calcs.map(c=><div key={c.d.id} className="my-2 rounded border p-2 text-xs"><strong>{c.d.substance_name} · {format(Date.parse(c.d.at))}</strong><p>{c.d.amount} {c.d.unit} · {c.d.route} · {c.d.formulation}</p>{c.reason?<p>{c.reason}</p>:<><p>Integração RK4 · passo máximo {c.step?.toPrecision(3)} h · dose usada {c.mass?.value} mg. {c.mass?.reason}</p><p>Máximo estimado na janela {c.result?.cmax?.toPrecision(3)} mg/L em {format(c.at!+(c.result?.tmax??0)*H)}. {c.summable?"Superposição linear autorizada pelo modelo.":"Somente contribuição individual."}</p><p>Parâmetros populacionais herdados da versão registrada da apresentação. Sem substituição de constantes ausentes. Variabilidade individual não estimada.</p><pre className="overflow-auto whitespace-pre-wrap">{JSON.stringify(c.m,null,2)}</pre></>}</div>)}</details></section>;
}