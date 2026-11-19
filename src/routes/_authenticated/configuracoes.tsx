import { useState } from "react";
import { AccountProfile } from "@/components/patients/AccountProfile";
import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Database, Download, FileUp, Library, Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, PageHeader, Section } from "@/components/kit";
import { AuditTrail } from "@/components/AuditTrail";
import { useApp } from "@/lib/db/use-app";
import { fetchAll, invalidateWorkspace, type TableName } from "@/lib/db/workspace";
import { buildBundle, emptyBundle, ENTITIES, ownerGroups, type CanonBundle, type EntityName, type ParsedFile } from "@/lib/migration/parse";
import { fractonSummary, FRACTON_SOURCE_SYSTEM } from "@/lib/migration/fracton";
import { BACKUP_TABLES, buildBackup, executeImport, type ImportReport } from "@/lib/migration/execute";
import { buildReferenceSubstances } from "@/lib/pharma/catalog-seeds";
import { download, fmtDateTime, toCSV } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/configuracoes")({
  head: () => ({ meta: [{ title: "Dados e configurações — Norte Clinical Sync" }, { name: "description", content: "Importação de registros antigos, backup, restauração e auditoria." }] }),
  component: SettingsPage,
});

const ENTITY_LABEL: Record<string, string> = { Substance: "Substâncias", DoseEntry: "Doses", VitalSign: "Sinais vitais", InteractionRule: "Regras de interação", ClinicalProfile: "Perfil clínico", ToleranceRecord: "Tolerância", JournalEntry: "Diário", EvidenceSource: "Fontes" };

