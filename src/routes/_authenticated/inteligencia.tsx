import { PatientAnalysisGate } from "@/components/patients/PatientAnalysisGate";
import { ClinicalWorkspaceEditor } from "@/components/ai/ClinicalWorkspaceEditor";
import { useRef, useState } from "react";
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
import { requireAccountPatient } from "@/lib/db/account-patient";
import { usePatientMutate } from "@/lib/db/patients";
import { recordPatientDose } from "@/lib/db/record-patient-dose";
import { resolveRecordedFormulation,selectRecordedFormulation } from "@/lib/engine/recorded-formulation";
import { validateExposure } from "@/lib/pharma/pharmacology-validation";
import { ClinicalIntegrationPanel } from "@/components/ai/ClinicalIntegrationPanel";
import { patientSettings } from "@/lib/db/patient-scope";
import { insertRow, useMutate, type Workspace } from "@/lib/db/workspace";
import { extractStructured, groundingIssues, type ExtractedItem } from "@/lib/engine/nlp";
import { clinicalEventIntent, documentEventIntent, INTENT_EXPLANATIONS, INTENT_LABELS, potentialDoseDuplicates, potentialBatchDuplicates } from "@/lib/engine/clinical-event-intent";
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
  const matches = n ? ws.substances.filter((s) => !s.archived && ([s.name, s.generic, ...s.synonyms, ...s.brands].some((x) => normalize(x) === n) || ws.aliases.some((a) => a.substance_id === s.id && a.normalized === n))) : [];
  const sub=matches.length===1?matches[0]:undefined;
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
  it.eventIntent = documentEventIntent(text) === "simulation" ? "simulation" : clinicalEventIntent(it.span);
  if (it.eventIntent !== "administration") { it.include = false; it.issues.push(INTENT_EXPLANATIONS[it.eventIntent]); }
  return it;
}

