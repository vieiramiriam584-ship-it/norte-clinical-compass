import {useQuery} from "@tanstack/react-query";
import {normalize} from "@/lib/domain";
import {canonicalExposureRoute} from "@/lib/pharma/dose-selection";

// Exact ingredient names in FDA labeling. Restrict requests to catalog terms.
const ingredients:Record<string,string>={
 metadona:"METHADONE HYDROCHLORIDE",metilfenidato:"METHYLPHENIDATE HYDROCHLORIDE",
 clonazepam:"CLONAZEPAM",clonidina:"CLONIDINE HYDROCHLORIDE",venlafaxina:"VENLAFAXINE HYDROCHLORIDE",
 sertralina:"SERTRALINE HYDROCHLORIDE",fluoxetina:"FLUOXETINE HYDROCHLORIDE",escitalopram:"ESCITALOPRAM OXALATE",
 mirtazapina:"MIRTAZAPINE",bupropiona:"BUPROPION HYDROCHLORIDE",quetiapina:"QUETIAPINE FUMARATE",olanzapina:"OLANZAPINE",
 clozapina:"CLOZAPINE",aripiprazol:"ARIPIPRAZOLE",lamotrigina:"LAMOTRIGINE",topiramato:"TOPIRAMATE",atomoxetina:"ATOMOXETINE HYDROCHLORIDE",
 lisdexanfetamina:"LISDEXAMFETAMINE DIMESYLATE",risperidona:"RISPERIDONE",gabapentina:"GABAPENTIN",pregabalina:"PREGABALIN"
};
const sections=[["indications_and_usage","Indicações"],["mechanism_of_action","Mecanismo"],["pharmacodynamics","Farmacodinâmica"],["adverse_reactions","Reações adversas"],["drug_interactions","Interações documentadas"]] as const;
type Label={set_id:string;effective_time:string;openfda?:{generic_name?:string[];brand_name?:string[];route?:string[];product_type?:string[]};description?:string[]}&Partial<Record<typeof sections[number][0],string[]>>;
export function RegulatoryLabel({name,route}:{name:string;route?:string}){
 const ingredient=ingredients[normalize(name)];
 const oral=!route||canonicalExposureRoute(route)==="oral";
 if(!ingredient||!oral)return null;
 return <MatchedLabel ingredient={ingredient} name={name}/>;
}
function MatchedLabel({ingredient,name}:{ingredient:string;name:string}){
 const query=useQuery({queryKey:["oral-reference-label",ingredient],staleTime:86400000,retry:1,
   queryFn:async({signal})=>{
     const params=new URLSearchParams({search:'openfda.generic_name.exact:"'+ingredient+'" AND openfda.route.exact:"ORAL"',limit:"1",sort:"effective_time:desc"});
     const response=await fetch("https://api.fda.gov/drug/label.json?"+params,{signal,credentials:"omit",referrerPolicy:"no-referrer"});
     if(response.status===404)return null;
     if(!response.ok)throw Error("Consulta indisponível");
     const label:Label|undefined=(await response.json()).results?.[0];
     return label?.openfda?.generic_name?.length===1&&label.openfda.generic_name[0].toUpperCase()===ingredient&&label.openfda.route?.includes("ORAL")?label:null;
   }});
 const label=query.data;
 return <details className="my-2 rounded border p-2 text-sm"><summary>Bula oral de referência · {name}</summary>
 {label?<><p className="my-2 text-xs">{label.openfda?.brand_name?.join(", ")} · versão {label.effective_time} · texto original em inglês. Confira a apresentação no documento.</p>
 {sections.map(([key,title])=>label[key]?.length?<details key={key} className="my-1"><summary>{title}</summary><div className="max-h-64 overflow-auto whitespace-pre-line p-2 text-xs">{label[key]!.join("\n\n")}</div></details>:null)}
 <a className="underline" href={"https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid="+encodeURIComponent(label.set_id)}>Documento no DailyMed</a></>:<p>{query.isError?"Fonte temporariamente indisponível.":query.isLoading?"Consultando a bula…":"Sem bula oral correspondente."}</p>}
 </details>;
}
