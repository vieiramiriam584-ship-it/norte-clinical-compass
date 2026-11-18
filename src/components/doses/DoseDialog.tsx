import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, ListInput } from "@/components/kit";
import { deleteRow, insertRow, updateRow, useMutate, type DoseRow, type Workspace } from "@/lib/db/workspace";
import { DATA_NATURES, normalize, ROUTES, UNITS } from "@/lib/domain";
import { fromLocalInput, localTimeZone, toLocalInput } from "@/lib/format";
import { calculateAlcoholEthanol, isAlcoholSubstance } from "@/lib/pharma/alcohol";
import { validateExposure } from "@/lib/pharma/pharmacology-validation";
import { doseRowToLog } from "@/lib/db/adapter";
import { resolveSubstanceForExposure, preferredExposureUnit, routeFormulationChoice, canonicalExposureRoute, exposureFormulationLabel, isMethylphenidate } from "@/lib/pharma/dose-selection";
import { assignDose, usePatientWorkspace, usePatientMutate } from "@/lib/db/patients";

type Draft = Partial<DoseRow>;
const blank = (): Draft => ({
  substance_id: null, substance_name: "", amount: "", unit: "mg", formulation: "", route: "Oral", at: new Date().toISOString(),
  context: "", notes: "", effects: "", symptoms: "", tolerance_context: "", is_dose_estimate: false, is_unknown_dose: false,
  hidden_in_timeline: false, session_id: null, source_label: "", information_origin: "relatado", tags: [], is_background_med: false,
  alcohol_beverage_name: "", alcohol_abv_percent: null, alcohol_consumed_volume_ml: null, alcohol_ethanol_grams: null, alcohol_pure_ethanol_ml: null,
});

