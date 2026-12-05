import { clinicalDate } from "@/lib/engine/clinical-workbench";
import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Archive, ArchiveRestore, GitCompare, History, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ConfirmButton, EmptyState, ErrorBlock, KeyValue, LoadingBlock, PageHeader, Section } from "@/components/kit";
import { DoseDialog } from "@/components/doses/DoseDialog";
import { exposureMetadata, formatCocaineExposure, INTENSITY_OPTIONS } from "@/lib/pharma/cocaine-exposure";
import { EffectsEditor } from "@/components/substances/EffectsTab";
import { AuditTrail } from "@/components/AuditTrail";
import { useApp } from "@/lib/db/use-app";
import { deleteRow, updateRow, useMutate, type DoseRow } from "@/lib/db/workspace";
import { fmtDateTime, relativeMinutes } from "@/lib/format";
import { normalize } from "@/lib/domain";
import { curveUnavailableReason } from "@/lib/engine/curves";
import { doseRowToLog } from "@/lib/db/adapter";

export const Route = createFileRoute("/_authenticated/exposicoes")({
  head: () => ({ meta: [{ title: "Exposições — Norte Clinical Sync" }, { name: "description", content: "Registro longitudinal de doses e exposições." }] }),
  component: ExposuresPage,
});

function ExposuresPage() {
  const { ws, data, isLoading, error } = useApp();
  const mutate = useMutate();
  const [q, setQ] = useState("");
  const [sub, setSub] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [archived, setArchived] = useState(false);
  const [group, setGroup] = useState(false);
  const [compare, setCompare] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);

  const list = useMemo(() => {
    const nq = normalize(q);
    return ws.doses
      .filter((d) => d.archived === archived)
      .filter((d) => !sub || d.substance_id === sub || (sub === "__none" && !d.substance_id))
      .filter((d) => !from || d.at >= new Date(from).toISOString())
      .filter((d) => !to || d.at <= new Date(to + "T23:59:59").toISOString())
      .filter((d) => !nq || normalize([d.substance_name, d.notes, d.context, d.symptoms, d.effects, d.formulation, d.route, ...d.tags].join(" ")).includes(nq))
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }, [ws.doses, q, sub, from, to, archived]);

  const groups = useMemo(() => {
    if (!group) return [{ key: "", items: list }];
    const m = new Map<string, DoseRow[]>();
    for (const d of list) { const k = clinicalDate(d.at); m.set(k, [...(m.get(k) ?? []), d]); }
    return [...m.entries()].map(([key, items]) => ({ key, items }));
  }, [list, group]);

  const open = ws.doses.find((d) => d.id === openId);
  const cmp = ws.doses.filter((d) => compare.includes(d.id)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const subOf = (d: DoseRow) => data.substances.find((s) => s.id === d.substance_id);

  return (
    <div>
      <PageHeader eyebrow="Diário farmacológico" title="Exposições" description="Doses registradas com horário exato, formulação, via, contexto, sintomas e efeitos. Nenhuma quantidade é sugerida."
        actions={<DoseDialog ws={ws} trigger={<Button><Plus />Registrar exposição</Button>} />} />
      <ErrorBlock error={error} />
      <div className="mb-4 grid gap-2 md:grid-cols-[1fr_200px_150px_150px_auto_auto]">
        <div className="relative"><Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" /><Input className="pl-8" placeholder="Buscar em substância, notas, sintomas, tags…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={sub} onChange={(e) => setSub(e.target.value)}><option value="">Todas as substâncias</option><option value="__none">Sem ficha vinculada</option>{ws.substances.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="De" />
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Até" />
        <Button variant={group ? "secondary" : "ghost"} onClick={() => setGroup(!group)}>Agrupar por dia</Button>
        <Button variant={archived ? "secondary" : "ghost"} onClick={() => setArchived(!archived)}><Archive />{archived ? "Arquivadas" : "Ativas"}</Button>
      </div>
      {cmp.length >= 2 && (
        <Section className="mb-4" title="Comparação de registros" actions={<Button size="sm" variant="ghost" onClick={() => setCompare([])}>Limpar</Button>}>
          <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
            <thead><tr className="eyebrow text-left"><th className="py-1">Campo</th>{cmp.map((d) => <th key={d.id}>{d.substance_name}</th>)}</tr></thead>
            <tbody>{([["Horário", (d: DoseRow) => fmtDateTime(d.at)], ["Intervalo desde o 1º", (d: DoseRow) => relativeMinutes(cmp[0]!.at, d.at)], ["Quantidade", (d: DoseRow) => d.is_unknown_dose ? "desconhecida" : `${d.amount} ${d.unit}${d.is_dose_estimate ? " (estimada)" : ""}`], ["Formulação", (d: DoseRow) => d.formulation || "—"], ["Via", (d: DoseRow) => d.route || "—"], ["Contexto", (d: DoseRow) => d.context || "—"], ["Sintomas", (d: DoseRow) => d.symptoms || "—"], ["Efeitos 0–100", (d: DoseRow) => ws.effects.filter((e) => e.dose_entry_id === d.id).map((e) => `${e.effect_name} ${e.intensity}`).join(", ") || "—"], ["Curva", (d: DoseRow) => curveUnavailableReason(doseRowToLog(d), subOf(d)) || "disponível"]] as Array<[string, (d: DoseRow) => string]>).map(([l, f]) => (
              <tr key={l} className="border-t border-border"><td className="py-1.5 pr-3 text-muted-foreground">{l}</td>{cmp.map((d) => <td key={d.id} className="pr-3">{f(d)}</td>)}</tr>
            ))}</tbody>
          </table></div>
          <p className="mt-2 text-xs text-muted-foreground">Proximidade temporal não implica relação causal. <Link to="/interacoes" className="text-primary hover:underline">Avaliar combinação no motor de interações →</Link></p>
        </Section>
      )}
      {isLoading ? <LoadingBlock /> : list.length === 0 ? <EmptyState title={ws.doses.length ? "Nenhum registro com esses filtros." : "Nenhuma exposição registrada."} description="Use o botão acima ou a Inteligência clínica para registrar a partir de texto livre." /> : (
        <div className="space-y-4">
          {groups.map((g) => (
            <div key={g.key || "all"}>
              {g.key && <p className="eyebrow mb-1.5">Dia {g.key.split("-").reverse().join("/")} · {g.items.length}</p>}
              <div className="card-lab divide-y divide-border">
                {g.items.map((d) => {
                  const nEff = ws.effects.filter((e) => e.dose_entry_id === d.id).length;
                  const reason = curveUnavailableReason(doseRowToLog(d), subOf(d));
                  return (
                    <div key={d.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                      <input type="checkbox" aria-label="Comparar" checked={compare.includes(d.id)} onChange={() => setCompare(compare.includes(d.id) ? compare.filter((x) => x !== d.id) : [...compare, d.id])} />
                      <div className="font-data w-28 shrink-0 text-xs text-muted-foreground">{fmtDateTime(d.at)}</div>
                      <button className="min-w-0 flex-1 text-left" onClick={() => setOpenId(d.id)}>
                        <p className="truncate font-medium hover:text-primary">{d.substance_name} <span className="font-data text-sm font-normal">{d.is_unknown_dose ? "· quantidade desconhecida" : `· ${d.amount} ${d.unit}`}</span></p>
                        <p className="truncate text-xs text-muted-foreground">{[d.formulation, d.route, d.context, d.symptoms].filter(Boolean).join(" · ") || "—"}</p>
                        {exposureMetadata(d.effective_dose,d.meal_context).cocaine && <p className="text-xs text-muted-foreground" data-testid="cocaine-exposure-summary">
                          {formatCocaineExposure(exposureMetadata(d.effective_dose,d.meal_context).cocaine!)}
                        </p>}
                        {exposureMetadata(d.effective_dose,d.meal_context).perceivedIntensity && <p className="text-xs text-muted-foreground">
                          Intensidade relatada: {INTENSITY_OPTIONS.find(x=>x.value===exposureMetadata(d.effective_dose,d.meal_context).perceivedIntensity)?.label ?? "Não informada"}.
                        </p>}
                      </button>
                      <div className="flex flex-wrap gap-1">
                        {d.is_dose_estimate && <Badge variant="outline">estimada</Badge>}
                        {!d.substance_id && <Badge variant="outline" className="border-sev-attention">sem ficha</Badge>}
                        {nEff > 0 && <Badge variant="secondary">{nEff} efeito(s)</Badge>}
                        {reason && <Badge variant="outline" title={reason} className="text-muted-foreground">sem curva</Badge>}
                        {d.source_system !== "norte" && <Badge variant="outline">{d.source_system}</Badge>}
                      </div>
                      <div className="flex gap-1">
                        <DoseDialog ws={ws} dose={d} trigger={<Button size="icon" variant="ghost" aria-label="Editar"><Pencil /></Button>} />
                        <Button size="icon" variant="ghost" aria-label={d.archived ? "Reativar" : "Arquivar"} onClick={() => mutate(() => updateRow("dose_entries", d.id, { archived: !d.archived, change_reason: d.archived ? "Reativada" : "Arquivada" })).catch((e) => toast.error(e.message))}>{d.archived ? <ArchiveRestore /> : <Archive />}</Button>
                        <ConfirmButton title="Excluir exposição?" description="A exclusão fica registrada na auditoria. Considere arquivar." variant="ghost" size="icon" onConfirm={async () => { try { await mutate(() => deleteRow("dose_entries", d.id)); toast.success("Excluída."); } catch (e) { toast.error((e as Error).message); } }}><Trash2 /></ConfirmButton>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
      {compare.length === 1 && <p className="mt-2 text-xs text-muted-foreground"><GitCompare className="inline size-3" /> Selecione mais um registro para comparar.</p>}

      <Sheet open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          {open && <>
            <SheetHeader><SheetTitle className="font-serif text-2xl">{open.substance_name}</SheetTitle></SheetHeader>
            <div className="space-y-4 px-4 pb-8">
              <KeyValue items={[
                ["Horário", `${fmtDateTime(open.at)} (${open.timezone || "fuso não registrado"})`], ["Quantidade", open.is_unknown_dose ? "desconhecida" : `${open.amount} ${open.unit}${open.is_dose_estimate ? " — estimada" : ""}`],
                ["Formulação / via", [open.formulation, open.route].filter(Boolean).join(" · ") || "—"], ["Contexto", open.context || "—"], ["Origem", `${open.information_origin}${open.source_label ? ` · ${open.source_label}` : ""}`],
                ["Sintomas", open.symptoms || "—"], ["Efeitos (texto)", open.effects || "—"], ["Tolerância", open.tolerance_context || "—"], ["Notas", open.notes || "—"],
                ["Curva", curveUnavailableReason(doseRowToLog(open), subOf(open)) || "Perfil compatível encontrado"],
                ...(open.alcohol_ethanol_grams != null ? [["Etanol", `${open.alcohol_pure_ethanol_ml?.toFixed(1) ?? "?"} mL ≈ ${open.alcohol_ethanol_grams.toFixed(1)} g (${open.alcohol_beverage_name})`] as [string, string]] : []),
                ...(open.legacy_id ? [["Origem do registro", `${open.source_system} · ${open.legacy_id}`] as [string, string]] : []),
              ]} />
              <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" asChild><Link to="/resposta-ao-tratamento" search={{tomada:open.id}}>Revisar resposta</Link></Button><DoseDialog ws={ws} dose={open} trigger={<Button size="sm"><Pencil />Editar / corrigir</Button>} />
                {open.substance_id && <Button size="sm" variant="outline" asChild><Link to="/substancias/$id" params={{ id: open.substance_id }}>Abrir ficha</Link></Button>}
                <Button size="sm" variant="outline" asChild><Link to="/curvas">Ver curvas</Link></Button></div>
              <EffectsEditor title="Efeitos observados nesta exposição" description="Resposta individual e relato do usuário — separados do perfil de referência."
                rows={ws.effects.filter((e) => e.dose_entry_id === open.id)} target={{ dose_entry_id: open.id, substance_id: open.substance_id }}
                defaultType="relato_usuario" allowedTypes={["relato_usuario", "resposta_individual"]} />
              <Section title="Histórico" actions={<History className="size-4 text-muted-foreground" />}><AuditTrail recordId={open.id} /></Section>
            </div>
          </>}
        </SheetContent>
      </Sheet>
    </div>
  );
}
