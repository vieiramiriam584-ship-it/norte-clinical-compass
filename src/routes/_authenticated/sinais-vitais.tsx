import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmButton, EmergencyBanner, EmptyState, Field, ListInput, LoadingBlock, PageHeader, Section } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { deleteRow, insertRow, insertRows, updateRow, useMutate, type OrthostaticRow, type VitalRow, type Workspace } from "@/lib/db/workspace";
import { compareOrthostatic, exposuresBefore, validateVitals, type VitalInput } from "@/lib/engine/vitals";
import { DATA_NATURES, EMERGENCY_SYMPTOMS, normalize, POSITIONS, positionLabel } from "@/lib/domain";
import { fmtDateTime, fromLocalInput, toLocalInput } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/sinais-vitais")({
  head: () => ({ meta: [{ title: "Sinais vitais — Norte Clinical Sync" }, { name: "description", content: "Pressão, frequência cardíaca, saturação, temperatura e medições ortostáticas relacionadas às exposições." }] }),
  component: VitalsPage,
});

const NUMS: Array<[keyof VitalInput, string, string]> = [["sys", "PA sistólica", "mmHg"], ["dia", "PA diastólica", "mmHg"], ["hr", "FC", "bpm"], ["rr", "FR", "irpm"], ["spo2", "SpO₂", "%"], ["temperature", "Temperatura", "°C"], ["glucose", "Glicemia", "mg/dL"]];
const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));

