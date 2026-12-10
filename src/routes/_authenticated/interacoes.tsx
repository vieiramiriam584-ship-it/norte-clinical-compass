import { PotentialSummary } from "@/components/curves/EffectAtlas";
import { effectsAt } from "@/lib/engine/effect-atlas";
import { buildPdModels } from "@/lib/engine/curves";
import { CurvesPage } from "./curvas";
import { PatientAnalysisGate } from "@/components/patients/PatientAnalysisGate";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Pencil, Play, Plus, Save, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmButton, Disclaimer, EmptyState, LoadingBlock, PageHeader, Section, SeverityBadge } from "@/components/kit";
import { RowDialog } from "@/components/forms";
import { RULE_SPECS } from "@/components/interactions/rule-specs";
import { InteractionOverview } from "@/components/interactions/InteractionOverview";
import { AssessmentView } from "@/components/interactions/AssessmentView";
import { ToleranceAlertsPanel } from "@/components/patients/ToleranceAlertsPanel";
import { useApp } from "@/lib/db/use-app";
import { deleteRow, insertRow, useMutate, type RuleRow, type Workspace } from "@/lib/db/workspace";
import { assessCombination, ENGINE_VERSION, type AssessmentInput, type AssessmentResult } from "@/lib/engine/interactions";
import { exposureVisibility } from "@/lib/engine/exposure-visibility";
import { EVIDENCE_QUALITY, INTERACTION_TYPES, normalize, REVIEW_STATUS, SEVERITIES } from "@/lib/domain";
import { fmtDateTime, fromLocalInput, toLocalInput } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/interacoes")({
  head: () => ({ meta: [{ title: "Interações — Norte Clinical Sync" }, { name: "description", content: "Motor contextual de interações farmacológicas com regras editáveis e rastreáveis." }] }),
  component: InteractionsPage,
});



function InteractionsPage() {
  const { ws, patient, isLoading, error, refetch } = useApp();
  if (error) return <div role="alert">{error.message} <Button onClick={()=>void refetch()}>Tentar novamente</Button></div>;
  if (isLoading) return <LoadingBlock />;
  return (
    <div>
      <PageHeader eyebrow="Motor contextual" title="Interações" description="Avalie combinações reais ou hipotéticas considerando horários, exposição residual, efeitos 0–100, tolerância, perfil clínico, sinais vitais e sintomas." />
      <Disclaimer>Ferramenta informativa de documentação e pesquisa — não prescreve nem substitui avaliação profissional. A gravidade só é atribuída a partir de regras com evidência cadastrada.</Disclaimer>
      <Tabs defaultValue={patient ? "momento" : "regras"} className="mt-4">
        <TabsList className="mb-4 flex h-auto flex-wrap"><TabsTrigger value="momento">Interações no momento</TabsTrigger><TabsTrigger value="curvas">Gráfico de doses</TabsTrigger><TabsTrigger value="avaliar">Avaliar combinação</TabsTrigger><TabsTrigger value="regras">Catálogo ({ws.rules.filter(r=>!r.archived).length})</TabsTrigger><TabsTrigger value="salvas">Avaliações salvas ({ws.assessments.length})</TabsTrigger></TabsList>
        <TabsContent value="momento"><PatientAnalysisGate area="Interações no momento"><MomentInteractions /></PatientAnalysisGate></TabsContent>
        <TabsContent value="curvas"><PatientAnalysisGate area="Gráficos"><CurvesPage/></PatientAnalysisGate></TabsContent>
        <TabsContent value="avaliar"><PatientAnalysisGate area="Avaliar combinação"><Assess ws={ws} /></PatientAnalysisGate></TabsContent>
        <TabsContent value="regras"><Rules ws={ws} /></TabsContent>
        <TabsContent value="salvas"><Saved ws={ws} /></TabsContent>
      </Tabs>
    </div>
  );
}

