import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { BookMarked, LibraryBig, Search, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, LoadingBlock, ErrorBlock, Section } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { useLibrary, statusFor } from "@/lib/library/service";
import { CURATED_INDEX, curatedSearch } from "@/lib/library/curated-index";
import { normalize } from "@/lib/domain";
import { CreateFromLibrary } from "@/components/substances/CreateFromLibrary";

export const Route = createFileRoute("/_authenticated/biblioteca")({
  head: () => ({ meta: [{title:"Biblioteca farmacológica — Norte Clinical Compass"}]}),
  component: BibliotecaPage,
});
interface Item { id:string;name:string;className:string;categories:string[];summary:string;sources:string[];kind:"referencia"|"nominal"|"global";status:string;personalId:string|null; }
function BibliotecaPage() {
  const app = useApp();
  const library = useLibrary();
  const [query,setQuery] = useState("");
  const [category,setCategory] = useState("");
  const [onlyDetailed,setOnlyDetailed] = useState(false);
  const [page,setPage] = useState(0);
  const [createOpen,setCreateOpen] = useState(false);
  const items = useMemo<Item[]>(() => {
    const global = library.data?.substances ?? [];
    const seen = new Set(global.map(s=>normalize(s.name)));
    const local:Item[] = CURATED_INDEX.filter(x=>!seen.has(normalize(x.name))).map(x=>({
      id:x.slug,name:x.name,className:x.drugClass,categories:x.categories,summary:x.summary,
      sources:x.sourceUrls,kind:x.kind==="perfil_referencia"?"referencia":"nominal",
      status:"Não verificado",personalId:app.ws.substances.find(s=>s.library_slug===x.slug||normalize(s.name)===normalize(x.name))?.id ?? null,
    }));
    const curated=new Map(CURATED_INDEX.map(e=>[e.slug,e]));
    const g:Item[] = global.map(x=>{
      // Until the source database bootstrap has finished, expose the source-linked
      // detailed reference bundled with the application instead of the nominal shell.
      // Nothing is promoted to "verificado" automatically.
      const fallback=curated.get(x.slug);
      const localDetailed=x.completeness==="indice_nominal" && fallback?.seed;
      return {
        id:x.slug,name:x.name,className:localDetailed?(fallback!.drugClass):(x.drug_class||"Não classificada"),
        categories:localDetailed?fallback!.categories:(x.categories??[]),
        summary:localDetailed?fallback!.summary:(x.summary||"Sem descrição validada"),
        sources:localDetailed?fallback!.sourceUrls:
          (Array.isArray(x.sources)?x.sources:[]).map((r:unknown)=>typeof r==="string"?r:typeof r==="object"&&r&&"url"in r?String(r.url):"").filter(Boolean),
        kind:localDetailed?"referencia":x.completeness==="indice_nominal"?"nominal":"global",
        status:statusFor(app.ws,x).replace(/_/g," "),
        personalId:app.ws.substances.find(s=>s.library_slug===x.slug)?.id??null,
      } as Item;
    });
    return [...g,...local].sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
  },[library.data,app.ws]);
  const categories = useMemo(()=>[...new Set(items.flatMap(x=>x.categories))].sort(),[items]);
  const filtered = useMemo(()=>items.filter(x=>(!query||curatedSearch({
      slug:x.id,name:x.name,generic:x.name,drugClass:x.className,categories:x.categories,synonyms:[],
      summary:x.summary,sourceUrls:x.sources,kind:"indice_nominal",seed:null
    },query))&&(!category||x.categories.includes(category))&&(!onlyDetailed||x.kind!=="nominal")),[items,query,category,onlyDetailed]);
  const visible = filtered.slice(page*30,(page+1)*30);
  const maxPage = Math.max(0,Math.ceil(filtered.length/30)-1);
  return <div>
    <PageHeader eyebrow="PharmaCore · conhecimento científico" title="Biblioteca farmacológica"
      description="Catálogo de referência separado das substâncias do seu prontuário. Entradas nominais não possuem farmacocinética ou farmacodinâmica comprovada; a revisão e a aprovação são individuais."
      actions={<><Button onClick={()=>setCreateOpen(true)}>Criar ficha a partir da biblioteca</Button><Button variant="outline" asChild><Link to="/substancias">Minhas substâncias</Link></Button></>}/>
    <Section title="Estado da biblioteca" description="Dados clínicos e exposições não são afetados por este catálogo.">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border p-3"><div className="text-2xl font-semibold">{items.length}</div><p className="text-xs text-muted-foreground">Entradas do índice e banco</p></div>
        <div className="rounded-md border p-3"><div className="text-2xl font-semibold">{items.filter(x=>x.kind!=="nominal").length}</div><p className="text-xs text-muted-foreground">Fichas com informação de referência para revisar</p></div>
        <div className="rounded-md border p-3"><div className="text-2xl font-semibold">{items.filter(x=>x.personalId).length}</div><p className="text-xs text-muted-foreground">Vínculos com suas fichas pessoais</p></div>
      </div>
      <div className="mt-3 flex items-start gap-2 rounded-md border p-3 text-sm text-muted-foreground"><ShieldAlert className="mt-0.5 size-4 shrink-0"/>Índice nominal ≠ monografia farmacológica. A presença no catálogo não comprova mecanismo, via, dose, parâmetros PK/PD ou segurança. As fichas só são consideradas revisadas após sua avaliação.</div>
      {library.isLoading&&<LoadingBlock label="Consultando biblioteca global..."/>}
      {library.error&&<ErrorBlock error={library.error as Error}/>}
      {!library.isLoading&&!library.error&&<p className="mt-2 text-xs text-muted-foreground">Banco global: {library.data?.substances.length??0} entradas; índice local complementar: {CURATED_INDEX.length} referências/nomes. Os dados nominais são armazenados no código, não na base clínica.</p>}
    </Section>
    <div className="mt-4 grid gap-2 md:grid-cols-[1fr_220px_auto]">
      <div className="relative"><Search className="absolute left-3 top-3 size-4 text-muted-foreground"/><Input value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}} placeholder="Nome, classe ou categoria..." className="pl-9"/></div>
      <select className="h-10 rounded-md border border-input bg-card px-2 text-sm" value={category} onChange={e=>{setCategory(e.target.value);setPage(0)}}><option value="">Todas as categorias</option>{categories.map(x=><option key={x} value={x}>{x}</option>)}</select>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyDetailed} onChange={e=>{setOnlyDetailed(e.target.checked);setPage(0)}}/>Somente fichas com conteúdo</label>
    </div>
    <p className="my-3 text-xs text-muted-foreground">{filtered.length} resultado(s). Apresentando {visible.length} nesta página.</p>
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {visible.map(x=><article key={x.id} className="card-lab flex flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-2"><h2 className="font-serif text-lg font-semibold">{x.name}</h2><Badge variant="outline" className="shrink-0 text-[10px]">{x.status}</Badge></div>
        <p className="text-xs text-muted-foreground">{x.className}</p>
        <div className="flex flex-wrap gap-1">{x.categories.slice(0,3).map(c=><Badge key={c} variant="secondary" className="text-[10px]">{c}</Badge>)}</div>
        <p className="line-clamp-4 text-sm text-muted-foreground">{x.summary}</p>
        <p className="mt-auto text-xs text-muted-foreground">{x.kind==="nominal"?"Índice nominal · PK/PD não informados":`${x.sources.length} referência(s) indicadas · revisão pendente`}</p>
        {x.sources.length>0&&<a target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs text-primary hover:underline" href={x.sources[0]}>Abrir referência principal <BookMarked className="size-3"/></a>}
        {x.personalId?<Button size="sm" variant="outline" asChild><Link to="/substancias/$id" params={{id:x.personalId}}>Abrir minha ficha</Link></Button>:<Button size="sm" variant="outline" onClick={()=>setCreateOpen(true)}><LibraryBig className="size-4"/>Criar ficha para revisar</Button>}
      </article>)}
    </div>
    {!visible.length&&<p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhuma correspondência. Você pode criar uma ficha manual pelo botão superior.</p>}
    <div className="mt-4 flex items-center justify-between gap-2"><Button size="sm" variant="outline" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Anterior</Button><span className="text-xs text-muted-foreground">Página {Math.min(page,maxPage)+1} de {maxPage+1}</span><Button size="sm" variant="outline" disabled={page>=maxPage} onClick={()=>setPage(p=>p+1)}>Próxima</Button></div>
    <CreateFromLibrary open={createOpen} onOpenChange={setCreateOpen}/>
  </div>;
}