function IntelligencePage() {
  const { ws, accountWs, patient, refetch } = useApp();
  const patientMutate=usePatientMutate();
  const requests=useRef(new Map<string,string>());
  const [formIds,setFormIds]=useState<Record<string,string>>({});
  const mutate = useMutate();
  const ai = useServerFn(interpretWithAI);
  const [text, setText] = useState("");
  const [items, setItems] = useState<ExtractedItem[]>([]);
  const [issues, setIssues] = useState<string[]>([]);
  const [busy, setBusy] = useState<"" | "ai" | "save">("");
  const [mode, setMode] = useState<"regras" | "ia" | "">("");
  const [saved, setSaved] = useState<string[]>([]);
  const [previewPatientId, setPreviewPatientId] = useState<string | null>(null);
  const [duplicateReviewed, setDuplicateReviewed] = useState<string[]>([]);

  const runLocal = () => { if(busy)return;const r = extractStructured(text, ws.substances, ws.aliases); setPreviewPatientId(patient?.id ?? null);setDuplicateReviewed([]);requests.current.clear();setFormIds({});setItems(r.items); setIssues(r.issues); setMode("regras"); setSaved([]); };
  const runAI = async () => {
    if (busy || !text.trim()) return;
    setBusy("ai");
    setPreviewPatientId(patient?.id ?? null);setDuplicateReviewed([]);
    try {
      const r = await ai({ data: { text, knownSubstances: ws.substances.filter((s) => !s.archived).map((s) => s.name) } });
      if (!r.ok) { toast.error(r.error ?? "Falha na IA."); return; }
      const now = new Date();
      const conv = r.items.map((x) => fromAI(x, ws, text, now));
      const note = extractStructured(text, ws.substances, ws.aliases).items.find((x) => x.kind === "note");
      requests.current.clear();setFormIds({});setItems([...conv, ...(note ? [{ ...note, include: conv.length === 0 }] : [])]); setIssues(conv.length ? [] : ["A IA não identificou dados estruturados."]); setMode("ia"); setSaved([]);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(""); }
  };
  const set = (id: string, p: Partial<ExtractedItem>) => {setDuplicateReviewed([]);setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));};
  const emergency = items.filter((i) => i.include && i.kind === "symptom" && !i.negated && EMERGENCY_SYMPTOMS.some((e) => normalize(i.symptom).includes(normalize(e))));

  const save = async () => {
    const chosen = items.filter((i) => i.include);
    if(previewPatientId!==patient?.id){toast.error("O prontuário mudou desde a interpretação. Gere uma nova prévia no paciente correto.");return;}
    if(chosen.some(i=>i.eventIntent&&i.eventIntent!=="administration"&&(i.kind!=="note"||i.eventIntent==="simulation"))){toast.error("Propostas, correções e exemplos não são novas administrações. Confira o registro na seção correspondente.");return;}
    const missing = chosen.filter((i) => i.kind !== "note" && !i.at);
    if (missing.length) { toast.error("Há itens sem horário. Preencha ou desmarque antes de salvar."); return; }
    const badDose = chosen.find((i) => i.kind === "dose" && !i.substanceName.trim());
    if (badDose) { toast.error("Há exposição sem substância."); return; }
    if(busy||!chosen.length)return;
    // Standalone observations have no patient FK in the existing schema. Do not
    // silently save them into an account history excluded from this patient.
    if(chosen.some(i=>i.kind!=="dose")&&patientSettings(accountWs.profile?.settings).account_history_patient_id!==patient?.id){toast.error("Para sinais, sintomas e notas, use o check-in/diário do prontuário. O histórico geral não foi confirmado para este paciente. Desmarque esses itens para salvar somente exposições.");return;}
    for(const i of chosen.filter(i=>i.kind==="dose")){
      if(i.negated){toast.error("Desmarque exposições negadas.");return;}
      if(i.at&&Date.parse(i.at)>Date.now()){toast.error("Uma administração efetiva não pode estar no futuro. Confira data e horário.");return;}
      if((potentialDoseDuplicates(i,ws.doses).length||potentialBatchDuplicates(i,chosen).length)&&!duplicateReviewed.includes(i.id)){toast.error("Há uma possível duplicação no histórico ou nesta prévia. Confira se são administrações diferentes.");return;}
      const errors=validateExposure({substanceName:i.substanceName,at:i.at!,amount:i.amount,unit:i.unit} as Parameters<typeof validateExposure>[0]);
      if(errors.length){toast.error(errors[0]);return;}
      if(formIds[i.id]&&!resolveRecordedFormulation(ws,{...i,formulationId:formIds[i.id]})){toast.error("Apresentação incompatível. Confira a seleção.");return;}
    }
    setBusy("save");
    const out: string[] = [];
    const completed=new Set<string>();
    try {
      const selected=await requireAccountPatient();
      if(selected.id!==patient?.id)throw Error("O paciente selecionado mudou. Reabra a prévia.");
      for (const i of chosen) {
        if (i.kind === "dose") {
          const form=resolveRecordedFormulation(ws,{...i,formulationId:formIds[i.id]});
          const request=requests.current.get(i.id)??crypto.randomUUID();requests.current.set(i.id,request);
          await recordPatientDose(selected.id,request,{substance_id:i.substanceId,formulation_id:form?.id??null,substance_name:i.substanceName,amount:i.amount,unit:i.unit,route:form?.route??i.route,formulation:form?(form.label||form.presentation):i.formulation,at:i.at!,is_unknown_dose:!i.amount,is_dose_estimate:i.isEstimate,information_origin:i.nature,source_label:mode==="ia"?"texto livre (IA, revisado)":"texto livre (regras, revisado)",notes:`Trecho: "${i.span}"`,timezone:localTimeZone()});
          out.push(`Exposição: ${i.substanceName}`);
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
        completed.add(i.id);
      }
      toast.success(`${out.length} registro(s) salvos.`);
    } catch (e) { toast.error((e as Error).message); } finally {
      setSaved(previous=>[...previous,...out]);
      setItems(previous=>previous.filter(i=>!completed.has(i.id)));
      try{await mutate(()=>patientMutate(async()=>{}));await refetch();}catch{toast.error("Não foi possível atualizar os dados. Use Atualizar no diagnóstico de integração.");}
      setBusy("");
    }
  };

  return (
    <div>
      <PageHeader eyebrow="Inteligência artificial" title="Comandos e interpretação clínica" description="Edite o conhecimento farmacológico e os cadastros em linguagem natural; interprete relatos clínicos; revise cada alteração antes de gravar." />
      <Disclaimer>Nada é inventado: valores não escritos ficam em branco. Cada item mostra o trecho de origem e a natureza do dado (relatado, medido, inferido, não confirmado).</Disclaimer>
      <ClinicalIntegrationPanel />
      <ClinicalWorkspaceEditor />
      <Section className="mt-4" title="Relato e extração de dados">
        <Textarea rows={5} value={text} disabled={!!busy} onChange={(e) => {setText(e.target.value);setItems([]);setDuplicateReviewed([]);setPreviewPatientId(null);}} placeholder={EXAMPLE} />
        <div className="mt-2 flex flex-wrap gap-2">
          <Button onClick={runLocal} disabled={!text.trim() || !!busy}><Wand2 />Interpretar</Button>
          <Button variant="outline" onClick={runAI} disabled={!text.trim() || !!busy}>{busy === "ai" ? <Loader2 className="animate-spin" /> : <Bot />}Interpretar com IA</Button>
          <Button variant="ghost" disabled={!!busy} onClick={() => {setText("Exemplo: "+EXAMPLE);setItems([]);setDuplicateReviewed([]);setPreviewPatientId(null);}}>Usar exemplo</Button>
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
                  <input type="checkbox" checked={i.include} disabled={!!i.eventIntent&&i.eventIntent!=="administration"&&(i.kind!=="note"||i.eventIntent==="simulation")} onChange={(e) => set(i.id, { include: e.target.checked })} aria-label="Incluir" />
                  <Badge>{KIND[i.kind]}</Badge>
                  {i.eventIntent&&i.eventIntent!=="administration"&&<Badge variant="outline">{INTENT_LABELS[i.eventIntent]}</Badge>}
                  <select className="h-7 rounded border border-input bg-card px-1 text-xs" value={i.nature} onChange={(e) => set(i.id, { nature: e.target.value as ExtractedItem["nature"] })}>{DATA_NATURES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select>
                  {i.certainty === "incerto" && <Badge variant="outline" className="border-sev-attention">incerto</Badge>}
                  {i.negated && <Badge variant="outline">negado</Badge>}
                  {i.kind !== "note" && <Input type="datetime-local" className="h-7 w-48 text-xs" value={toLocalInput(i.at)} onChange={(e) => set(i.id, { at: e.target.value ? fromLocalInput(e.target.value) : null, timeNature: "relatado" })} />}
                  {i.kind !== "note" && <span className="text-[11px] text-muted-foreground">hora: {i.timeNature} · data: {i.dateNature}</span>}
                </div>
                <p className="mt-1 text-xs italic text-muted-foreground">“{i.span.length > 220 ? i.span.slice(0, 220) + "…" : i.span}”</p>
                {i.eventIntent==="correction"&&<p className="mt-2 text-xs"><Link to="/exposicoes" className="underline">Abrir exposições para corrigir o evento existente</Link></p>}
                {i.eventIntent==="proposal"&&<p className="mt-2 text-xs"><Link to="/interpretacao-clinica" className="underline">Registrar proposta na mesa clínica</Link></p>}
                {i.kind==="dose"&&(potentialDoseDuplicates(i,ws.doses).length>0||potentialBatchDuplicates(i,items).length>0)&&<div className="mt-2 rounded border border-primary/30 p-3 text-xs"><p>Há um evento compatível no histórico ou outro item desta prévia, com mesma substância, quantidade e horário próximo. Confira se são tomadas diferentes.</p><label className="mt-2 flex items-start gap-2"><input type="checkbox" checked={duplicateReviewed.includes(i.id)} onChange={e=>setDuplicateReviewed(old=>e.target.checked?[...old,i.id]:old.filter(id=>id!==i.id))}/>Conferi os itens e este relato descreve outra administração.</label><Link to="/exposicoes" className="mt-2 inline-block underline">Conferir exposições</Link></div>}
                {i.kind === "dose" && (
                  <div className="mt-2 grid gap-1.5 sm:grid-cols-6">
                    <div className="sm:col-span-2"><Input list="nlp-subs" className="h-8 text-xs" value={i.substanceName} onChange={(e) => { const matches=ws.substances.filter(x=>!x.archived&&normalize(x.name)===normalize(e.target.value));const s=matches.length===1?matches[0]:undefined;setFormIds(old=>({...old,[i.id]:""})); set(i.id, { substanceName: s?.name ?? e.target.value, substanceId: s?.id ?? null }); }} />
                      <datalist id="nlp-subs">{ws.substances.filter(s=>!s.archived).map((s) => <option key={s.id} value={s.name} />)}</datalist>
                      <p className="text-[10px] text-muted-foreground">{i.substanceId ? "vinculada à ficha" : "sem ficha"}</p></div>
                    <Input className="h-8 text-xs" placeholder="quantidade" value={i.amount} onChange={(e) => set(i.id, { amount: e.target.value })} />
                    <Input className="h-8 text-xs" placeholder="unidade" value={i.unit} onChange={(e) => set(i.id, { unit: e.target.value })} />
                    <Input className="h-8 text-xs" placeholder="via" value={i.route} onChange={(e) => {setFormIds(old=>({...old,[i.id]:""}));set(i.id,{route:e.target.value});}} />
                    <Input className="h-8 text-xs" placeholder="formulação" value={i.formulation} onChange={(e) => {setFormIds(old=>({...old,[i.id]:""}));set(i.id,{formulation:e.target.value});}} />
                  </div>
                )}
                {i.kind==="dose"&&i.substanceId&&<label className="mt-2 block text-xs">Vincular apresentação cadastrada (confirme via e produto)<select className="mt-1 h-9 w-full rounded border bg-background px-2" value={formIds[i.id]||resolveRecordedFormulation(ws,i)?.id||""} onChange={e=>{const v=selectRecordedFormulation(ws,i.substanceId,e.target.value);setFormIds(old=>({...old,[i.id]:v?.formulationId??""}));if(v)set(i.id,v);else set(i.id,{formulation:""});}}><option value="">Sem vínculo confirmado</option>{ws.formulations.filter(f=>f.substance_id===i.substanceId).map(f=><option key={f.id} value={f.id}>{[f.label||f.presentation,f.route,f.release_type].filter(Boolean).join(" · ")}</option>)}</select></label>}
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
          <div className="mt-3 flex gap-2"><Button onClick={save} disabled={!!busy}>{busy === "save" ? <Loader2 className="animate-spin" /> : <Check />}Confirmar e salvar ({items.filter((i) => i.include).length})</Button><Button variant="ghost" disabled={!!busy} onClick={() => setItems([])}>Descartar</Button></div>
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
