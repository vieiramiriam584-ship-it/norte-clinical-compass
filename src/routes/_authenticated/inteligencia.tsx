import { PatientAnalysisGate } from "@/components/patients/PatientAnalysisGate";
import { ClinicalWorkspaceEditor } from "@/components/ai/ClinicalWorkspaceEditor";
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Bot, Check, Loader2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Disclaimer, EmergencyBanner, PageHeader, Section } from "@/components/kit";
import { useApp } from "@/lib/db/use-app";
import { insertRow, useMutate, type Workspace } from "@/lib/db/workspace";
import { extractStructured, groundingIssues, type ExtractedItem } from "@/lib/engine/nlp";
import { interpretWithAI, type AiExtractedItem } from "@/lib/ai/interpret.functions";
import { DATA_NATURES, EMERGENCY_SYMPTOMS, normalize, POSITIONS } from "@/lib/domain";
import { fromLocalInput, localTimeZone, toLocalInput } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/inteligencia")({
  head: () => ({ meta: [{ title: "Inteligência artificial — Norte Clinical Sync" }, { name: "description", content: "Edição clínica assistida por IA e interpretação de registros, sempre com prévia e revisão." }] }),
  component: ()=><PatientAnalysisGate area="Inteligência artificial"><IntelligencePage/></PatientAnalysisGate>,
});

const KIND: Record<ExtractedItem["kind"], string> = { dose: "Exposição", vital: "Sinais vitais", symptom: "Sintoma", note: "Nota do diário" };
const EXAMPLE = "Hoje às 08:00 tomei clonidina 0,1 mg via oral. Às 10:00 clonazepam 0,5 mg. Às 11:00 PA 100/65, FC 58, sentado, com sonolência e sem tontura.";

function fromAI(ai: AiExtractedItem, ws: Workspace, text: string, now: Date): ExtractedItem {
  const day = new Date(now);
  if (ai.relative_day === "ontem") day.setDate(day.getDate() - 1);
  if (ai.relative_day === "anteontem") day.setDate(day.getDate() - 2);
  const at = ai.hour != null ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), ai.hour, ai.minute ?? 0).toISOString() : null;
  const n = normalize(ai.substance_text);
  const sub = n ? ws.substances.find((s) => [s.name, s.generic, ...s.synonyms, ...s.brands].some((x) => normalize(x) === n) || ws.aliases.some((a) => a.substance_id === s.id && a.normalized === n)) : undefined;
  const it: ExtractedItem = {
    id: crypto.randomUUID(), kind: ai.kind, include: !(ai.kind === "dose" && ai.negated), at, timeText: ai.time_text ?? "",
    timeNature: ai.hour != null ? "relatado" : "nao_confirmado", dateNature: ai.relative_day === "nao_informado" ? "inferido" : "relatado",
    nature: ai.uncertain ? "nao_confirmado" : ai.kind === "vital" ? "medido" : "relatado", certainty: ai.uncertain ? "incerto" : "confirmado", negated: ai.negated,
    substanceId: sub?.id ?? null, substanceName: sub?.name ?? ai.substance_text ?? "", amount: ai.amount ?? "", unit: ai.unit ?? "", route: ai.route ?? "", formulation: ai.formulation ?? "", isEstimate: ai.uncertain && !!ai.amount,
    sys: ai.sys, dia: ai.dia, hr: ai.hr, rr: ai.rr, spo2: ai.spo2, temperature: ai.temperature, glucose: ai.glucose, position: ai.position, symptom: ai.symptom ?? "", qualifier: "",
    span: ai.evidence_span, issues: [],
  };
  if (!at) it.issues.push("Horário não informado; preencha antes de salvar.");
  if (ai.kind === "dose" && !sub) it.issues.push("Substância não encontrada no cadastro.");
  if (ai.kind === "dose" && !ai.amount) it.issues.push("Quantidade não mencionada (fica em branco, sem sugestão).");
  it.issues.push(...groundingIssues(text, it).map((x) => `Verificação: ${x}`));
  return it;
}

