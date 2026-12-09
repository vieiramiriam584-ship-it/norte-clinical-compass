import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useApp } from "@/lib/db/use-app";
import { insertRow, updateRow, useMutate } from "@/lib/db/workspace";
import { supabase } from "@/integrations/supabase/client";
import { executeImport } from "@/lib/migration/execute";
import { emptyBundle } from "@/lib/migration/parse";
import { useLibrary, ensurePersonalCopy, matchingPersonal, payloadOf } from "@/lib/library/service";
import { CURATED_INDEX, curatedSearch, type CuratedEntry } from "@/lib/library/curated-index";
import { normalize } from "@/lib/domain";

type Candidate = { key: string; name: string; category: string; summary: string; sources: string[]; seed: CuratedEntry["seed"]; global: NonNullable<ReturnType<typeof useLibrary>["data"]>["substances"][number] | null; entry: CuratedEntry | null; };
export function CreateFromLibrary({ open, onOpenChange }: { open: boolean; onOpenChange: (value: boolean) => void }) {
  const { ws } = useApp();
  const library = useLibrary();
  const navigate = useNavigate();
  const mutate = useMutate();
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [selected, setChosen] = useState<Candidate | null>(null);
  const [busy, setBusy] = useState(false);
  const candidates = useMemo<Candidate[]>(() => {
    const indexed=new Map(CURATED_INDEX.map(e=>[e.slug,e]));
    const global = (library.data?.substances ?? []).map(s => {
      const fallback=s.completeness==="indice_nominal" ? indexed.get(s.slug) : undefined;
      return {
        key: "g:"+s.slug, name:s.name, category: fallback?.seed?.drugClass || s.drug_class || "Não classificada",
        summary:fallback?.seed?fallback.summary:(s.summary||"Ficha global"),
        sources:fallback?.seed?fallback.sourceUrls:
          (Array.isArray(s.sources)?s.sources:[]).map((v: unknown)=>typeof v==="string"?v:typeof v==="object"&&v&&"url" in v?String(v.url):"").filter(Boolean),
        seed:fallback?.seed ?? null, global:s,entry:fallback??null,
      };
    });
    const canonical = new Set(global.map(s => normalize(s.name)));
    const local = CURATED_INDEX.filter(e => !canonical.has(normalize(e.name))).map(e => ({
      key: "l:"+e.slug, name: e.name, category: e.drugClass, summary: e.summary,
      sources: e.sourceUrls, seed: e.seed, global: null, entry: e,
    }));
    return [...global, ...local];
  }, [library.data]);
  const typed=normalize((name||query).trim());
  const exact=candidates.filter(c=>[c.name,c.global?.generic,c.entry?.generic,...(c.entry?.synonyms??[]),...(c.global?.synonyms??[])].some(v=>v&&normalize(v)===typed));
  const chosen=selected??(exact.length===1?exact[0]:null);
  const qualitative = chosen?.seed?.qualitativeEffects ?? (chosen?.global ? payloadOf(chosen.global)?.qualitativeEffects : undefined);
  const matches = useMemo(() => {
    const q = query.trim();
    if (!q) return candidates.slice(0, 20);
    return candidates.filter(c => c.entry ? curatedSearch(c.entry,q) : normalize([c.name,c.category].join(" ")).includes(normalize(q))).slice(0, 25);
  }, [candidates,query]);
  async function create() {
    const targetName = (name || chosen?.name || query).trim();
    if (!targetName) { toast.error("Informe o nome da substância."); return; }
    setBusy(true);
    try {
      const id = await mutate(async () => {
        if (chosen?.global && chosen.global.completeness !== "indice_nominal") {
          const existing = matchingPersonal(ws,chosen.global);
          if (existing) return existing.id;
          const result = await ensurePersonalCopy(ws,chosen.global,"em_revisao");
          return result.substanceId;
        }
        const duplicates = ws.substances.filter(s => !s.archived).filter(s => [s.name,s.generic,...s.synonyms].some(v=>normalize(v)===normalize(targetName)));
        if (duplicates.length === 1) return duplicates[0]!.id;
        if (duplicates.length > 1) throw new Error("Há múltiplas fichas com esse nome. Resolva a duplicação antes de criar.");
        const ref = chosen?.seed;
        if (ref) {
          const sourceSystem = "norte_curated_index";
          const bundle = emptyBundle(sourceSystem, ["pharmacore:"+chosen!.key]);
          bundle.substances = [{ meta: { legacyId: ref.id, raw: {} }, value: { ...ref, sourceStatus: "nao_verificado" } }];
          const report = await executeImport(bundle, {ownerKeys:new Set(["sem_proprietario"]), includeDemo:false});
          const {data: imported, error: readError} = await supabase.from("substances").select("id")
            .eq("source_system",sourceSystem).eq("legacy_id",ref.id).maybeSingle();
          if (readError || !imported) throw new Error(report.entities.flatMap(x=>x.errors).join("; ") || "A importação da ficha de referência não foi concluída.");
          await updateRow("substances",imported.id,{
            name:targetName, library_slug:chosen?.entry?.slug??null,
            review_status:"em_revisao", source_status:"nao_verificado", quality_status:"nao_verificada",
            change_reason:"Cópia de ficha farmacológica de referência, incluindo filhos PK/PD, ainda não verificada",
          });
          return imported.id;
        }
        const row = await insertRow("substances", {
          name: targetName,
          generic: chosen?.entry?.generic || targetName,
          drug_class: chosen?.category || "",
          mechanism: "",
          synonyms: [],
          brands: [],
          categories: chosen?.entry?.categories || [],
          targets: [],
          source_links: [],
          indications: "",
          forms: [],
          routes: [],
          presentation: "",
          contraindications: "",
          warnings: "",
          source_status: "nao_verificado",
          review_status: "em_revisao",
          quality_status: "nao_verificada",
          library_slug: chosen?.entry?.slug || chosen?.global?.slug || null,
          change_reason: chosen ? "Registro nominal preliminar: nenhum parâmetro PK/PD foi inferido" : "Nova ficha manual; pendente de revisão",
          profile_notes: chosen ? "ÍNDICE NOMINAL NÃO VERIFICADO. Sem parâmetros farmacológicos ou fontes específicas. Pesquise e registre evidências antes de aprovar." : "",
        });
        return row.id;
      });
      onOpenChange(false); setQuery(""); setChosen(null); setName("");
      toast.success("Ficha disponível para revisão. Nenhuma fonte foi aprovada automaticamente.");
      navigate({to:"/substancias/$id",params:{id},search:{aba:"perfil"}});
    } catch(error) {toast.error((error as Error).message);}
    finally {setBusy(false);}
  }
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>Nova substância</DialogTitle><DialogDescription>Nome canônico opcional: uma correspondência exata e única preenche os dados disponíveis, ou crie uma ficha manual. Nada será gravado até você confirmar.</DialogDescription></DialogHeader>
      <label className="space-y-1 text-sm font-medium">Nome canônico (opcional)
        <div className="relative"><Search className="absolute left-3 top-3 size-4 text-muted-foreground"/><Input className="pl-9" value={query} onChange={e=>{setQuery(e.target.value);setName("");setChosen(null)}} placeholder="Ex.: clonidina, sertralina, cetamina..."/></div>
      </label>
      <div className="max-h-52 overflow-y-auto rounded-md border border-border">
        {matches.map(c=><button type="button" key={c.key} onClick={()=>{setChosen(c);setName(c.name);setQuery(c.name)}} className={`flex w-full items-start justify-between gap-2 border-b px-3 py-2 text-left text-sm hover:bg-muted ${chosen?.key===c.key?"bg-muted":""}`}>
          <span><strong>{c.name}</strong><span className="block text-xs text-muted-foreground">{c.category}</span></span>
          <Badge variant="outline" className="shrink-0 text-[10px]">{c.seed||c.global?"Com referência":"Índice nominal"}</Badge>
        </button>)}
        {!matches.length&&<p className="p-3 text-sm text-muted-foreground">Sem correspondência; você pode criar manualmente.</p>}
      </div>
      <label className="space-y-1 text-sm font-medium">Nome da ficha (obrigatório)
        <Input value={name} onChange={e=>setName(e.target.value)} placeholder="Nome da substância"/>
      </label>
      {chosen&&<div className="rounded-md border p-3 text-sm">
        <div className="mb-2 flex gap-2"><Badge variant="outline">Não verificado</Badge><Badge variant="outline">{chosen.seed||chosen.global?"Dados preliminares":"Somente nome e classificação"}</Badge></div>
        <p>{chosen.summary}</p>
        {qualitative?.length ? <details className="mt-2"><summary className="cursor-pointer text-xs">{qualitative.length} efeitos PD qualitativos com fontes, editáveis após criar</summary>
          <ul className="mt-2 list-disc pl-4 text-xs">{qualitative.map(effect => <li key={effect.id}>{effect.name} · {effect.domain} · intensidade não quantificada</li>)}</ul>
        </details> : null}
        <p className="mt-2 text-xs text-muted-foreground">{chosen.sources.length? `${chosen.sources.length} referência(s) indicada(s). Confirmar correspondência e parâmetros antes de aprovar.` : "Nenhuma fonte específica vinculada: classificação, PK e PD necessitam verificação."}</p>
      </div>}
      <DialogFooter><Button variant="outline" onClick={()=>onOpenChange(false)}>Cancelar</Button><Button disabled={busy||!(name||chosen?.name||query).trim()} onClick={create}>{busy?"Criando...":"Criar ficha para revisar"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
