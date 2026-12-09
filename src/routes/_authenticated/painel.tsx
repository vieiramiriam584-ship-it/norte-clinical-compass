import { ClinicalDayHub } from "@/components/clinical/ClinicalDayHub";
import { TargetDashboard } from "@/components/curves/TargetDashboard";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmergencyBanner, EmptyState, LoadingBlock, PageHeader, QualityBadge, Section, SeverityBadge, Stat } from "@/components/kit";
import { AuditTrail } from "@/components/AuditTrail";
import { DoseDialog } from "@/components/doses/DoseDialog";
import { useApp } from "@/lib/db/use-app";
import { validateVitals } from "@/lib/engine/vitals";
import { EMERGENCY_SYMPTOMS, normalize, positionLabel } from "@/lib/domain";
import { fmtDateTime } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/painel")({
  head: () => ({ meta: [{ title: "Visão geral — Norte Clinical Sync" }, { name: "description", content: "Resumo dos registros, exposições, sinais vitais, interações e fichas." }] }),
  component: Dashboard,
});

function Dashboard() {
  const { ws, isLoading, patient } = useApp();
  if (isLoading) return <LoadingBlock />;
  const doses = [...ws.doses].filter((d) => !d.archived&&!d.demo&&Date.parse(d.at)<=Date.now()).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const vitals = [...ws.vitals].filter(v=>!v.demo&&Date.parse(v.at)<=Date.now()).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const reviewRules = ws.rules.filter((r) => !r.archived && (r.review_status === "rascunho" || r.review_status === "em_revisao"));
  const incomplete = ws.substances.filter((s) => !s.archived && !["completa", "atualizada"].includes(s.quality_status));
  const day = Date.now() - 48 * 3600_000;
  const recentEmergency = ws.symptoms.filter((s) => !s.negated && Date.parse(s.at) >= day && Date.parse(s.at)<=Date.now() && EMERGENCY_SYMPTOMS.some((e) => normalize(s.symptom).includes(normalize(e))));
  const vitalAlerts = vitals.filter((v) => Date.parse(v.at) >= day).flatMap((v) => validateVitals({ sys: v.sys, dia: v.dia, hr: v.hr, rr: v.rr, spo2: v.spo2, temperature: v.temperature, glucose: v.glucose }).review.map((r) => `${fmtDateTime(v.at)}: ${r}`));
  const unlinked = ws.doses.filter((d) => !d.substance_id && !d.archived).length;
  const empty = !ws.substances.length && !ws.doses.length && !ws.vitals.length;

  return (
    <div>
      <PageHeader eyebrow="Norte Clinical Sync" title="Visão geral" description="Seus registros farmacológicos e clínicos, conectados." actions={<DoseDialog ws={ws} trigger={<Button><Plus />Registrar exposição</Button>} />} />
      {empty && <div className="mb-4"><EmptyState title="Sua base ainda está vazia." description="Importe seus registros antigos (Base44, Norte, Piru) ou as fichas de referência com fontes para começar." action={<Button asChild><Link to="/configuracoes">Importar dados</Link></Button>} /></div>}
      {recentEmergency.length > 0 && <div className="mb-4"><EmergencyBanner items={[...recentEmergency.map((s) => `${fmtDateTime(s.at)}: ${s.symptom} relatado.`), "Se estiver acontecendo agora, procure atendimento de emergência (SAMU 192)."]} /></div>}
      {patient&&<ClinicalDayHub key={patient.id} ws={ws} patientId={patient.id}/>}
      {!patient&&<p className="mb-4 rounded-xl border p-4 text-sm">Selecione o perfil clínico em <Link to="/configuracoes" className="underline">Configurações</Link> para visualizar dados pessoais.</p>}
      <details className="my-4 rounded-xl border bg-card p-3"><summary className="cursor-pointer text-sm font-semibold">Inventário e qualidade da base farmacológica</summary>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Fichas farmacológicas" value={ws.substances.filter((s) => !s.archived).length} hint={`${incomplete.length} ficha(s) incompleta(s)`} />
        <Stat label="Exposições" value={doses.length} hint={unlinked ? `${unlinked} sem ficha` : undefined} tone={unlinked ? "warn" : "default"} />
        <Stat label="Sinais vitais" value={ws.vitals.length} hint={`${ws.orthostatics.length} série(s) ortostática(s)`} />
        <Stat label="Regras de interação" value={ws.rules.length} hint={`${reviewRules.length} em revisão`} tone={reviewRules.length ? "warn" : "default"} />
        <Stat label="Diário" value={ws.journal.length} hint={`${ws.symptoms.length} sintoma(s)`} />
        <Stat label="Fontes" value={ws.sources.length} />
      </div>
      </details>
      {vitalAlerts.length > 0 && <Section className="mt-4" title="Alertas das últimas 48 h"><ul className="list-disc space-y-0.5 pl-5 text-sm">{vitalAlerts.slice(0, 8).map((a) => <li key={a}>{a}</li>)}</ul></Section>}
      <details className="mt-4 rounded-xl border bg-card p-3"><summary className="cursor-pointer text-sm font-semibold">Explorar sistemas e alvos farmacológicos</summary><TargetDashboard/></details>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Section title="Últimas exposições" actions={<Button size="sm" variant="ghost" asChild><Link to="/exposicoes">Ver todas</Link></Button>}>
          {doses.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma.</p> : <ul className="divide-y divide-border">{doses.slice(0, 7).map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 py-1.5 text-sm"><span><span className="font-medium">{d.substance_name}</span> <span className="font-data text-xs">{d.is_unknown_dose ? "qtd. desconhecida" : `${d.amount} ${d.unit}`}</span></span><span className="font-data text-xs text-muted-foreground">{fmtDateTime(d.at)}</span></li>
          ))}</ul>}
        </Section>
        <Section title="Últimos sinais vitais" actions={<Button size="sm" variant="ghost" asChild><Link to="/sinais-vitais">Ver todos</Link></Button>}>
          {vitals.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum.</p> : <ul className="divide-y divide-border">{vitals.slice(0, 7).map((v) => (
            <li key={v.id} className="flex items-center justify-between gap-2 py-1.5 text-sm"><span className="font-data">{[v.sys != null && `PA ${v.sys}/${v.dia}`, v.hr != null && `FC ${v.hr}`, v.spo2 != null && `SpO₂ ${v.spo2}%`].filter(Boolean).join(" · ") || "—"} <span className="font-sans text-xs text-muted-foreground">{positionLabel(v.position)}</span></span><span className="font-data text-xs text-muted-foreground">{fmtDateTime(v.at)}</span></li>
          ))}</ul>}
        </Section>
        <Section title="Interações em revisão" actions={<Button size="sm" variant="ghost" asChild><Link to="/interacoes">Abrir</Link></Button>}>
          {reviewRules.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma regra pendente.</p> : <ul className="space-y-1">{reviewRules.slice(0, 8).map((r) => <li key={r.id} className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{r.title || r.with_label}</span><SeverityBadge severity={r.severity} /></li>)}</ul>}
        </Section>
        <Section title="Fichas a completar" actions={<Button size="sm" variant="ghost" asChild><Link to="/substancias">Abrir</Link></Button>}>
          {incomplete.length === 0 ? <p className="text-sm text-muted-foreground">Todas as fichas estão completas ou atualizadas.</p> : <ul className="space-y-1">{incomplete.slice(0, 8).map((s) => {
            const missing = [!ws.curves.some((c) => c.substance_id === s.id) && "curva", !ws.sources.some((c) => c.substance_id === s.id) && "fontes", !ws.effects.some((c) => c.substance_id === s.id && !c.dose_entry_id) && "efeitos"].filter(Boolean);
            return <li key={s.id} className="flex items-center justify-between gap-2 text-sm"><Link to="/substancias/$id" params={{ id: s.id }} className="truncate hover:text-primary">{s.name}</Link><span className="flex items-center gap-1">{missing.map((m) => <Badge key={String(m)} variant="outline" className="text-[10px]">sem {m}</Badge>)}<QualityBadge status={s.quality_status} /></span></li>;
          })}</ul>}
        </Section>
      </div>
      <Section className="mt-4" title="Atividade recente"><AuditTrail limit={12} /></Section>
    </div>
  );
}
