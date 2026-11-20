import type { DoseRow } from "@/lib/db/workspace";
import { modelOf, simulatePk } from "@/lib/pharma/mechanistic-pk";
import { convertProductDose,productSpecOf } from "@/lib/pharma/product-spec";
const H=3600000;
export function calculateProductExposure(d:DoseRow,end:number){
 if(d.demo)return {reason:"Registro de demonstração."};
 const snap=d.product_snapshot as {product_spec?:unknown;id?:string;label?:string;route?:string;version_at?:string}|null;
 const product=productSpecOf(snap?.product_spec),m=modelOf(product.pkModel);
 if(!snap||!m)return {reason:snap?"Modelo quantitativo e parâmetros documentados ausentes na versão administrada.":"Registro histórico sem versão da apresentação."};
 if(["OROS","XR","ER","XL","Bifásica","Pulsátil"].includes(product.technology)&&m.input.kind==="first_order"&&!m.input.transit)return {reason:"Entrada incompatível com a liberação modificada."};
 if(product.technology==="DR"&&!(Number(m.input.lag.value)>0))return {reason:"Atraso de liberação não parametrizado."};
 if(m.product!==snap.label||m.route!==d.route||m.route!==snap.route||product.actives.length!==1||product.actives[0].basis!==m.species)return {reason:"Via, produto ou espécie química incompatíveis com o modelo."};
 if(d.is_unknown_dose||d.is_dose_estimate)return {reason:"Dose exata indisponível."};
 const mass=convertProductDose(product,Number(String(d.amount).replace(",",".")),d.unit,"mg");
 if(mass.value===null||mass.value<=0)return {reason:mass.reason};
 const range=m.doseDomain;
 if(!range||!range.source?.trim()||!Number.isFinite(range.minMg)||!Number.isFinite(range.maxMg)||range.minMg<=0||range.maxMg<range.minMg)return {reason:"Domínio de doses do estudo farmacocinético não documentado."};
 if(mass.value<range.minMg||mass.value>range.maxMg)return {reason:"Administração fora do domínio de doses do modelo farmacocinético."};
 const at=Date.parse(d.at),hours=(end-at)/H;
 if(hours<=0||!Number.isFinite(hours))return {reason:"Dose fora do intervalo até o fim da janela."};
 const step=Math.max(1/120,hours/12000);
 const result=simulatePk(m,mass.value,hours,step);
 if(result.reasons.length)return {reason:result.reasons.join(" ")};
 return {reason:"",result,at,m,step,mass,group:JSON.stringify([snap.id,snap.version_at,m]),summable:m.linearSuperposition&&Boolean(m.superpositionSource?.trim())&&!m.nonlinear};
}