function VitalDialog({ vital, trigger, preset }: { vital?: VitalRow; trigger: ReactNode; preset?: Partial<VitalRow> }) {
  const mutate = useMutate();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState<Partial<VitalRow>>({});
  const [reason, setReason] = useState("");
  useEffect(() => { if (open) { setV(vital ? { ...vital } : { at: new Date().toISOString(), position: "nao_informado", data_nature: "medido", symptoms: [], ...preset }); setReason(""); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const input: VitalInput = { sys: v.sys ?? null, dia: v.dia ?? null, hr: v.hr ?? null, rr: v.rr ?? null, spo2: v.spo2 ?? null, temperature: v.temperature ?? null, glucose: v.glucose ?? null };
  const { errors, review } = validateVitals(input);
  const emergency = (v.symptoms ?? []).filter((s) => EMERGENCY_SYMPTOMS.some((e) => normalize(s).includes(normalize(e))));
  const save = async () => {
    if (errors.length) { toast.error(errors.join(" ")); return; }
    const payload: Partial<VitalRow> = { ...v };
    for (const k of ["id", "user_id", "created_at", "updated_at"] as const) delete payload[k];
    if (vital) payload.change_reason = reason || null;
    try {
      await mutate(async () => {
        const saved = vital ? await updateRow("vital_signs", vital.id, payload) : await insertRow("vital_signs", payload as never);
        if (!vital && (v.symptoms ?? []).length) await insertRows("symptom_records", (v.symptoms ?? []).map((s) => ({ symptom: s, at: saved.at, vital_sign_id: saved.id, data_nature: "relatado", certainty: "confirmado", category: "" })));
      });
      toast.success("Medição salva."); setOpen(false);
    } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle className="font-serif text-xl">{vital ? "Editar medição" : "Nova medição"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Data e horário exatos"><Input type="datetime-local" value={toLocalInput(v.at)} onChange={(e) => e.target.value && setV({ ...v, at: fromLocalInput(e.target.value) })} /></Field>
          <Field label="Posição corporal"><select className="h-9 w-full rounded-md border border-input bg-card px-2 text-sm" value={v.position ?? "nao_informado"} onChange={(e) => setV({ ...v, position: e.target.value })}>{POSITIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></Field>
          {NUMS.map(([k, l, u]) => <Field key={k} label={`${l} (${u})`}><Input inputMode="decimal" value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: num(e.target.value) })} /></Field>)}
          <Field label="Braço"><Input value={v.arm ?? ""} onChange={(e) => setV({ ...v, arm: e.target.value })} placeholder="esquerdo / direito" /></Field>
          <Field label="Método / aparelho"><Input value={v.method ?? ""} onChange={(e) => setV({ ...v, method: e.target.value })} /></Field>
          <Field label="Natureza do dado"><select className="h-9 w-full rounded-md border border-input bg-card px-2 text-sm" value={v.data_nature ?? "medido"} onChange={(e) => setV({ ...v, data_nature: e.target.value })}>{DATA_NATURES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select></Field>
          <Field label="Sintomas no momento"><ListInput value={v.symptoms ?? []} onChange={(s) => setV({ ...v, symptoms: s })} placeholder="ex.: tontura" /></Field>
          <Field label="Observações" className="sm:col-span-2"><Textarea rows={2} value={v.notes ?? ""} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
          {vital && <Field label="Motivo da correção" className="sm:col-span-2"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
        </div>
        {errors.length > 0 && <ul className="text-sm text-destructive">{errors.map((e) => <li key={e}>• {e}</li>)}</ul>}
        {review.length > 0 && <ul className="rounded-md bg-warning/30 p-2 text-sm text-warning-foreground">{review.map((e) => <li key={e}>• {e}</li>)}</ul>}
        {emergency.length > 0 && <EmergencyBanner items={[`Sintomas relatados: ${emergency.join(", ")}.`, "Se presentes agora, procure atendimento de emergência (SAMU 192)."]} />}
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button><Button onClick={save} disabled={errors.length > 0}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function VitalsPage() {
  const { ws, isLoading } = useApp();
  const mutate = useMutate();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sub, setSub] = useState("");
  const [onlySymptoms, setOnlySymptoms] = useState(false);
  const [pos, setPos] = useState("");

  const vitals = useMemo(() => ws.vitals
    .filter((v) => !from || v.at >= new Date(from).toISOString())
    .filter((v) => !to || v.at <= new Date(to + "T23:59:59").toISOString())
    .filter((v) => !onlySymptoms || v.symptoms.length > 0)
    .filter((v) => !pos || v.position === pos)
    .filter((v) => !sub || exposuresBefore(v, ws.doses, 24).some((x) => x.dose.substance_id === sub))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at)), [ws, from, to, onlySymptoms, pos, sub]);
  const chartDoses = ws.doses.filter((d) => !d.archived && (!sub || d.substance_id === sub) && vitals.length && Date.parse(d.at) >= Date.parse(vitals[0]!.at) - 6 * 3600_000 && Date.parse(d.at) <= Date.parse(vitals[vitals.length - 1]!.at));
  const pts = vitals.map((v) => ({ t: Date.parse(v.at), sys: v.sys, dia: v.dia, hr: v.hr, rr: v.rr, spo2: v.spo2, temperature: v.temperature }));
  const chart = (title: string, lines: Array<[string, string, string]>, unit: string, domain?: [number, number]) => (
    pts.some((p) => lines.some(([k]) => p[k as keyof typeof p] != null)) ? (
      <Section title={title} className="min-w-0"><div className="h-52"><ResponsiveContainer>
        <LineChart data={pts} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(t) => new Date(t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} tick={{ fontSize: 10 }} minTickGap={30} />
          <YAxis tick={{ fontSize: 10 }} unit={unit} domain={domain ?? ["auto", "auto"]} width={52} />
          <Tooltip labelFormatter={(l) => fmtDateTime(new Date(Number(l)).toISOString())} />
          {lines.map(([k, n, c], i) => <Line key={k} dataKey={k} name={n} stroke={c} strokeDasharray={i ? "4 2" : undefined} connectNulls dot={{ r: 2.5 }} isAnimationActive={false} />)}
          {chartDoses.map((d) => <ReferenceLine key={d.id} x={Date.parse(d.at)} stroke="var(--foreground)" strokeOpacity={0.4} strokeDasharray="2 3" label={{ value: d.substance_name.slice(0, 10), position: "insideTopLeft", fontSize: 9 }} />)}
          <Legend wrapperStyle={{ fontSize: 11 }} />
        </LineChart>
      </ResponsiveContainer></div></Section>
    ) : null
  );

  if (isLoading) return <LoadingBlock />;
  return (
    <div>
      <PageHeader eyebrow="Monitoramento" title="Sinais vitais" description="Medições em qualquer horário, relacionadas temporalmente às exposições. Associações temporais não indicam causalidade e nenhum diagnóstico é atribuído."
        actions={<VitalDialog trigger={<Button><Plus />Nova medição</Button>} />} />
      <Tabs defaultValue="registros">
        <TabsList className="mb-4"><TabsTrigger value="registros">Registros e gráficos</TabsTrigger><TabsTrigger value="ortostatica">Medição ortostática</TabsTrigger></TabsList>
        <TabsContent value="registros">
          <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="De" />
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Até" />
            <select className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={sub} onChange={(e) => setSub(e.target.value)}><option value="">Qualquer exposição</option>{ws.substances.map((s) => <option key={s.id} value={s.id}>Após {s.name} (24 h)</option>)}</select>
            <select className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={pos} onChange={(e) => setPos(e.target.value)}><option value="">Todas as posições</option>{POSITIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlySymptoms} onChange={(e) => setOnlySymptoms(e.target.checked)} />Somente com sintomas</label>
          </div>
          {vitals.length === 0 ? <EmptyState title={ws.vitals.length ? "Nenhuma medição com esses filtros." : "Nenhuma medição registrada."} /> : <>
            <div className="grid gap-4 lg:grid-cols-2">
              {chart("Pressão arterial", [["sys", "PAS", "var(--vital-bp)"], ["dia", "PAD", "var(--vital-bp)"]], "")}
              {chart("Frequência cardíaca", [["hr", "FC (bpm)", "var(--vital-hr)"]], "")}
              {chart("Frequência respiratória", [["rr", "FR (irpm)", "var(--vital-rr)"]], "")}
              {chart("Saturação de O₂", [["spo2", "SpO₂ (%)", "var(--vital-spo2)"]], "", [80, 100])}
              {chart("Temperatura", [["temperature", "°C", "var(--vital-temp)"]], "")}
            </div>
            <Section className="mt-4" title="Medições" description="Cada medição mostra as exposições registradas nas 12 h anteriores.">
              <div className="divide-y divide-border">
                {[...vitals].reverse().map((v) => {
                  const before = exposuresBefore(v, ws.doses, 12);
                  return (
                    <div key={v.id} className="flex flex-wrap items-start gap-3 py-2.5">
                      <div className="font-data w-32 shrink-0 text-xs text-muted-foreground">{fmtDateTime(v.at)}</div>
                      <div className="min-w-0 flex-1">
                        <p className="font-data text-sm">{[v.sys != null && `PA ${v.sys}/${v.dia}`, v.hr != null && `FC ${v.hr}`, v.rr != null && `FR ${v.rr}`, v.spo2 != null && `SpO₂ ${v.spo2}%`, v.temperature != null && `${v.temperature} °C`, v.glucose != null && `Glic ${v.glucose}`].filter(Boolean).join(" · ")}</p>
                        <p className="text-xs text-muted-foreground">{positionLabel(v.position)}{v.symptoms.length ? ` · sintomas: ${v.symptoms.join(", ")}` : ""}{v.notes ? ` · ${v.notes}` : ""}</p>
                        {before.length > 0 && <p className="mt-0.5 text-xs">Antes: {before.slice(0, 4).map((b) => `${b.dose.substance_name} (${Math.floor(b.minutes / 60)}h${String(b.minutes % 60).padStart(2, "0")} antes)`).join("; ")}</p>}
                      </div>
                      <div className="flex gap-1">{v.orthostatic_id && <Badge variant="outline">ortostática</Badge>}{v.source_system !== "norte" && <Badge variant="outline">{v.source_system}</Badge>}
                        <VitalDialog vital={v} trigger={<Button size="icon" variant="ghost" aria-label="Editar"><Pencil /></Button>} />
                        <ConfirmButton variant="ghost" size="icon" title="Excluir medição?" onConfirm={async () => { try { await mutate(() => deleteRow("vital_signs", v.id)); } catch (e) { toast.error((e as Error).message); } }}><Trash2 /></ConfirmButton></div>
                    </div>
                  );
                })}
              </div>
            </Section>
          </>}
        </TabsContent>
        <TabsContent value="ortostatica"><Orthostatic ws={ws} /></TabsContent>
      </Tabs>
    </div>
  );
}

function Orthostatic({ ws }: { ws: Workspace }) {
  const mutate = useMutate();
  const [protocol, setProtocol] = useState("Deitado 5 min → em pé 1 e 3 min");
  const create = async () => {
    try { await mutate(() => insertRow("orthostatic_measurements", { protocol, started_at: new Date().toISOString() })); toast.success("Série criada. Adicione as medições."); } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <div className="space-y-4">
      <Section title="Nova série ortostática" description="Registre uma série de medições em posições diferentes; o sistema mostra diferenças e horários sem atribuir diagnóstico.">
        <div className="flex flex-wrap gap-2"><Input className="max-w-md" value={protocol} onChange={(e) => setProtocol(e.target.value)} placeholder="Protocolo" /><Button onClick={create}><Plus />Criar série</Button></div>
      </Section>
      {ws.orthostatics.length === 0 ? <EmptyState title="Nenhuma série ortostática." /> : [...ws.orthostatics].sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at)).map((o) => <SeriesCard key={o.id} o={o} ws={ws} />)}
    </div>
  );
}

function SeriesCard({ o, ws }: { o: OrthostaticRow; ws: Workspace }) {
  const mutate = useMutate();
  const steps = ws.vitals.filter((v) => v.orthostatic_id === o.id).sort((a, b) => (a.orthostatic_step ?? 0) - (b.orthostatic_step ?? 0) || Date.parse(a.at) - Date.parse(b.at));
  const cmp = compareOrthostatic(steps);
  const [sym, setSym] = useState(o.symptoms);
  return (
    <Section title={`Série de ${fmtDateTime(o.started_at)}`} description={o.protocol}
      actions={<><VitalDialog preset={{ orthostatic_id: o.id, orthostatic_step: steps.length + 1, position: steps.length ? "em_pe" : "deitado" }} trigger={<Button size="sm"><Plus />Medição</Button>} />
        <ConfirmButton title="Excluir série?" description="As medições continuam registradas, sem vínculo com a série." onConfirm={async () => { try { await mutate(() => deleteRow("orthostatic_measurements", o.id)); } catch (e) { toast.error((e as Error).message); } }}><Trash2 /></ConfirmButton></>}>
      {steps.length === 0 ? <p className="text-sm text-muted-foreground">Adicione a medição de referência (ex.: deitado) e as seguintes.</p> : (
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
          <thead><tr className="eyebrow text-left"><th className="py-1">#</th><th>Horário</th><th>Posição</th><th>Min. após mudança</th><th>PA</th><th>FC</th><th>Δ PAS</th><th>Δ PAD</th><th>Δ FC</th><th>Sintomas</th></tr></thead>
          <tbody>{steps.map((s, i) => { const c = i ? cmp[i - 1] : null; return (
            <tr key={s.id} className="border-t border-border font-data">
              <td className="py-1.5">{s.orthostatic_step ?? i + 1}</td><td>{fmtDateTime(s.at)}{c ? ` (+${c.minutes} min)` : " (ref.)"}</td><td className="font-sans">{positionLabel(s.position)}</td><td>{s.minutes_after_change ?? "—"}</td>
              <td>{s.sys != null ? `${s.sys}/${s.dia}` : "—"}</td><td>{s.hr ?? "—"}</td>
              <td>{c?.deltaSys != null ? (c.deltaSys > 0 ? "+" : "") + c.deltaSys : "—"}</td><td>{c?.deltaDia != null ? (c.deltaDia > 0 ? "+" : "") + c.deltaDia : "—"}</td><td>{c?.deltaHr != null ? (c.deltaHr > 0 ? "+" : "") + c.deltaHr : "—"}</td>
              <td className="font-sans text-xs">{s.symptoms.join(", ") || "—"}</td>
            </tr>); })}</tbody>
        </table></div>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-2"><Field label="Sintomas da série" className="min-w-64 flex-1"><ListInput value={sym} onChange={setSym} /></Field>
        <Button size="sm" variant="outline" disabled={JSON.stringify(sym) === JSON.stringify(o.symptoms)} onClick={() => mutate(() => updateRow("orthostatic_measurements", o.id, { symptoms: sym })).then(() => toast.success("Salvo.")).catch((e) => toast.error(e.message))}>Salvar sintomas</Button></div>
      <p className="mt-2 text-xs text-muted-foreground">Diferenças calculadas em relação à primeira medição da série. Interpretação clínica cabe a um profissional.</p>
    </Section>
  );
}
