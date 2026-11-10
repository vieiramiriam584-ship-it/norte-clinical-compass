import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ConfirmButton, EmptyState, LoadingBlock, PageHeader } from "@/components/kit";
import { RowDialog, type FieldSpec } from "@/components/forms";
import { useApp } from "@/lib/db/use-app";
import { deleteRow, useMutate } from "@/lib/db/workspace";
import { CONFIDENCE, normalize, SOURCE_NATURES, sourceNatureLabel } from "@/lib/domain";

export const Route = createFileRoute("/_authenticated/fontes")({
  head: () => ({ meta: [{ title: "Fontes científicas — Norte Clinical Sync" }, { name: "description", content: "Gerenciamento de referências rastreáveis: bulas, agências regulatórias, PubMed e estudos." }] }),
  component: SourcesPage,
});

const COMMUNITY = /psychonautwiki|drugs-?community|tripsit|erowid|reddit|bluelight/i;
const PRIMARY = /anvisa|fda\.gov|ema\.europa|dailymed|pubmed|ncbi|nih\.gov|cochrane|doi\.org/i;

function SourcesPage() {
  const { ws, isLoading } = useApp();
  const mutate = useMutate();
  const [q, setQ] = useState("");
  const [nature, setNature] = useState("");
  const [sub, setSub] = useState("");
  const specs: FieldSpec[] = [
    { key: "substance_id", label: "Substância", type: "select", options: ws.substances.map((s) => ({ value: s.id, label: s.name })) },
    { key: "title", label: "Título", wide: true }, { key: "authors", label: "Autores" }, { key: "organization", label: "Organização" },
    { key: "url", label: "URL", wide: true }, { key: "doi", label: "DOI" }, { key: "pmid", label: "PMID" }, { key: "year", label: "Ano", type: "number" },
    { key: "journal", label: "Periódico" }, { key: "study_type", label: "Tipo de estudo" }, { key: "sample_size", label: "Tamanho amostral" },
    { key: "data_nature", label: "Natureza", type: "select", options: SOURCE_NATURES.map((s) => ({ value: s.value, label: s.label })) },
    { key: "population", label: "População" }, { key: "formulation", label: "Formulação" }, { key: "route", label: "Via" },
    { key: "evidence_level", label: "Nível de evidência", type: "select", options: [...CONFIDENCE] },
    { key: "status", label: "Status", type: "select", options: [{ value: "verificado", label: "Verificado" }, { value: "parcial", label: "Parcial" }, { value: "nao_verificado", label: "Não verificado" }] },
    { key: "accessed_at", label: "Data de acesso", type: "date" }, { key: "conflict_of_interest", label: "Conflito de interesse" },
    { key: "limitations", label: "Limitações", type: "textarea", wide: true }, { key: "notes", label: "Notas", type: "textarea", wide: true },
  ];
  const usage = (id: string) => ws.pkParams.filter((p) => p.evidence_source_id === id).length + ws.pdTargets.filter((p) => p.evidence_source_id === id).length + ws.effects.filter((p) => p.evidence_source_id === id).length + ws.formulations.filter((p) => p.evidence_source_id === id).length;
  const list = useMemo(() => ws.sources.filter((s) => (!nature || s.data_nature === nature) && (!sub || s.substance_id === sub) && (!q || normalize([s.title, s.authors, s.organization, s.doi, s.pmid, s.url, s.journal].join(" ")).includes(normalize(q))))
    .sort((a, b) => (b.year ?? 0) - (a.year ?? 0)), [ws.sources, q, nature, sub]);
  if (isLoading) return <LoadingBlock />;
  return (
    <div>
      <PageHeader eyebrow="Rastreabilidade" title="Fontes científicas" description="Priorize ANVISA, FDA, EMA, DailyMed, PubMed/NCBI, revisões sistemáticas e diretrizes. PsychonautWiki e Drugs-Community entram como referência secundária, não regulatória."
        actions={<RowDialog table="evidence_sources" title="Nova fonte" specs={specs} defaults={{ status: "nao_verificado", data_nature: "nao_classificado", evidence_level: "desconhecida" }} validate={(v) => (v["title"] || v["url"] ? [] : ["Informe título ou URL."])} trigger={<Button><Plus />Nova fonte</Button>} />} />
      <div className="mb-4 grid gap-2 md:grid-cols-[1fr_220px_220px]">
        <div className="relative"><Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" /><Input className="pl-8" placeholder="Título, autor, DOI, PMID, URL" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={nature} onChange={(e) => setNature(e.target.value)}><option value="">Toda natureza</option>{SOURCE_NATURES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
        <select className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={sub} onChange={(e) => setSub(e.target.value)}><option value="">Todas as substâncias</option>{ws.substances.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      </div>
      {list.length === 0 ? <EmptyState title={ws.sources.length ? "Nenhuma fonte com esses filtros." : "Nenhuma fonte cadastrada."} description="As fichas de referência trazem fontes; importe-as em Dados e configurações." /> : (
        <div className="card-lab divide-y divide-border">
          {list.map((s) => (
            <div key={s.id} className="flex flex-wrap items-start gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{s.url ? <a href={s.url} target="_blank" rel="noreferrer" className="hover:text-primary hover:underline">{s.title || s.url}</a> : s.title}</p>
                <p className="text-xs text-muted-foreground">{[s.authors, s.organization, s.journal, s.year].filter(Boolean).join(" · ")}{s.doi ? ` · DOI ${s.doi}` : ""}{s.pmid ? ` · PMID ${s.pmid}` : ""}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  <Badge variant="outline" className="text-[10px]">{sourceNatureLabel(s.data_nature)}</Badge>
                  <Badge variant="outline" className="text-[10px]">{s.status}</Badge>
                  {COMMUNITY.test(s.url) && <Badge variant="outline" className="border-sev-attention text-[10px]">secundária / comunitária</Badge>}
                  {PRIMARY.test(s.url) && <Badge variant="secondary" className="text-[10px]">regulatória / indexada</Badge>}
                  {s.substance_id && <Link to="/substancias/$id" params={{ id: s.substance_id }}><Badge variant="secondary" className="text-[10px]">{ws.substances.find((x) => x.id === s.substance_id)?.name}</Badge></Link>}
                  <Badge variant="outline" className="font-data text-[10px]">usada em {usage(s.id)} dado(s)</Badge>
                </div>
                {s.limitations && <p className="mt-1 text-xs">Limitações: {s.limitations}</p>}
              </div>
              <div className="flex gap-1">
                <RowDialog table="evidence_sources" title="Editar fonte" specs={specs} row={s as never} trigger={<Button size="icon" variant="ghost" aria-label="Editar"><Pencil /></Button>} />
                <ConfirmButton variant="ghost" size="icon" title="Excluir fonte?" description="Os dados que a citam perdem o vínculo (o texto de referência é mantido)." onConfirm={async () => { try { await mutate(() => deleteRow("evidence_sources", s.id)); } catch (e) { toast.error((e as Error).message); } }}><Trash2 /></ConfirmButton>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
