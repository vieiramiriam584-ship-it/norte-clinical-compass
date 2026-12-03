import { useMemo, useRef, useState } from "react";
import { CreateFromLibrary } from "@/components/substances/CreateFromLibrary";
import {CatalogAuditPanel} from "@/components/substances/ProfileAuditPanel";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Copy, Download, FileUp, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, QualityBadge } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { insertRow, updateRow, useMutate, type SubstanceRow, type Workspace } from "@/lib/db/workspace";
import { normalize, QUALITY_STATUS, SUBSTANCE_CATEGORIES } from "@/lib/domain";
import { download, toCSV } from "@/lib/format";
import { duplicateSubstance, exportSubstances, importSubstancesJson } from "@/components/substances/clone";

export const Route = createFileRoute("/_authenticated/substancias/")({
  head: () => ({ meta: [{ title: "Substâncias — Norte Clinical Sync" }, { name: "description", content: "Base farmacológica e psicofarmacológica editável." }] }),
  component: SubstancesPage,
});

function haystack(s: SubstanceRow, ws: Workspace) {
  return normalize([
    s.name, s.generic, ...s.synonyms, ...s.brands, s.drug_class, ...s.subclasses, ...s.categories, s.mechanism, ...s.targets,
    ...s.routes, ...s.forms, ...s.release, s.indications,
    ...ws.aliases.filter((a) => a.substance_id === s.id).map((a) => a.alias),
    ...ws.pdTargets.filter((t) => t.substance_id === s.id).flatMap((t) => [t.target, t.system, t.action]),
    ...ws.effects.filter((e) => e.substance_id === s.id && e.information_type === "referencia").map((e) => e.effect_name),
    ...ws.formulations.filter((f) => f.substance_id === s.id).flatMap((f) => [f.label, f.release_type, f.route]),
  ].join(" "));
}