function ReportView({ r }: { r: ImportReport }) {
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-sm">
        <thead><tr className="eyebrow text-left"><th className="py-1">Entidade</th><th>No arquivo</th><th>Importados</th><th>Atualizados</th><th>Duplicados (ignorados)</th><th>Outro proprietário</th><th>Demo</th><th>Sem vínculo</th><th>Erros</th></tr></thead>
        <tbody className="font-data">{r.entities.map((e) => (
          <tr key={e.entity} className="border-t border-border"><td className="py-1.5 font-sans">{ENTITY_LABEL[e.entity] ?? e.entity}</td><td>{e.total}</td><td className="text-success">{e.inserted}</td><td>{e.updated}</td><td>{e.duplicates}</td><td>{e.skippedOwner}</td><td>{e.skippedDemo}</td><td>{e.unlinked}</td><td className={e.errors.length ? "text-destructive" : ""}>{e.errors.length}</td></tr>
        ))}</tbody>
      </table></div>
      {r.entities.flatMap((e) => e.errors.map((x) => `${e.entity}: ${x}`)).slice(0, 30).map((x) => <p key={x} className="text-xs text-destructive">{x}</p>)}
      {r.warnings.length > 0 && <ul className="list-disc pl-5 text-xs text-muted-foreground">{r.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      {r.integrity.length > 0 && <div><p className="eyebrow mb-1">Conferência de integridade (registros no banco após a importação)</p><div className="flex flex-wrap gap-1.5">{r.integrity.map((i) => <Badge key={i.table} variant="outline" className="font-data">{i.table}: {i.count}</Badge>)}</div></div>}
      <p className="font-data text-[11px] text-muted-foreground">lote {r.batchId} · origem {r.sourceSystem}</p>
    </div>
  );
}

function Importer() {
  const qc = useQueryClient();
  const [files, setFiles] = useState<Array<{ name: string; text: string; entityOverride?: EntityName | null }>>([]);
  const [preview, setPreview] = useState<{ bundle: CanonBundle; parsed: ParsedFile[] } | null>(null);
  const [owners, setOwners] = useState<string[]>([]);
  const [includeDemo, setIncludeDemo] = useState(false);
  const [busy, setBusy] = useState("");
  const [report, setReport] = useState<ImportReport | null>(null);
  const [fractonOffset, setFractonOffset] = useState("-03:00");
  const [fractonConfirmed, setFractonConfirmed] = useState(false);

  const load = async (list: FileList | null) => {
    if (!list?.length) return;
    const read = await Promise.all([...list].map(async (f) => ({ name: f.name, text: await f.text() })));
    analyze(read);
  };
  const analyze = (fs: typeof files) => {
    setFiles(fs); setReport(null);
    const p = buildBundle(fs, { fractonOffset });
    setFractonConfirmed(false);
    setPreview(p);
    const keys = ownerGroups(p.bundle).map((g) => g.key);
    // Fracton não tem contas: por padrão importa apenas os registros da própria pessoa, nunca os de outras pessoas citadas no diário.
    setOwners(p.bundle.sourceSystem === FRACTON_SOURCE_SYSTEM ? keys.filter((k) => k === "sem_proprietario") : keys);
  };
  const run = async () => {
    if (!preview) return;
    if (preview.bundle.errors?.length) { toast.error("Corrija os erros do arquivo antes de importar."); return; }
    if (preview.bundle.sourceSystem === FRACTON_SOURCE_SYSTEM && !fractonConfirmed) { toast.error("Confirme o fuso dos horários locais e a titularidade dos dados."); return; }
    if (!preview.bundle.backupTables && !owners.length) { toast.error("Selecione ao menos um proprietário de origem."); return; }
    setBusy("Iniciando…");
    try {
      const r = await executeImport(preview.bundle, { ownerKeys: new Set(owners), includeDemo }, (m) => setBusy(m));
      setReport(r); await invalidateWorkspace(qc); toast.success("Importação concluída. Veja o relatório.");
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(""); }
  };
  const groups = preview ? ownerGroups(preview.bundle) : [];
  const b = preview?.bundle;
  return (
    <div className="space-y-4">
      <Section title="Importar registros antigos" description="Aceita CSV/JSON exportados do Base44 (uma entidade por arquivo ou um JSON com todas), workspace JSON do Norte antigo, backup do Piru, backup privado do diário Fracton (fracton-journal-backup v1) e backup do Norte. A importação é idempotente: IDs de origem são preservados, duplicatas ignoradas e registros editados aqui nunca são sobrescritos por versões antigas.">
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border p-6 text-center hover:border-primary">
          <FileUp className="size-6 text-primary" /><span className="text-sm font-medium">Escolher arquivos (.csv, .json)</span><span className="text-xs text-muted-foreground">Os arquivos são lidos no navegador e nada é salvo antes da sua confirmação. Backups pessoais vão apenas para a sua conta protegida — nunca para o repositório do código nem para a página publicada.</span>
          <input type="file" multiple accept=".csv,.json,application/json,text/csv" className="hidden" onChange={(e) => { void load(e.target.files); e.target.value = ""; }} />
        </label>
      </Section>
      {preview && b && (
        <Section title="Pré-visualização" description={`Formato detectado: ${b.backupTables ? "backup do Norte" : b.sourceSystem}. Arquivos: ${b.fileNames.join(", ") || files.map((f) => f.name).join(", ")}`}>
          {preview.parsed.length > 0 && (
            <div className="mb-3 space-y-1">{preview.parsed.map((p) => (
              <div key={p.name} className="flex flex-wrap items-center gap-2 text-sm"><span className="font-data">{p.name}</span><Badge variant="outline">{p.records.length} linhas</Badge>
                <select className="h-7 rounded border border-input bg-card px-1 text-xs" value={p.entity ?? ""} onChange={(e) => analyze(files.map((f) => (p.name === f.name ? { ...f, entityOverride: (e.target.value || null) as EntityName | null } : f)))}>
                  <option value="">entidade não identificada</option>{ENTITIES.map((x) => <option key={x} value={x}>{ENTITY_LABEL[x]}</option>)}
                </select></div>
            ))}</div>
          )}
          {b.sourceSystem === FRACTON_SOURCE_SYSTEM && (() => { const f = fractonSummary(b); return (
            <div className="mb-3 rounded border border-border p-2">
              <p className="eyebrow mb-1">Diário Fracton (formato v1)</p>
              <div className="flex flex-wrap gap-1.5">{([["Sessões", f.sessions], ["Eventos", f.events], ["Notas", f.notes], ["Check-ins", f.checkins], ["Incertezas", f.uncertainties], ["Bibliografia da fonte", f.sources]] as Array<[string, number]>).map(([l, n]) => <Badge key={l} variant={n ? "secondary" : "outline"} className="font-data">{l}: {n}</Badge>)}</div>
              <p className="mt-1 text-xs text-muted-foreground">Os horários originais com Z/offset ficam intactos; os horários locais sem offset usam a escolha abaixo. Check-ins, efeitos relatados e notas entram nas sessões; cronologias do Fracton ficam como informação não verificada, não como PK/PD. A reimportação é idempotente.</p>
              <label className="mt-2 block text-xs font-semibold">Offset dos horários locais da origem
                <input className="mt-1 block h-9 w-32 rounded border border-input bg-card px-2 text-sm" value={fractonOffset} onChange={(e) => { const next=e.target.value;setFractonOffset(next); setFractonConfirmed(false); const p=buildBundle(files, {fractonOffset:next});setPreview(p); }} placeholder="-03:00" />
              </label>
              <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={fractonConfirmed} onChange={(e)=>setFractonConfirmed(e.target.checked)} />Confirmo que os dados pertencem à conta clínica correta e que conferi o offset de origem. Importar somente registros autorizados.</label>
            </div>); })()}
          {b.errors && b.errors.length > 0 && <ul className="mb-2 list-disc pl-5 text-sm text-destructive">{b.errors.map((w) => <li key={w}>{w}</li>)}</ul>}
          {b.backupTables ? (
            <div className="flex flex-wrap gap-1.5">{Object.entries(b.backupTables).map(([t, rows]) => <Badge key={t} variant="outline" className="font-data">{t}: {rows.length}</Badge>)}<p className="w-full text-xs text-muted-foreground">Restauração segura: linhas cujo ID já existe são ignoradas; nada é sobrescrito.</p></div>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap gap-1.5">{([["Substâncias", b.substances], ["Doses", b.doses], ["Sinais vitais", b.vitals], ["Regras", b.rules], ["Perfis", b.profiles], ["Tolerância", b.tolerance], ["Diário", b.journal], ["Fontes", b.sources]] as Array<[string, unknown[]]>).map(([l, a]) => <Badge key={l} variant={a.length ? "secondary" : "outline"} className="font-data">{l}: {a.length}</Badge>)}</div>
              <p className="eyebrow mb-1">Proprietários na origem</p>
              <p className="mb-2 text-xs text-muted-foreground">Os registros pertencem a contas diferentes na origem. Importe para esta conta apenas os seus — os de outra pessoa devem ser importados por ela, na conta dela.</p>
              <div className="space-y-1">{groups.map((g) => (
                <label key={g.key} className="flex flex-wrap items-center gap-2 rounded border border-border p-2 text-sm">
                  <input type="checkbox" checked={owners.includes(g.key)} onChange={() => setOwners(owners.includes(g.key) ? owners.filter((x) => x !== g.key) : [...owners, g.key])} />
                  <span className="font-medium">{g.email || g.ownerId || "Sem proprietário identificado"}</span>
                  {Object.entries(g.counts).map(([k, n]) => <Badge key={k} variant="outline" className="font-data text-[10px]">{ENTITY_LABEL[k] ?? k}: {n}</Badge>)}
                </label>
              ))}</div>
              <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={includeDemo} onChange={(e) => setIncludeDemo(e.target.checked)} />Incluir registros marcados como demonstração</label>
            </>
          )}
          {b.warnings.length > 0 && <ul className="mt-2 list-disc pl-5 text-xs text-sev-moderate">{b.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
          <div className="mt-3 flex items-center gap-2"><Button onClick={run} disabled={!!busy || !!b.errors?.length || (b.sourceSystem === FRACTON_SOURCE_SYSTEM && !fractonConfirmed)}>{busy ? <Loader2 className="animate-spin" /> : <Play />}{busy ? busy : "Confirmar importação"}</Button></div>
        </Section>
      )}
      {report && <Section title="Relatório da importação"><ReportView r={report} /></Section>}
    </div>
  );
}

function Reference() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);
  const seeds = buildReferenceSubstances();
  const run = async () => {
    setBusy(true);
    try {
      const bundle = emptyBundle("norte_referencia", ["catálogo de referência"]);
      bundle.substances = seeds.map((s) => ({ meta: { legacyId: s.id, raw: {} }, value: s }));
      const r = await executeImport(bundle, { ownerKeys: new Set(["sem_proprietario"]), includeDemo: true });
      setReport(r); await invalidateWorkspace(qc); toast.success("Fichas de referência importadas.");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Section title="Fichas de referência com fontes" description="Fichas científicas que já existiam no projeto original, com parâmetros, curvas e regras de interação referenciados (bulas, DailyMed, StatPearls, revisões). Importar novamente não duplica.">
      <div className="mb-3 flex flex-wrap gap-1.5">{seeds.map((s) => <Badge key={s.id} variant="secondary">{s.name}</Badge>)}</div>
      <Button onClick={run} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Library />}Importar fichas de referência</Button>
      {report && <div className="mt-3"><ReportView r={report} /></div>}
    </Section>
  );
}

function Backup() {
  const [busy, setBusy] = useState("");
  const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const full = async () => {
    setBusy("full");
    try { download(`norte-backup-${stamp()}.json`, JSON.stringify(await buildBackup(), null, 2), "application/json"); } catch (e) { toast.error((e as Error).message); } finally { setBusy(""); }
  };
  const one = async (t: TableName, fmt: "json" | "csv") => {
    setBusy(t + fmt);
    try {
      const rows = await fetchAll(t);
      if (fmt === "json") download(`${t}-${stamp()}.json`, JSON.stringify(rows, null, 2), "application/json");
      else download(`${t}-${stamp()}.csv`, toCSV(rows as never), "text/csv");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(""); }
  };
  return (
    <div className="space-y-4">
      <Section title="Backup completo" description="Todas as tabelas da sua conta em um único JSON. Para restaurar, envie o arquivo na aba Importar: IDs existentes são preservados e nada é sobrescrito.">
        <Button onClick={full} disabled={!!busy}>{busy === "full" ? <Loader2 className="animate-spin" /> : <Database />}Baixar backup completo</Button>
      </Section>
      <Section title="Exportação por entidade">
        <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">{BACKUP_TABLES.map((t) => (
          <div key={t} className="flex items-center justify-between rounded border border-border px-2 py-1.5 text-sm"><span className="font-data text-xs">{t}</span>
            <span className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => one(t, "json")} disabled={!!busy}><Download />JSON</Button><Button size="sm" variant="ghost" onClick={() => one(t, "csv")} disabled={!!busy}><Download />CSV</Button></span></div>
        ))}</div>
      </Section>
    </div>
  );
}

