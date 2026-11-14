/**
 * Deterministic bootstrap of the global PharmaCore catalog.
 * This script outputs SQL and does NOT access database credentials.
 */
import { CURATED_INDEX } from "../src/lib/library/curated-index";
import { mkdirSync } from "node:fs";
type SeedEntry = (typeof CURATED_INDEX)[number];
const q=(s:string)=>"'"+s.replace(/'/g,"''")+"'";
const j=(v:unknown)=>q(JSON.stringify(v))+"::jsonb";
const a=(v:string[])=>"ARRAY["+v.map(q).join(",")+"]::text[]";
function rowSql(e:SeedEntry){
  const seed=e.seed?{...e.seed,sourceStatus:"nao_verificado"}:null;
  const detailed=Boolean(seed);
  const urls=[...new Set([...(e.sourceUrls??[]),...(seed?.evidence??[]).map(x=>x.url)].filter(x=>/^https:\/\//.test(x)))];
  const sources=urls.map(url=>({url,status:"nao_verificado"}));
  const payload=seed??{
    name:e.name,generic:e.generic,drugClass:e.drugClass,categories:e.categories,
    sourceStatus:"nao_verificado",profileNotes:"ÍNDICE NOMINAL. Sem PK/PD, formulações ou mecanismos cientificamente auditados.",
    sourceLinks:[],pk:[],curveProfiles:[],interactions:[],targetActions:[],metabolites:[],evidence:[],
  };
  const missing=detailed?[
    ...(!seed?.curveProfiles?.some(p=>p.tmaxMin!=null&&p.halfLifeMin!=null)?["Curva PK quantitativa indisponível"]:[]),
    ...(!seed?.evidence?.length?["Fontes científicas indisponíveis"]:[])
  ]:["Mecanismos validados","Alvos","Farmacocinética","Farmacodinâmica","Formulações","Interações específicas"];
  const values=[
    q(e.slug),q(e.name),q(e.generic),q(e.drugClass),
    a(e.categories),a(e.synonyms),a(seed?.brands??[]),
    q(e.summary),q(detailed?"perfil_referencia":"indice_nominal"),a(missing),
    j(payload),j(sources),"2"
  ];
  const assignments=detailed?
    "name=EXCLUDED.name,generic=EXCLUDED.generic,drug_class=EXCLUDED.drug_class,"+
    "categories=EXCLUDED.categories,synonyms=EXCLUDED.synonyms,brands=EXCLUDED.brands,"+
    "summary=EXCLUDED.summary,completeness=EXCLUDED.completeness,missing=EXCLUDED.missing,"+
    "payload=EXCLUDED.payload,sources=EXCLUDED.sources,version=EXCLUDED.version,content_updated_at=now()"+
    " WHERE public.library_substances.completeness='indice_nominal' AND public.library_substances.version<=EXCLUDED.version"
    :"slug=public.library_substances.slug WHERE FALSE";
  return "INSERT INTO public.library_substances "+
    "(slug,name,generic,drug_class,categories,synonyms,brands,summary,completeness,missing,payload,sources,version) "+
    "VALUES ("+values.join(",")+") ON CONFLICT (slug) DO UPDATE SET "+assignments+";";
}
const sorted=[...CURATED_INDEX].sort((a,b)=>Number(Boolean(b.seed))-Number(Boolean(a.seed))||a.slug.localeCompare(b.slug));
const detailed=sorted.filter(e=>e.seed).length;
if(sorted.length<175||detailed<10)throw new Error("Catálogo incompleto: "+sorted.length+" entradas, "+detailed+" perfis.");
console.log("LIBRARY_COUNTS|"+JSON.stringify({total:sorted.length,detailed,nominal:sorted.length-detailed}));
const sqlAll:string[]=[];
for(let i=0;i<sorted.length;i+=8){
 const sql=sorted.slice(i,i+8).map(rowSql).join("\n");
 sqlAll.push(sql);
 console.log("LIBSQL|"+JSON.stringify({part:i/8+1,total:Math.ceil(sorted.length/8),sql}));
}
mkdirSync("artifacts",{recursive:true});
await Bun.write("artifacts/pharmacore-library-bootstrap.sql","-- Generated from pinned code, idempotent source reference bootstrap.\nBEGIN;\n"+sqlAll.join("\n")+"\nCOMMIT;\n");