function SubstancesPage() {
  const { ws, isLoading, error } = useApp();
  const mutate = useMutate();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [cat, setCat] = useState("");
  const [quality, setQuality] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const categories = useMemo(() => [...new Set([...SUBSTANCE_CATEGORIES, ...ws.substances.flatMap((s) => s.categories)])], [ws.substances]);
  const list = useMemo(() => {
    const nq = normalize(q);
    return ws.substances
      .filter((s) => s.archived === showArchived)
      .filter((s) => !cat || s.categories.includes(cat))
      .filter((s) => !quality || s.quality_status === quality)
      .filter((s) => !nq || nq.split(" ").every((tok) => haystack(s, ws).includes(tok)))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [ws, q, cat, quality, showArchived]);

  const create = () => setCreateOpen(true);
  const count = (id: string) => ({
    curves: ws.curves.filter((c) => c.substance_id === id).length,
    pk: ws.pkParams.filter((c) => c.substance_id === id).length,
    targets: ws.pdTargets.filter((c) => c.substance_id === id).length,
    effects: ws.effects.filter((c) => c.substance_id === id && !c.dose_entry_id).length,
    sources: ws.sources.filter((c) => c.substance_id === id).length,
  });
  const exportJson = () => {
    const ids = selected.length ? selected : list.map((s) => s.id);
    download(`substancias-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(exportSubstances(ws, ids), null, 2), "application/json");
  };
  const exportCsv = () => {
    const ids = new Set(selected.length ? selected : list.map((s) => s.id));
    const rows = ws.substances.filter((s) => ids.has(s.id)).map(({ legacy_payload: _lp, advanced: _a, pk_events: _p, safety: _s, ...r }) => r);
    download(`substancias-${new Date().toISOString().slice(0, 10)}.csv`, toCSV(rows as never), "text/csv");
  };
  const onImport = async (file: File) => {
    try {
      const text = await file.text();
      const r = await mutate(() => importSubstancesJson(ws, JSON.parse(text)));
      toast.success(`${r.inserted} ficha(s) importada(s); ${r.skipped} ignorada(s) por nome já existente.`);
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div>
      <CreateFromLibrary open={createOpen} onOpenChange={setCreateOpen} />
      <PageHeader eyebrow="Base farmacológica" title="Substâncias" description="Fichas editáveis com perfil, formulações, farmacocinética, farmacodinâmica, efeitos 0–100, curvas, segurança, interações e fontes."
        actions={<>
          <Button onClick={create}><Plus />Nova substância</Button>
          <Button variant="outline" asChild><Link to="/biblioteca">Biblioteca farmacológica</Link></Button>
          <Button variant="outline" onClick={() => fileRef.current?.click()}><FileUp />Importar JSON</Button>
          <Button variant="outline" onClick={exportJson}><Download />JSON</Button>
          <Button variant="outline" onClick={exportCsv}><Download />CSV</Button>
          <Button variant="outline" asChild><Link to="/comparador">Comparar</Link></Button>
          <input ref={fileRef} type="file" accept="application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImport(f); e.target.value = ""; }} />
        </>} />
      <ErrorBlock error={error} />
      {!isLoading&&<CatalogAuditPanel rows={ws.curves} forms={ws.formulations} substances={ws.substances}/> }
      <div className="mb-4 grid gap-2 md:grid-cols-[1fr_200px_180px_auto]">
        <div className="relative"><Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" /><Input className="pl-8" placeholder="Nome, sinônimo, classe, receptor, transportador, mecanismo, efeito, via…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Todas as categorias</option>{categories.map((c) => <option key={c}>{c}</option>)}</select>
        <select className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={quality} onChange={(e) => setQuality(e.target.value)}><option value="">Qualquer qualidade</option>{QUALITY_STATUS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        <Button variant={showArchived ? "secondary" : "ghost"} onClick={() => setShowArchived(!showArchived)}><Archive />{showArchived ? "Arquivadas" : "Ativas"}</Button>
      </div>
      {isLoading ? <LoadingBlock /> : list.length === 0 ? (
        <EmptyState title={ws.substances.length ? "Nenhuma ficha corresponde aos filtros." : "Nenhuma substância cadastrada ainda."}
          description={ws.substances.length ? undefined : "Crie uma ficha, importe as fichas de referência com fontes ou traga seus registros antigos em Dados e configurações."}
          action={<Button variant="outline" asChild><Link to="/configuracoes">Abrir importação</Link></Button>} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((s) => {
            const c = count(s.id);
            const sel = selected.includes(s.id);
            return (
              <div key={s.id} className={`card-lab flex flex-col p-4 ${sel ? "ring-2 ring-primary" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <Link to="/substancias/$id" params={{ id: s.id }} className="min-w-0">
                    <p className="truncate font-serif text-lg font-semibold hover:text-primary">{s.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{[s.generic, s.drug_class].filter(Boolean).join(" · ") || "Classe não informada"}</p>
                  </Link>
                  <input type="checkbox" aria-label="Selecionar" checked={sel} onChange={() => setSelected(sel ? selected.filter((x) => x !== s.id) : [...selected, s.id])} />
                </div>
                <div className="mt-2 flex flex-wrap gap-1"><QualityBadge status={s.quality_status} />{s.categories.slice(0, 3).map((x) => <Badge key={x} variant="secondary" className="text-[10px]">{x}</Badge>)}{s.source_system !== "norte" && <Badge variant="outline" className="text-[10px]">{s.source_system}</Badge>}</div>
                <div className="font-data mt-3 grid grid-cols-5 gap-1 text-center text-[11px] text-muted-foreground">
                  {[["curvas", c.curves], ["PK", c.pk], ["alvos", c.targets], ["efeitos", c.effects], ["fontes", c.sources]].map(([l, v]) => (
                    <div key={String(l)} className="rounded bg-muted/70 py-1"><p className="text-sm text-foreground">{v}</p>{l}</div>
                  ))}
                </div>
                <div className="mt-3 flex gap-1">
                  <Button size="sm" variant="ghost" onClick={async () => { try { const id = await mutate(() => duplicateSubstance(ws, s.id)); navigate({ to: "/substancias/$id", params: { id } }); } catch (e) { toast.error((e as Error).message); } }}><Copy />Duplicar</Button>
                  <Button size="sm" variant="ghost" onClick={() => mutate(() => updateRow("substances", s.id, { archived: !s.archived, change_reason: s.archived ? "Reativada" : "Arquivada" })).catch((e) => toast.error(e.message))}>
                    {s.archived ? <><ArchiveRestore />Reativar</> : <><Archive />Arquivar</>}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