function MomentInteractions() {
  const { ws, data, patient } = useApp();
  const [liveTime, setLiveTime] = useState(() => Date.now());
  const [fixedTime, setFixedTime] = useState<number | null>(null);
  const [hours, setHours] = useState(24);
  useEffect(() => {
    if (fixedTime !== null) return;
    setLiveTime(Date.now());
    const timer = window.setInterval(() => setLiveTime(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, [fixedTime]);
  const instant = fixedTime ?? liveTime;
  const result = useMemo(() => {
    const substances = new Map(data.substances.map(s => [s.id, s]));
    const doseIds = data.logs.filter(log => {
      const at = Date.parse(log.at);
      if (log.demo || !Number.isFinite(at) || at > instant) return false;
      if (at >= instant - hours * 3600000) return true;
      const state = exposureVisibility(log, substances.get(log.substanceId ?? ""), instant).state;
      return state === "current" || state === "residual";
    }).map(log => log.id);
    return assessCombination(ws, data, { doseIds, referenceTime: instant });
  }, [ws, data, instant, hours]);
  return <>
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-xs">Instante de leitura<Input type="datetime-local" value={toLocalInput(new Date(instant).toISOString())} onChange={e => {
        if (e.target.value) {
          const value = Date.parse(fromLocalInput(e.target.value));
          if (Number.isFinite(value)) setFixedTime(value);
        }
      }}/></label>
      <Button variant="outline" onClick={() => setFixedTime(instant - 30 * 60000)}>−30 min</Button>
      <Button variant="outline" onClick={() => setFixedTime(instant + 30 * 60000)}>+30 min</Button>
      <Button variant={fixedTime === null ? "default" : "outline"} onClick={() => {setLiveTime(Date.now()); setFixedTime(null);}}>Agora</Button>
      <label className="text-xs">Histórico de tomadas<select className="block h-9 rounded border bg-card px-2" value={hours} onChange={e => setHours(Number(e.target.value))}>{[6,12,24,48,72].map(h => <option key={h} value={h}>{h} h</option>)}</select></label>
    </div>
    <p className="mt-2 text-xs text-muted-foreground">{result.participants.length} tomadas consideradas. Inclui tomadas anteriores ao período quando o modelo ainda indica exposição atual ou residual.</p>
    <InteractionOverview result={result} patientId={patient?.id} assessments={ws.assessments} rules={ws.rules}/>
  </>;
}

function Assess({ ws }: { ws: Workspace }) {
  const { data, patient } = useApp();
  const mutate = useMutate();
  const [doseIds, setDoseIds] = useState<string[]>([]);
  const [hyp, setHyp] = useState<NonNullable<AssessmentInput["hypothetical"]>>([]);
  const [ref, setRef] = useState("");
  const [res, setRes] = useState<AssessmentResult | null>(null);
  const [days, setDays] = useState(3);
  const [historical, setHistorical] = useState(false);
  const referenceMs = ref ? Date.parse(ref) : Date.now();
  const currentIds = ws.doses.filter(d=>!d.archived&&d.substance_id).filter(d=>{
    const log=data.logs.find(l=>l.id===d.id);
    const sub=data.substances.find(s=>s.id===log?.substanceId);
    const phase=log?exposureVisibility(log,sub,referenceMs).state:"history";
    return phase==="current"||phase==="uncertain"||phase==="residual";
  }).map(d=>d.id);
  // Atualiza a avaliação do contexto real quando doses ou conhecimento clínico mudarem,
  // sem sobrescrever uma seleção hipotética apenas por uma nova renderização.
  const currentRevisionKey=ws.doses.filter(d=>!d.archived).map(d=>d.id+":"+d.updated_at).join("|")+"#"+
    ws.rules.filter(r=>!r.archived).map(r=>r.id+":"+r.updated_at).join("|");
  useEffect(()=>{
    if(ref)return;
    const now=Date.now();
    const active=ws.doses.filter(d=>!d.archived&&d.substance_id).filter(d=>{
      const log=data.logs.find(l=>l.id===d.id);
      const sub=data.substances.find(s=>s.id===log?.substanceId);
      const state=log?exposureVisibility(log,sub,now).state:"history";
      return state==="current"||state==="uncertain"||state==="residual";
    }).map(d=>d.id);
    if(new Set(active.map(id=>ws.doses.find(d=>d.id===id)?.substance_id)).size<2)return;
    try{setDoseIds(active);setRes(assessCombination(ws,data,{doseIds:active,referenceTime:now}));}
    catch{/* avaliação manual permanece disponível */}
  },[currentRevisionKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const recent = ws.doses.filter(d=>!d.archived&&d.substance_id&&Date.parse(d.at)<=referenceMs&&
    (historical ? referenceMs-Date.parse(d.at)<=days*86400_000 : currentIds.includes(d.id)))
    .sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  const evaluateCurrent = () => {
    if(currentIds.length<2){toast.error("Menos de duas exposições atuais ou residuais disponíveis para esta avaliação.");return;}
    setDoseIds(currentIds);
    try{setRes(assessCombination(ws,data,{doseIds:currentIds,referenceTime:referenceMs}));}
    catch(e){toast.error((e as Error).message)}
  };
  const run = () => {
    if (doseIds.length + hyp.length < 2) { toast.error("Selecione pelo menos duas exposições (reais ou hipotéticas)."); return; }
    try { setRes(assessCombination(ws, data, { doseIds, hypothetical: hyp, referenceTime: ref ? Date.parse(ref) : undefined })); } catch (e) { toast.error((e as Error).message); }
  };
  const save = async () => {
    if (!res) return;
    try {
      await mutate(() => insertRow("interaction_assessments", {
        title: res.participants.map((p) => p.substance.name).join(" + "), assessed_at: new Date().toISOString(), reference_time: new Date(res.referenceTime).toISOString(),
        dose_entry_ids: doseIds, substance_ids: [...new Set(res.participants.map((p) => p.substance.id))], max_severity: res.maxSeverity,
        findings: JSON.parse(JSON.stringify({ pairs: res.pairs, groups: res.groups, potentialRisks: res.potentialRisks, observed: res.observed, nonNeutralization: res.nonNeutralization, emergency: res.emergency, limitations: res.limitations, contextFactors: res.contextFactors })),
        snapshot: JSON.parse(JSON.stringify({ patient_id: patient?.id, hypothetical: hyp, participants: res.participants.map((p) => ({ name: p.substance.name, at: p.log.at, dose: p.doseText, phase: p.phase, residual: p.residual })) })),
        engine_version: ENGINE_VERSION, status: "em_revisao",
      }));
      toast.success("Avaliação salva na linha do tempo.");
    } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Exposições registradas" actions={<div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={historical} onChange={e=>{setHistorical(e.target.checked);setDoseIds([]);setRes(null)}}/>Histórico</label>
          {historical&&<select className="h-8 rounded border border-input bg-card px-2 text-xs" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[1,3,7,30,365].map(d=><option key={d} value={d}>últimos {d} d</option>)}</select>}
        </div>}>
          {recent.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma exposição vinculada a ficha no período.</p> : (
            <ul className="max-h-72 space-y-1 overflow-y-auto">{recent.map((d) => (
              <li key={d.id}><label className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-muted">
                <input type="checkbox" checked={doseIds.includes(d.id)} onChange={() => setDoseIds(doseIds.includes(d.id) ? doseIds.filter((x) => x !== d.id) : [...doseIds, d.id])} />
                <span className="font-data w-28 text-xs text-muted-foreground">{fmtDateTime(d.at)}</span><span className="font-medium">{d.substance_name}</span><span className="text-xs">{d.is_unknown_dose ? "qtd. desconhecida" : `${d.amount} ${d.unit}`} · {d.route}</span>
              </label></li>
            ))}</ul>
          )}
        </Section>
        <Section title="Exposições hipotéticas" description="Para avaliar antes de registrar; não são salvas no diário."
          actions={<Button size="sm" variant="outline" onClick={() => setHyp([...hyp, { substanceId: ws.substances[0]?.id ?? "", at: new Date().toISOString(), amount: "", unit: "mg", route: "Oral", formulation: "" }])}><Plus />Adicionar</Button>}>
          {hyp.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma.</p> : hyp.map((h, i) => (
            <div key={i} className="mb-2 grid grid-cols-2 gap-1.5 rounded border border-border p-2 sm:grid-cols-[1.4fr_1.4fr_0.7fr_0.7fr_auto]">
              <select className="h-8 rounded border border-input bg-card px-1 text-xs" value={h.substanceId} onChange={(e) => setHyp(hyp.map((x, j) => (j === i ? { ...x, substanceId: e.target.value } : x)))}>{ws.substances.filter((s) => !s.archived).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              <Input type="datetime-local" className="h-8 text-xs" value={toLocalInput(h.at)} onChange={(e) => e.target.value && setHyp(hyp.map((x, j) => (j === i ? { ...x, at: fromLocalInput(e.target.value) } : x)))} />
              <Input className="h-8 text-xs" placeholder="qtd." value={h.amount} onChange={(e) => setHyp(hyp.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
              <Input className="h-8 text-xs" placeholder="unid." value={h.unit} onChange={(e) => setHyp(hyp.map((x, j) => (j === i ? { ...x, unit: e.target.value } : x)))} />
              <Button size="icon" variant="ghost" className="h-8" onClick={() => setHyp(hyp.filter((_, j) => j !== i))}><Trash2 /></Button>
              <Input className="col-span-2 h-8 text-xs sm:col-span-2" placeholder="via" value={h.route} onChange={(e) => setHyp(hyp.map((x, j) => (j === i ? { ...x, route: e.target.value } : x)))} />
              <Input className="col-span-2 h-8 text-xs sm:col-span-3" placeholder="formulação (para curva)" value={h.formulation} onChange={(e) => setHyp(hyp.map((x, j) => (j === i ? { ...x, formulation: e.target.value } : x)))} />
            </div>
          ))}
        </Section>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div><p className="eyebrow mb-1">Momento de referência</p><Input type="datetime-local" className="w-56" value={ref} onChange={(e) => setRef(e.target.value)} /></div>
        <Button onClick={evaluateCurrent}><Play />Atualizar análise do contexto atual</Button>
        <Button variant="secondary" onClick={run}>Avaliar seleção</Button>
        {res && <Button variant="outline" onClick={save}><Save />Salvar avaliação</Button>}
        <span className="text-xs text-muted-foreground">O modo padrão lista apenas recentes/residuais, sem descartar riscos farmacológicos por ausência de curva. O histórico é opcional.</span>
      </div>
      {res && <><PotentialSummary time={res.referenceTime} items={effectsAt(buildPdModels(ws,data,res.participants.filter(p=>!p.hypothetical).map(p=>p.log.id)).models,ws,res.referenceTime)}/><AssessmentView res={res} /></>}
      {res && patient && <ToleranceAlertsPanel patientId={patient.id} reference={res.referenceTime}
        exposures={res.participants.map(p=>({id:p.log.id,at:p.log.at,substanceId:p.substance.id,name:p.substance.name,amount:p.log.amount,unit:p.log.unit,route:p.log.route}))}/> }
    </div>
  );
}

function Participants({ rule, ws }: { rule: RuleRow; ws: Workspace }) {
  const mutate = useMutate();
  const parts = ws.participants.filter((p) => p.rule_id === rule.id).sort((a, b) => a.position - b.position);
  const [sub, setSub] = useState("");
  const [cls, setCls] = useState("");
  const add = async (kind: "substance" | "class") => {
    const s = ws.substances.find((x) => x.id === sub);
    const value = kind === "substance" ? s?.name ?? "" : cls.trim();
    if (!value) return;
    try { await mutate(() => insertRow("interaction_participants", { rule_id: rule.id, kind, value, substance_id: kind === "substance" ? sub : null, position: parts.length })); setCls(""); } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <div className="mt-2 rounded-md bg-muted/50 p-2">
      <p className="eyebrow mb-1">Participantes ({parts.length})</p>
      <div className="flex flex-wrap gap-1">{parts.map((p) => (
        <Badge key={p.id} variant={p.kind === "substance" ? "default" : "outline"} className="gap-1">{p.kind === "class" ? "classe: " : ""}{p.value}
          <button aria-label="Remover" onClick={() => mutate(() => deleteRow("interaction_participants", p.id)).catch((e) => toast.error(e.message))}>×</button></Badge>
      ))}</div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <select className="h-8 rounded border border-input bg-card px-1 text-xs" value={sub} onChange={(e) => setSub(e.target.value)}><option value="">Substância…</option>{ws.substances.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <Button size="sm" variant="outline" onClick={() => add("substance")}>+ substância</Button>
        <Input className="h-8 w-40 text-xs" placeholder="classe" value={cls} onChange={(e) => setCls(e.target.value)} />
        <Button size="sm" variant="outline" onClick={() => add("class")}>+ classe</Button>
      </div>
      {parts.length < 2 && !rule.owner_substance_id && <p className="mt-1 text-xs text-sev-moderate">A regra precisa de pelo menos dois participantes para ser usada pelo motor.</p>}
      {parts.length >= 3 && <p className="mt-1 text-xs">Regra de grupo: só se aplica quando todos os participantes estão presentes.</p>}
    </div>
  );
}

function Rules({ ws }: { ws: Workspace }) {
  const mutate = useMutate();
  const [q, setQ] = useState("");
  const [sev, setSev] = useState("");
  const [rev, setRev] = useState("");
  const nameOf = (id: string | null) => ws.substances.find((s) => s.id === id)?.name ?? "";
  const list = useMemo(() => ws.rules.filter((r) => !r.archived && (!sev || r.severity === sev) && (!rev || r.review_status === rev))
    .filter((r) => { const parts = ws.participants.filter((p) => p.rule_id === r.id).map((p) => p.value).join(" "); return !q || normalize(`${r.title} ${r.with_label} ${r.mechanism} ${r.type} ${parts} ${nameOf(r.owner_substance_id)}`).includes(normalize(q)); }),
  [ws, q, sev, rev]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1"><Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" /><Input className="pl-8" placeholder="Buscar regras" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={sev} onChange={(e) => setSev(e.target.value)}><option value="">Toda gravidade</option>{SEVERITIES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
        <select className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={rev} onChange={(e) => setRev(e.target.value)}><option value="">Todo status</option>{REVIEW_STATUS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
        <RowDialog table="interaction_rules" title="Nova regra de interação" specs={RULE_SPECS} defaults={{ severity: "evidencia_insuficiente", review_status: "rascunho", type: "Farmacodinâmica", evidence_quality: "não identificada" }}
          validate={(v) => (v["title"] || v["with_label"] ? [] : ["Informe um título."])} trigger={<Button><Plus />Adicionar interação</Button>} />
      </div>
      {list.length === 0 ? <EmptyState title="Nenhuma regra." description="Ausência de regra não significa ausência de interação." /> : list.map((r) => {
        const parts = ws.participants.filter((p) => p.rule_id === r.id).map((p) => p.value);
        return (
          <div key={r.id} className="card-lab p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><p className="font-serif text-lg font-semibold">{r.title || (parts.length >= 2 ? parts.join(" + ") : `${nameOf(r.owner_substance_id)} + ${r.with_label}`)}</p>
                <p className="text-xs text-muted-foreground">{[r.type, ...r.interaction_types].filter(Boolean).join(" · ")} · {REVIEW_STATUS.find((s) => s.value === r.review_status)?.label}{r.reviewed_at ? ` em ${new Date(r.reviewed_at).toLocaleDateString("pt-BR")}` : ""}{r.legacy_id ? ` · origem ${r.source_system}` : ""}</p></div>
              <div className="flex items-center gap-1"><SeverityBadge severity={r.severity} />
                <RowDialog table="interaction_rules" title="Editar regra" specs={RULE_SPECS} row={r as never} reasonField trigger={<Button size="sm" variant="outline"><Pencil />Editar interação</Button>} />
                <ConfirmButton variant="ghost" size="icon" title="Excluir regra?" onConfirm={async () => { try { await mutate(() => deleteRow("interaction_rules", r.id)); } catch (e) { toast.error((e as Error).message); } }}><Trash2 /></ConfirmButton></div>
            </div>
            {r.mechanism && <p className="mt-1 text-sm">{r.mechanism}</p>}
            {r.non_neutralization_note && <p className="mt-1 text-sm"><strong>Não neutralização:</strong> {r.non_neutralization_note}</p>}
            <p className="mt-1 text-xs text-muted-foreground">{r.source ? `Fonte: ${r.source}` : <span className="text-sev-moderate">Sem fonte registrada</span>}</p>
            <Participants rule={r} ws={ws} />
          </div>
        );
      })}
    </div>
  );
}

function Saved({ ws }: { ws: Workspace }) {
  const mutate = useMutate();
  const list = [...ws.assessments].sort((a, b) => Date.parse(b.assessed_at) - Date.parse(a.assessed_at));
  if (!list.length) return <EmptyState title="Nenhuma avaliação salva." />;
  return (
    <div className="space-y-2">{list.map((a) => {
      const f = (a.findings ?? {}) as { potentialRisks?: string[]; nonNeutralization?: string[]; observed?: string[] };
      return (
        <div key={a.id} className="card-lab p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{a.title}</p><div className="flex items-center gap-1"><SeverityBadge severity={a.max_severity} /><Badge variant="outline">{a.status}</Badge>
            <ConfirmButton variant="ghost" size="icon" title="Excluir avaliação?" onConfirm={async () => { try { await mutate(() => deleteRow("interaction_assessments", a.id)); } catch (e) { toast.error((e as Error).message); } }}><Trash2 /></ConfirmButton></div></div>
          <p className="font-data text-xs text-muted-foreground">avaliada {fmtDateTime(a.assessed_at)} · referência {fmtDateTime(a.reference_time)} · {a.engine_version}</p>
          {f.potentialRisks?.length ? <ul className="mt-1 list-disc pl-5 text-sm">{f.potentialRisks.slice(0, 5).map((x) => <li key={x}>{x}</li>)}</ul> : null}
          {f.nonNeutralization?.length ? <p className="mt-1 text-xs">{f.nonNeutralization.join(" ")}</p> : null}
        </div>
      );
    })}</div>
  );
}