function IntelligencePage() {
  const { ws } = useApp();
  const mutate = useMutate();
  const ai = useServerFn(interpretWithAI);
  const [text, setText] = useState("");
  const [items, setItems] = useState<ExtractedItem[]>([]);
  const [issues, setIssues] = useState<string[]>([]);
  const [busy, setBusy] = useState<"" | "ai" | "save">("");
  const [mode, setMode] = useState<"regras" | "ia" | "">("");
  const [saved, setSaved] = useState<string[]>([]);

  const runLocal = () => { const r = extractStructured(text, ws.substances, ws.aliases); setItems(r.items); setIssues(r.issues); setMode("regras"); setSaved([]); };
  const runAI = async () => {
    if (!text.trim()) return;
    setBusy("ai");
    try {
      const r = await ai({ data: { text, knownSubstances: ws.substances.filter((s) => !s.archived).map((s) => s.name) } });
      if (!r.ok) { toast.error(r.error ?? "Falha na IA."); return; }
      const now = new Date();
      const conv = r.items.map((x) => fromAI(x, ws, text, now));
      const note = extractStructured(text, ws.substances, ws.aliases).items.find((x) => x.kind === "note");
      setItems([...conv, ...(note ? [{ ...note, include: conv.length === 0 }] : [])]); setIssues(conv.length ? [] : ["A IA não identificou dados estruturados."]); setMode("ia"); setSaved([]);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(""); }
  };
  const set = (id: string, p: Partial<ExtractedItem>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const emergency = items.filter((i) => i.include && i.kind === "symptom" && !i.negated && EMERGENCY_SYMPTOMS.some((e) => normalize(i.symptom).includes(normalize(e))));

  const save = async () => {
    const chosen = items.filter((i) => i.include);
    const missing = chosen.filter((i) => i.kind !== "note" && !i.at);
    if (missing.length) { toast.error("Há itens sem horário. Preencha ou desmarque antes de salvar."); return; }
    const badDose = chosen.find((i) => i.kind === "dose" && !i.substanceName.trim());
    if (badDose) { toast.error("Há exposição sem substância."); return; }
    setBusy("save");
    const out: string[] = [];
    try {
      await mutate(async () => {
        const doseIds: string[] = [];
        for (const i of chosen) {
          if (i.kind === "dose") {
            const d = await insertRow("dose_entries", { substance_id: i.substanceId, substance_name: i.substanceName, amount: i.amount, unit: i.unit, route: i.route, formulation: i.formulation, at: i.at!, is_unknown_dose: !i.amount, is_dose_estimate: i.isEstimate, information_origin: i.nature, source_label: mode === "ia" ? "texto livre (IA, revisado)" : "texto livre (regras, revisado)", notes: `Trecho: "${i.span}"`, timezone: localTimeZone() });
            doseIds.push(d.id); out.push(`Exposição: ${i.substanceName}`);
          } else if (i.kind === "vital") {
            await insertRow("vital_signs", { at: i.at!, sys: i.sys, dia: i.dia, hr: i.hr, rr: i.rr, spo2: i.spo2, temperature: i.temperature, glucose: i.glucose, position: i.position, data_nature: i.nature, notes: `Trecho: "${i.span}"` });
            out.push("Sinais vitais");
          } else if (i.kind === "symptom") {
            await insertRow("symptom_records", { at: i.at!, symptom: i.symptom, negated: i.negated, certainty: i.certainty, data_nature: i.nature, notes: [i.qualifier, `Trecho: "${i.span}"`].filter(Boolean).join(" · "), category: "", dose_entry_id: null });
            out.push(`${i.negated ? "Sintoma negado" : "Sintoma"}: ${i.symptom}`);
          } else {
            await insertRow("journal_entries", { at: i.at ?? new Date().toISOString(), title: "Relato em texto livre", body: text, data_nature: "relatado", source_label: "inteligência artificial" });
            out.push("Nota do diário");
          }
        }
      });
      setSaved(out); setItems([]); toast.success(`${out.length} registro(s) salvos.`);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(""); }
  };

  return (
    <div>
      <PageHeader eyebrow="Inteligência artificial" title="Comandos e interpretação clínica" description="Edite o conhecimento farmacológico e os cadastros em linguagem natural; interprete relatos clínicos; revise cada alteração antes de gravar." />
      <Disclaimer>Nada é inventado: valores não escritos ficam em branco. Cada item mostra o trecho de origem e a natureza do dado (relatado, medido, inferido, não confirmado).</Disclaimer>
      <ClinicalWorkspaceEditor />
      <Section className="mt-4" title="Relato e extração de dados">
        <Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLE} />
        <div className="mt-2 flex flex-wrap gap-2">
          <Button onClick={runLocal} disabled={!text.trim()}><Wand2 />Interpretar</Button>
          <Button variant="outline" onClick={runAI} disabled={!text.trim() || busy === "ai"}>{busy === "ai" ? <Loader2 className="animate-spin" /> : <Bot />}Interpretar com IA</Button>
          <Button variant="ghost" onClick={() => setText(EXAMPLE)}>Usar exemplo</Button>
        </div>
      </Section>
      {issues.length > 0 && <ul className="mt-3 list-disc pl-5 text-sm text-sev-moderate">{issues.map((x) => <li key={x}>{x}</li>)}</ul>}
      {emergency.length > 0 && <div className="mt-3"><EmergencyBanner items={[`Sintoma relatado: ${emergency.map((e) => e.symptom).join(", ")}.`, "Se estiver acontecendo agora, procure atendimento de emergência (SAMU 192)."]} /></div>}
      {items.length > 0 && (
        <Section className="mt-4" title={`Prévia estruturada (${mode === "ia" ? "IA + verificação local" : "regras locais"})`} description="Edite, desmarque o que não deve ser salvo e confirme.">
          <div className="space-y-2">
            {items.map((i) => (
              <div key={i.id} className={`rounded-md border p-3 ${i.include ? "border-border" : "border-dashed border-border opacity-60"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <input type="checkbox" checked={i.include} onChange={(e) => set(i.id, { include: e.target.checked })} aria-label="Incluir" />
                  <Badge>{KIND[i.kind]}</Badge>
                  <select className="h-7 rounded border border-input bg-card px-1 text-xs" value={i.nature} onChange={(e) => set(i.id, { nature: e.target.value as ExtractedItem["nature"] })}>{DATA_NATURES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select>
                  {i.certainty === "incerto" && <Badge variant="outline" className="border-sev-attention">incerto</Badge>}
                  {i.negated && <Badge variant="outline">negado</Badge>}
                  {i.kind !== "note" && <Input type="datetime-local" className="h-7 w-48 text-xs" value={toLocalInput(i.at)} onChange={(e) => set(i.id, { at: e.target.value ? fromLocalInput(e.target.value) : null, timeNature: "relatado" })} />}
                  {i.kind !== "note" && <span className="text-[11px] text-muted-foreground">hora: {i.timeNature} · data: {i.dateNature}</span>}
                </div>
                <p className="mt-1 text-xs italic text-muted-foreground">“{i.span.length > 220 ? i.span.slice(0, 220) + "…" : i.span}”</p>
                {i.kind === "dose" && (
                  <div className="mt-2 grid gap-1.5 sm:grid-cols-6">
                    <div className="sm:col-span-2"><Input list="nlp-subs" className="h-8 text-xs" value={i.substanceName} onChange={(e) => { const s = ws.substances.find((x) => normalize(x.name) === normalize(e.target.value)); set(i.id, { substanceName: s?.name ?? e.target.value, substanceId: s?.id ?? null }); }} />
                      <datalist id="nlp-subs">{ws.substances.map((s) => <option key={s.id} value={s.name} />)}</datalist>
                      <p className="text-[10px] text-muted-foreground">{i.substanceId ? "vinculada à ficha" : "sem ficha"}</p></div>
                    <Input className="h-8 text-xs" placeholder="quantidade" value={i.amount} onChange={(e) => set(i.id, { amount: e.target.value })} />
                    <Input className="h-8 text-xs" placeholder="unidade" value={i.unit} onChange={(e) => set(i.id, { unit: e.target.value })} />
                    <Input className="h-8 text-xs" placeholder="via" value={i.route} onChange={(e) => set(i.id, { route: e.target.value })} />
                    <Input className="h-8 text-xs" placeholder="formulação" value={i.formulation} onChange={(e) => set(i.id, { formulation: e.target.value })} />
                  </div>
                )}
                {i.kind === "vital" && (
                  <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-8">
                    {([["sys", "PAS"], ["dia", "PAD"], ["hr", "FC"], ["rr", "FR"], ["spo2", "SpO₂"], ["temperature", "Temp. °C"], ["glucose", "Glicemia"]] as const).map(([k, label]) => <Input key={k} aria-label={label} className="h-8 text-xs" placeholder={label} value={i[k] ?? ""} onChange={(e) => set(i.id, { [k]: e.target.value === "" ? null : Number(e.target.value.replace(",", ".")) })} />)}
                    <select className="h-8 rounded border border-input bg-card px-1 text-xs" value={i.position} onChange={(e) => set(i.id, { position: e.target.value })}>{POSITIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select>
                  </div>
                )}
                {i.kind === "symptom" && (
                  <div className="mt-2 flex flex-wrap items-center gap-2"><Input className="h-8 w-56 text-xs" value={i.symptom} onChange={(e) => set(i.id, { symptom: e.target.value })} />
                    <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={i.negated} onChange={(e) => set(i.id, { negated: e.target.checked })} />negado</label>{i.qualifier && <Badge variant="outline">{i.qualifier}</Badge>}</div>
                )}
                {i.issues.length > 0 && <ul className="mt-1 text-[11px] text-sev-moderate">{i.issues.map((x) => <li key={x}>• {x}</li>)}</ul>}
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-2"><Button onClick={save} disabled={busy === "save"}>{busy === "save" ? <Loader2 className="animate-spin" /> : <Check />}Confirmar e salvar ({items.filter((i) => i.include).length})</Button><Button variant="ghost" onClick={() => setItems([])}>Descartar</Button></div>
        </Section>
      )}
      {saved.length > 0 && (
        <Section className="mt-4" title="Salvo">
          <ul className="list-disc pl-5 text-sm">{saved.map((s, k) => <li key={k}>{s}</li>)}</ul>
          <div className="mt-2 flex gap-2"><Button size="sm" variant="outline" asChild><Link to="/linha-do-tempo">Ver na linha do tempo</Link></Button><Button size="sm" variant="outline" asChild><Link to="/interacoes">Avaliar interações</Link></Button></div>
        </Section>
      )}
    </div>
  );
}