/** Formulário de exposição. Nunca pré-preenche nem sugere quantidade. */
export function DoseDialog({ ws, dose, trigger, onSaved, preset, presetPatientId }: { ws: Workspace; dose?: DoseRow | null; trigger: ReactNode; onSaved?: (d: DoseRow, patientId?: string | null) => void; preset?: Draft; presetPatientId?: string }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState<Draft>(blank());
  const [reason, setReason] = useState("");
  const pq=usePatientWorkspace();
  const patientMutate=usePatientMutate();
  const [patientChoice,setPatientChoice]=useState("");
  const [sessionChoice, setSessionChoice] = useState("__none__");
  const [newSessionName, setNewSessionName] = useState("");
  const mutate = useMutate();
  useEffect(() => { if (open) { setV(dose ? { ...dose } : { ...blank(), ...preset }); setReason(""); setSessionChoice(dose?.session_id ?? preset?.session_id ?? "__none__"); setNewSessionName(""); setPatientChoice(presetPatientId ?? (dose ? pq.data?.exposures.find(x=>x.dose_entry_id===dose.id)?.patient_id : "") ?? ""); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Draft) => setV((x) => ({ ...x, ...p }));
  const sub = ws.substances.find((s) => s.id === v.substance_id);
  const forms = ws.formulations.filter((f) => f.substance_id === v.substance_id);
  const curves = ws.curves.filter((c) => c.substance_id === v.substance_id);
  const alcohol = isAlcoholSubstance(sub?.name ?? v.substance_name);
  const ethanol = alcohol ? calculateAlcoholEthanol(v.alcohol_consumed_volume_ml ?? null, v.alcohol_abv_percent ?? null) : null;
  const sessions = useMemo(() => [...ws.journal].filter(j=>!j.archived).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)), [ws.journal]);

  const pickSubstance = (text: string) => {
    const resolved = resolveSubstanceForExposure(ws, text);
    const match=resolved.substance, form=resolved.formulation;
    set({ substance_name: match?.name ?? text, substance_id: match?.id ?? null,
      formulation:exposureFormulationLabel(match,form), formulation_id:form?.id??null,
      route:form?.route||"Oral", unit:preferredExposureUnit(match) });
    if(resolved.ambiguity)toast.error("Há múltiplas fichas ativas equivalentes. Selecione uma sem ambiguidade no cadastro.");
  };
  const save = async () => {
    if (!String(v.substance_name ?? "").trim()) { toast.error("Informe a substância."); return; }
    if (!v.is_unknown_dose && !String(v.amount ?? "").trim()) { toast.error("Informe a quantidade ou marque 'quantidade desconhecida'."); return; }
    const errs = validateExposure(doseRowToLog({ ...blank(), ...v } as DoseRow));
    if (errs.length) { toast.error(errs.join(" ")); return; }
    const payload: Draft = {
      ...v, amount: v.is_unknown_dose ? "" : String(v.amount ?? "").trim(), timezone: localTimeZone(),
      alcohol_pure_ethanol_ml: ethanol?.ethanolML ?? null, alcohol_ethanol_grams: ethanol?.ethanolGrams ?? (alcohol ? null : v.alcohol_ethanol_grams ?? null),
    };
    for (const k of ["id", "user_id", "created_at", "updated_at"] as const) delete payload[k];
    if (dose) payload.change_reason = reason || null;
    let createdSessionId: string | null = null;
    try {
      if (sessionChoice === "__new__" || sessionChoice === "__auto__") {
        const name = sessionChoice === "__auto__"
          ? `Sessão ${new Date(v.at || Date.now()).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`
          : newSessionName.trim();
        if (!name) { toast.error("Digite um nome para a nova sessão."); return; }
        const session = await mutate(() => insertRow("journal_entries", {
          title: name, at: v.at || new Date().toISOString(), body: "", location: "", data_nature: "relatado",
        } as never));
        createdSessionId = session.id;
        payload.session_id = session.id;
      } else payload.session_id = sessionChoice === "__none__" ? null : sessionChoice;
      const saved = await mutate(() => (dose ? updateRow("dose_entries", dose.id, payload) : insertRow("dose_entries", payload as never)));
      if(patientChoice && !pq.data?.exposures.some(x=>x.dose_entry_id===saved.id)) {
        try {
          await patientMutate(()=>assignDose(patientChoice,saved.id));
        }catch(linkErr){
          toast.error("Exposição salva, mas vínculo com paciente falhou: "+(linkErr as Error).message+
            ". O registro permanece sem paciente e pode ser atribuído manualmente.");
          setOpen(false);onSaved?.(saved as DoseRow,null);return;
        }
      }
      toast.success(dose ? "Exposição atualizada. Veja a análise no prontuário." : "Exposição registrada. Curvas e interações disponíveis no prontuário.");
      setOpen(false); onSaved?.(saved as DoseRow,patientChoice||null);
    } catch (e) {
      if (createdSessionId) {
        try { await mutate(() => deleteRow("journal_entries", createdSessionId!)); }
        catch { toast.error("A exposição falhou e a sessão criada precisa de revisão."); }
      }
      toast.error((e as Error).message);
    }
  };
  const compat = curves.filter((c) => (!v.route || normalize(c.route) === normalize(v.route)));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle className="font-serif text-xl">{dose ? "Editar exposição" : "Registrar exposição"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Substância" hint={v.substance_id ? "Vinculada à ficha." : v.substance_name ? "Sem ficha correspondente — será salva como texto." : undefined}>
            <Input list="dose-subs" value={v.substance_name ?? ""} onChange={(e) => pickSubstance(e.target.value)} placeholder="Digite ou escolha" />
            <datalist id="dose-subs">{ws.substances.filter((s) => !s.archived).map((s) => <option key={s.id} value={s.name} />)}</datalist>
          </Field>
          <Field label="Data e horário" hint={`Fuso: ${localTimeZone()}`}><Input type="datetime-local" value={toLocalInput(v.at)} onChange={(e) => e.target.value && set({ at: fromLocalInput(e.target.value) })} /></Field>
          <Field label="Quantidade digitada">
            <div className="flex gap-2">
              <Input inputMode="decimal" disabled={v.is_unknown_dose} value={v.amount ?? ""} onChange={(e) => set({ amount: e.target.value })} placeholder="sem sugestão" />
              <Input className="w-32" list="dose-units" value={v.unit ?? ""} onChange={(e) => set({ unit: e.target.value })} />
              <datalist id="dose-units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
            </div>
          </Field>
          <div className="flex flex-col justify-end gap-2 text-sm">
            <label className="flex items-center gap-2"><Checkbox checked={!!v.is_unknown_dose} onCheckedChange={(c) => set({ is_unknown_dose: !!c, amount: c ? "" : v.amount })} />Quantidade desconhecida</label>
            <label className="flex items-center gap-2"><Checkbox checked={!!v.is_dose_estimate} onCheckedChange={(c) => set({ is_dose_estimate: !!c })} />Quantidade estimada</label>
          </div>
          <Field label="Via de administração" hint="Via e tipo de liberação (IR/XR) são dimensões independentes.">
            <Input list="dose-routes" value={v.route ?? ""} onChange={e=>{
              const route=e.target.value;
              const form=v.substance_id?routeFormulationChoice(ws,v.substance_id,route):null;
              set({route,formulation:exposureFormulationLabel(sub,form),formulation_id:form?.id??null});
            }}/>
            <datalist id="dose-routes">{ROUTES.map(r=><option key={r} value={r}/>)}</datalist>
          </Field>
          <Field label="Apresentação e liberação" hint={isMethylphenidate(sub) ? "IR significa liberação imediata do comprimido, não via de uso." : undefined}>
            <Input list="dose-forms" value={v.formulation ?? ""} onChange={e=>{
              const form=forms.find(x=>exposureFormulationLabel(sub,x)===e.target.value||x.label===e.target.value);
              set({formulation:e.target.value,formulation_id:form?.id??null,...(form?{route:form.route}:{})});
            }}/>
            <datalist id="dose-forms">
              {forms.filter(f=>canonicalExposureRoute(f.route)===canonicalExposureRoute(v.route||""))
                .map(f=><option key={f.id} value={exposureFormulationLabel(sub,f)}/>)}
            </datalist>
          </Field>
          {isMethylphenidate(sub)&&canonicalExposureRoute(v.route||"")==="intranasal"&&
            <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-xs md:col-span-2">
              <strong>Metilfenidato de comprimido IR por via intranasal (não aprovada).</strong> A via é apenas documental.
              Não há curva quantitativa validada para esta apresentação/via; não reutilize o Tmax oral.
              Pode produzir lesão de mucosa e toxicidade sistêmica e elevar o risco de uso problemático.
            </p>}
          {v.substance_id && <p className="text-xs text-muted-foreground md:col-span-2">
            {compat.length
              ? "Perfis PK para esta via: "+compat.map(c=>c.label||c.formulation).join("; ")+". A curva só é gerada quando via e formulação são compatíveis."
              : "Via documentada sem perfil PK específico validado. Administração aparece como evento, sem curva numérica."}
          </p>}
          {alcohol && <>
            <Field label="Bebida"><Input value={v.alcohol_beverage_name ?? ""} onChange={(e) => set({ alcohol_beverage_name: e.target.value })} /></Field>
            <Field label="Teor alcoólico (% v/v)"><Input inputMode="decimal" value={v.alcohol_abv_percent ?? ""} onChange={(e) => set({ alcohol_abv_percent: e.target.value === "" ? null : Number(e.target.value.replace(",", ".")) })} /></Field>
            <Field label="Volume consumido (mL)"><Input inputMode="decimal" value={v.alcohol_consumed_volume_ml ?? ""} onChange={(e) => set({ alcohol_consumed_volume_ml: e.target.value === "" ? null : Number(e.target.value.replace(",", ".")) })} /></Field>
            <Field label="Etanol (calculado)"><p className="font-data pt-2 text-sm">{ethanol ? `${ethanol.ethanolML.toFixed(1)} mL ≈ ${ethanol.ethanolGrams.toFixed(1)} g` : "—"}</p><p className="text-[11px] text-muted-foreground">Não estima alcoolemia nem comprometimento.</p></Field>
          </>}
          <Field label="Contexto"><Input value={v.context ?? ""} onChange={(e) => set({ context: e.target.value })} placeholder="ex.: em jejum, após refeição" /></Field>
          <Field label="Origem da informação"><select className="h-9 w-full rounded-md border border-input bg-card px-2 text-sm" value={v.information_origin ?? "relatado"} onChange={(e) => set({ information_origin: e.target.value })}>{DATA_NATURES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select></Field>
          <Field label="Paciente" hint="Obrigatório para análises individualizadas. Se não selecionar, o histórico ficará sem paciente.">
            <select className="h-9 w-full rounded-md border border-input bg-card px-2 text-sm" value={patientChoice} onChange={e=>setPatientChoice(e.target.value)}>
              <option value="">Não atribuído — não participa de análises por paciente</option>
              {(pq.data?.patients ?? []).filter(p=>!p.archived).map(p=><option key={p.id} value={p.id}>{p.code} · {p.display_label}</option>)}
            </select>
            {dose && pq.data?.exposures.some(x=>x.dose_entry_id===dose.id)&&<p className="mt-1 text-xs text-muted-foreground">Exposição já vinculada: para mudar o paciente, desvincule primeiro no prontuário atual.</p>}
          </Field>
          <Field label="Sessão" hint="Escolha uma sessão existente ou crie com apenas um nome.">
            <select className="h-9 w-full rounded-md border border-input bg-card px-2 text-sm" value={sessionChoice} onChange={(e)=>setSessionChoice(e.target.value)}>
              <option value="__none__">Sem sessão</option>
              <option value="__auto__">+ Criar sessão com nome automático</option>
              <option value="__new__">+ Criar sessão com nome próprio</option>
              {sessions.map(s=><option value={s.id} key={s.id}>{s.title || "Sessão sem título"} · {new Date(s.at).toLocaleDateString("pt-BR")}</option>)}
            </select>
            {sessionChoice === "__new__" && <Input className="mt-2" value={newSessionName} onChange={e=>setNewSessionName(e.target.value)} placeholder="Nome da nova sessão" />}
            {sessionChoice === "__auto__" && <p className="mt-1 text-xs text-muted-foreground">Nome criado a partir do horário desta exposição.</p>}
          </Field>
          <Field label="Rótulo de origem"><Input value={v.source_label ?? ""} onChange={(e) => set({ source_label: e.target.value })} placeholder="ex.: anotado em papel" /></Field>
          <Field label="Sintomas"><Textarea rows={2} value={v.symptoms ?? ""} onChange={(e) => set({ symptoms: e.target.value })} /></Field>
          <Field label="Efeitos observados (texto)"><Textarea rows={2} value={v.effects ?? ""} onChange={(e) => set({ effects: e.target.value })} /></Field>
          <Field label="Tolerância informada"><Textarea rows={2} value={v.tolerance_context ?? ""} onChange={(e) => set({ tolerance_context: e.target.value })} /></Field>
          <Field label="Notas"><Textarea rows={2} value={v.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} /></Field>
          <Field label="Tags"><ListInput value={v.tags ?? []} onChange={(t) => set({ tags: t })} /></Field>
          <div className="flex flex-col justify-end gap-2 text-sm">
            <label className="flex items-center gap-2"><Checkbox checked={!!v.is_background_med} onCheckedChange={(c) => set({ is_background_med: !!c })} />Medicação de uso contínuo</label>
            <label className="flex items-center gap-2"><Checkbox checked={!!v.hidden_in_timeline} onCheckedChange={(c) => set({ hidden_in_timeline: !!c })} />Ocultar das curvas</label>
          </div>
          {dose && <Field label="Motivo da correção (opcional)" className="md:col-span-2"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
        </div>
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button><Button onClick={save}>Salvar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