function Batches() {
  const { ws } = useApp();
  const list = [...ws.batches].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  if (!list.length) return <EmptyState title="Nenhuma importação realizada." />;
  return <div className="space-y-3">{list.map((b) => (
    <Section key={b.id} title={`${b.source_system} · ${fmtDateTime(b.created_at)}`} description={`${b.file_names.join(", ")} · proprietários: ${b.owner_filter || "—"}`} actions={<Badge variant={b.status === "concluido" ? "secondary" : "outline"}>{b.status}</Badge>}>
      {b.report && typeof b.report === "object" && "entities" in (b.report as object) ? <ReportView r={b.report as unknown as ImportReport} /> : <p className="text-sm text-muted-foreground">Sem relatório.</p>}
    </Section>
  ))}</div>;
}

function SettingsPage() {
  return (
    <div>
      <PageHeader eyebrow="Dados" title="Dados e configurações" description="Migração da base original, catálogo de referência, backup, restauração e histórico de auditoria." />
      <Tabs defaultValue="perfil">
        <div className="-mx-1 mb-4 overflow-x-auto px-1"><TabsList className="w-max">
          <TabsTrigger value="perfil">Perfil da conta</TabsTrigger>
          <TabsTrigger value="importar">Importar / restaurar</TabsTrigger><TabsTrigger value="referencia">Catálogo de referência</TabsTrigger>
          <TabsTrigger value="backup">Backup e exportação</TabsTrigger><TabsTrigger value="lotes">Lotes de importação</TabsTrigger><TabsTrigger value="auditoria">Auditoria</TabsTrigger>
        </TabsList></div>
        <TabsContent value="perfil"><AccountProfile /></TabsContent>
        <TabsContent value="importar"><Importer /></TabsContent>
        <TabsContent value="referencia"><Reference /></TabsContent>
        <TabsContent value="backup"><Backup /></TabsContent>
        <TabsContent value="lotes"><Batches /></TabsContent>
        <TabsContent value="auditoria"><Section title="Últimas alterações" description="Autor, data, campos alterados, valores anterior e posterior, e motivo."><AuditTrail limit={300} /></Section></TabsContent>
      </Tabs>
    </div>
  );
}
