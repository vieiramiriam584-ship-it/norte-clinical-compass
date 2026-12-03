import { productSpecOf, convertProductDose } from "@/lib/pharma/product-spec";
import { recordPatientDose } from "@/lib/db/record-patient-dose";
import type { Json } from "@/integrations/supabase/types";
import { requireAccountPatient, useAccountPatient } from "@/lib/db/account-patient";
import { useMedicationInventory } from "@/lib/db/medication-inventory";
import { matchTreatmentExposure, readTreatmentSelection, withTreatmentSelection, type TreatmentSelection } from "@/lib/engine/treatment-exposure";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, ListInput } from "@/components/kit";
import { updateRow, useMutate, type DoseRow, type MealContext, type Workspace } from "@/lib/db/workspace";
import { DATA_NATURES, normalize, ROUTES, UNITS } from "@/lib/domain";
import { fromLocalInput, localTimeZone, toLocalInput } from "@/lib/format";
import { calculateAlcoholEthanol, isAlcoholSubstance } from "@/lib/pharma/alcohol";
import { validateExposure } from "@/lib/pharma/pharmacology-validation";
import { doseRowToLog, substanceRowToLegacy } from "@/lib/db/adapter";
import { matchVisualCurveProfile } from "@/lib/pharma/curve-engine";
import { configuredEffectWindow, referenceWindows } from "@/lib/engine/effect-window";
import { visualPkProxyForDose } from "@/lib/engine/visual-pk-proxy";
import { resolveSubstanceForExposure, preferredExposureUnit, canonicalExposureRoute, exposureFormulationLabel, isMethylphenidate } from "@/lib/pharma/dose-selection";
import { assignDose, usePatientWorkspace, usePatientMutate } from "@/lib/db/patients";
import { withCocaineReference } from "@/lib/pharma/cocaine-reference";
import { classifyDocumentaryDose } from "@/lib/pharma/dose-band";
import { cocaineSampleMetadata, exposureMetadata, formatCocaineExposure, INTENSITY_OPTIONS, isCocaineName, parsePercent, type PurityStatus, type ReportedIntensity } from "@/lib/pharma/cocaine-exposure";

type Draft = Partial<DoseRow>;
const stableJson=(value:unknown)=>JSON.stringify(value,(_key,item)=>item&&typeof item==="object"&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
const contextPersisted=(actual:MealContext|undefined,expected:MealContext)=>
  stableJson(actual?.treatment)===stableJson(expected.treatment)&&stableJson(actual?.exposure_observations)===stableJson(expected.exposure_observations);
const blank = (): Draft => ({
  substance_id: null, substance_name: "", amount: "", unit: "mg", formulation: "", route: "Oral", at: new Date().toISOString(),
  context: "", notes: "", effects: "", symptoms: "", tolerance_context: "", is_dose_estimate: false, is_unknown_dose: false,
  hidden_in_timeline: false, session_id: null, source_label: "", information_origin: "relatado", tags: [], is_background_med: false,
  alcohol_beverage_name: "", alcohol_abv_percent: null, alcohol_consumed_volume_ml: null, alcohol_ethanol_grams: null, alcohol_pure_ethanol_ml: null,
});

/** Formulário de exposição. Nunca pré-preenche nem sugere quantidade. */
export function DoseDialog({ ws, dose, trigger, onSaved, preset, presetPatientId }: { ws: Workspace; dose?: DoseRow | null; trigger: ReactNode; onSaved?: (d: DoseRow, patientId?: string | null) => void; preset?: Draft; presetPatientId?: string }) {
  const requestId=useRef("");
  const saveLock=useRef(false),draftPatientId=useRef<string|null>(null);
  const originalDose=useRef<DoseRow|null>(null);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [v, setV] = useState<Draft>(blank());
  const [reason, setReason] = useState("");
  const [sampleGrade,setSampleGrade] = useState("Composição não informada");
  const [purityStatus,setPurityStatus] = useState<PurityStatus>("unknown");
  const [purityInput,setPurityInput] = useState("");
  const [reportedIntensity,setReportedIntensity] = useState<ReportedIntensity>("");
  const [treatmentMode,setTreatmentMode]=useState<TreatmentSelection["mode"]>("auto");
  const [manualTreatment,setManualTreatment]=useState("");
  const [treatmentNote,setTreatmentNote]=useState("");
  const [pendingMetadata,setPendingMetadata]=useState<{doseId:string;patientId:string;mealContext:MealContext;updatedAt:string|null}|null>(null);
  const pq=usePatientWorkspace();
  const account=useAccountPatient();
  const inventory=useMedicationInventory(account.patient?.id??"");
  const patientMutate=usePatientMutate();

  const mutate = useMutate();
  useEffect(() => { if (open&&!pendingMetadata) {
    requestId.current=crypto.randomUUID();
    draftPatientId.current=account.patient?.id??presetPatientId??null;
    originalDose.current=dose?{...dose}:null;
    setV(dose ? { ...dose } : { ...blank(), ...preset });
    const prior=exposureMetadata(dose?.effective_dose ?? preset?.effective_dose,dose?.meal_context??preset?.meal_context);
    setSampleGrade(prior.cocaine?.grade ?? "Composição não informada");
    setPurityStatus(prior.cocaine?.purityStatus ?? "unknown");
    setPurityInput(prior.cocaine?.purityPercent == null ? "" : String(prior.cocaine.purityPercent));
    setReportedIntensity(prior.perceivedIntensity ?? "");
    const treatment=readTreatmentSelection(dose?.meal_context??preset?.meal_context)??readTreatmentSelection(dose?.effective_dose??preset?.effective_dose);
    setTreatmentMode(treatment?.mode??"auto");
    setManualTreatment(treatment?.mode==="manual"?treatment.medicationId??"":"");
    setTreatmentNote(treatment?.note??"");
    setReason("");
  } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Draft) => setV((x) => ({ ...x, ...p }));
  const sub = ws.substances.find((s) => s.id === v.substance_id);
  const forms = ws.formulations.filter((f) => f.substance_id === v.substance_id);
  const selectedProduct=forms.find(f=>f.id===v.formulation_id);
  const historical=v.product_snapshot as {product_spec?:unknown}|null;
  const identityLocked=Boolean(originalDose.current?.product_snapshot);
  const product=productSpecOf(historical?.product_spec??(!originalDose.current?selectedProduct?.product_spec:undefined));
  const mass=Number(String(v.amount??"").replace(",","."));
  const unit=product.kind==="liquido"?"mL":"unidades";
  const conversion=v.unit&&mass>0?convertProductDose(product,mass,v.unit,["mg","g","µg","mcg"].includes(v.unit)?unit:"mg"):null;
  const curves = ws.curves.filter((c) => c.substance_id === v.substance_id);
  const pharmacology=sub?withCocaineReference(substanceRowToLegacy(sub,ws)):null;
  // Only a new draft may use the currently selected product for its visual preview.
  // Existing events always retain their original snapshot, including an absent one.
  // This object never enters draft state or the persistence payload.
  const previewSnapshot=originalDose.current?originalDose.current.product_snapshot:
    v.product_snapshot??(selectedProduct?{id:selectedProduct.id,label:selectedProduct.label,
      presentation:selectedProduct.presentation,route:selectedProduct.route,release_type:selectedProduct.release_type,
      product_spec:selectedProduct.product_spec}:null);
  const previewLog=doseRowToLog({...blank(),...v,product_snapshot:previewSnapshot} as DoseRow);
  const linkedCurve=pharmacology?matchVisualCurveProfile(pharmacology,previewLog):null;
  const linkedPk=pharmacology?visualPkProxyForDose(pharmacology,previewLog):null;
  const linkedPhases=linkedCurve?configuredEffectWindow(linkedCurve):null;
  const communityReference=!linkedPhases&&pharmacology?referenceWindows(previewLog,pharmacology).find(window=>window.evidence==="community"):null;
  const linkedPd=ws.pdProfiles.filter(p=>p.substance_id===v.substance_id&&(!p.curve_profile_id||p.curve_profile_id===linkedCurve?.id));
  const cocaine = isCocaineName([sub?.name,sub?.generic,v.substance_name].filter(Boolean).join(" "));
  const cocainePreview = cocaine ? cocaineSampleMetadata(String(v.amount??""),String(v.unit??""),sampleGrade,purityStatus,purityInput) : null;
  const doseCategory = classifyDocumentaryDose(String(v.amount??""),String(v.unit??""),String(v.route??""),v.formulation_id??null,sub?.advanced);
  const alcohol = isAlcoholSubstance(sub?.name ?? v.substance_name);
  const ethanol = alcohol ? calculateAlcoholEthanol(v.alcohol_consumed_volume_ml ?? null, v.alcohol_abv_percent ?? null) : null;
  const selection:TreatmentSelection={version:1,patientId:account.patient?.id??"",mode:treatmentMode,medicationId:treatmentMode==="manual"?manualTreatment||null:null,note:treatmentNote.trim()};
  const treatmentMatch=matchTreatmentExposure({...v,meal_context:withTreatmentSelection(v.meal_context,selection)},inventory.data?.medications??[],{
    patientId:account.patient?.id??"",formulations:ws.formulations,now:new Date(),timeZone:localTimeZone(),
  });
  const recognizedTreatment=inventory.data?.medications.find(m=>m.id===treatmentMatch.medicationId);

  const pickSubstance = (text: string) => {
    const resolved = resolveSubstanceForExposure(ws, text);
    const match=resolved.substance, form=resolved.formulation;
    const isCoc = isCocaineName(match?.name??text);
    set({ substance_name: match?.name ?? text, substance_id: match?.id ?? null,
      formulation:form?exposureFormulationLabel(match,form):isCoc?"cocaína pó intranasal":"",
      formulation_id:form?.id??null,
      route:form?.route||(isCoc?"Intranasal":"Oral"), unit:preferredExposureUnit(match) });
    if(resolved.ambiguity)toast.error("Há múltiplas fichas ativas equivalentes. Selecione uma sem ambiguidade no cadastro.");
  };
  const save = async () => {
    if(saveLock.current||saving)return;
    if(pendingMetadata){
      saveLock.current=true;setSaving(true);
      try{
        const active=await requireAccountPatient();
        if(active.id!==pendingMetadata.patientId)throw new Error("Volte ao prontuário original para concluir este registro.");
        if(!pendingMetadata.updatedAt)throw new Error("A exposição foi salva sem uma revisão verificável. Abra o registro salvo para revisar seu contexto.");
        const confirmed=await mutate(()=>updateRow("dose_entries",pendingMetadata.doseId,{meal_context:pendingMetadata.mealContext},pendingMetadata.updatedAt!));
        if(!contextPersisted((confirmed as DoseRow).meal_context,pendingMetadata.mealContext))throw new Error("O contexto não foi confirmado no registro salvo. Reabra a exposição para revisar.");
        setPendingMetadata(null);setOpen(false);toast.success("Contexto do tratamento salvo na exposição existente.");onSaved?.(confirmed as DoseRow,active.id);
      }catch(e){toast.error((e as Error).message);}finally{saveLock.current=false;setSaving(false);}
      return;
    }
    if(!draftPatientId.current||draftPatientId.current!==account.patient?.id){toast.error("O prontuário mudou. Feche e reabra a exposição antes de salvar.");return;}
    if(originalDose.current&&!originalDose.current.updated_at){toast.error("A revisão da exposição está indisponível. Reabra o registro antes de editar.");return;}
    if(identityLocked&&(v.substance_id!==originalDose.current?.substance_id||v.formulation_id!==originalDose.current?.formulation_id||v.formulation!==originalDose.current?.formulation)){
      toast.error("A identidade histórica do produto deve ser preservada. A via pode ser corrigida sem substituir o produto.");return;
    }
    if(treatmentMode==="manual"&&(inventory.isLoading||inventory.isError||!inventory.data?.medications.some(m=>m.id===manualTreatment&&m.patient_id===draftPatientId.current))){toast.error("Escolha um tratamento disponível neste prontuário ou use o reconhecimento automático.");return;}
    if (!String(v.substance_name ?? "").trim()) { toast.error("Informe a substância."); return; }
    if (!v.is_unknown_dose && !String(v.amount ?? "").trim()) { toast.error("Informe a quantidade ou marque 'quantidade desconhecida'."); return; }
    if ([v.meal_context?.caffeine_mg,v.meal_context?.caffeine_minutes].some(n=>n && (!Number.isFinite(Number(n)) || Number(n)<0))) {toast.error("Confira a dose e o intervalo da cafeína.");return;}
    if (cocaine && purityStatus !== "unknown" && parsePercent(purityInput) === null) {
      toast.error("Informe pureza válida entre 0% e 100%, ou marque pureza não estimada."); return;
    }
    const errs = validateExposure(doseRowToLog({ ...blank(), ...v } as DoseRow));
    if (errs.length) { toast.error(errs.join(" ")); return; }
    const priorObservations=v.meal_context?.exposure_observations;
    const observations:Record<string,Json|undefined>=priorObservations&&typeof priorObservations==="object"&&!Array.isArray(priorObservations)?{...priorObservations}:{};
    delete observations.cocaine;
    const mealContext:MealContext={...v.meal_context,
      treatment:{...selection,medicationId:treatmentMode==="manual"?manualTreatment:treatmentMode==="auto"?treatmentMatch.medicationId:null},
      exposure_observations:{...observations,version:1,perceivedIntensity:reportedIntensity,
        ...(cocaine?{cocaine:cocaineSampleMetadata(v.is_unknown_dose?"":String(v.amount??""),String(v.unit??""),sampleGrade,purityStatus,purityInput)}:{})} as unknown as Json,
    };
    const payload: Draft = {
      ...v, amount: v.is_unknown_dose ? "" : String(v.amount ?? "").trim(), timezone: localTimeZone(),
      meal_context:mealContext,
      alcohol_pure_ethanol_ml: ethanol?.ethanolML ?? null, alcohol_ethanol_grams: ethanol?.ethanolGrams ?? (alcohol ? null : v.alcohol_ethanol_grams ?? null),
    };
    for (const k of ["id", "user_id", "created_at", "updated_at", "effective_dose", "product_snapshot"] as const) delete payload[k];
    if (originalDose.current) payload.change_reason = reason || null;
    saveLock.current=true;
    setSaving(true);

    try {
      const { id: patientChoice } = await requireAccountPatient();
      if(draftPatientId.current!==patientChoice)throw new Error("O prontuário mudou. Reabra a exposição no perfil correto.");
      if (presetPatientId && presetPatientId !== patientChoice) throw new Error("Perfil indisponível.");
      const priorLink=originalDose.current?pq.data?.exposures.find(link=>link.dose_entry_id===originalDose.current!.id):null;
      if(priorLink&&priorLink.patient_id!==patientChoice)throw new Error("Esta exposição pertence a outro prontuário.");
      payload.session_id = originalDose.current?.session_id ?? preset?.session_id ?? null;
      if (!originalDose.current) {
        const saved = await mutate(()=>patientMutate(async()=>{
          return recordPatientDose(patientChoice,requestId.current,payload);
        }));
        // The RPC persists meal_context atomically. effective_dose belongs to the server calculation.
        // A legacy RPC that omits context is recoverable only against the returned row revision.
        let confirmed=saved;
        if(!contextPersisted(saved.meal_context,mealContext)){
          setPendingMetadata({doseId:saved.id,patientId:patientChoice,mealContext,updatedAt:saved.updated_at||null});
          if(!saved.updated_at)throw new Error("A exposição foi salva sem uma revisão verificável. Abra o registro salvo para revisar seu contexto.");
          confirmed=await mutate(()=>updateRow("dose_entries",saved.id,{meal_context:mealContext},saved.updated_at)) as DoseRow;
          if(!contextPersisted(confirmed.meal_context,mealContext))throw new Error("O contexto não foi confirmado no registro salvo. Reabra a exposição para revisar.");
        }
        setPendingMetadata(null);
        toast.success("Exposição registrada no prontuário.");setOpen(false);onSaved?.(confirmed as DoseRow,patientChoice);return;
      }
      const editing=originalDose.current;
      const saved = await mutate(() => updateRow("dose_entries", editing.id, payload,editing.updated_at));
      if(!contextPersisted((saved as DoseRow).meal_context,mealContext)){
        setPendingMetadata({doseId:saved.id,patientId:patientChoice,mealContext,updatedAt:saved.updated_at||null});
        throw new Error("A exposição foi atualizada, mas o contexto não foi confirmado. Revise antes de concluir.");
      }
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
      toast.error((e as Error).message);
    } finally {
      saveLock.current=false;
      setSaving(false);
    }
  };
  const compat = curves.filter((c) => (!v.route || normalize(c.route) === normalize(v.route)));

  return (
    <Dialog open={open} onOpenChange={next => { if (!saving&&!saveLock.current) setOpen(next); }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle className="font-serif text-xl">{dose ? "Editar exposição" : "Registrar exposição"}</DialogTitle></DialogHeader>
        {pendingMetadata?<div role="status" className="space-y-2 rounded-lg border p-3 text-sm"><p>A exposição já foi registrada. Conclua o salvamento do contexto; tentar novamente não cria outra dose. Uma edição posterior impede a substituição desse contexto.</p><Button variant="outline" disabled={saving} onClick={()=>{setPendingMetadata(null);setOpen(false);}}>Encerrar sem aplicar este contexto</Button></div>:<fieldset disabled={saving} className="grid min-w-0 gap-3 md:grid-cols-2">
          <Field label="Substância" hint={v.substance_id ? "Vinculada à ficha." : v.substance_name ? "Sem ficha correspondente — será salva como texto." : undefined}>
            <Input aria-label="Substância da exposição" disabled={identityLocked} list="dose-subs" value={v.substance_name ?? ""} onChange={(e) => pickSubstance(e.target.value)} placeholder="Digite ou escolha" />
            <datalist id="dose-subs">{ws.substances.filter((s) => !s.archived).map((s) => <option key={s.id} value={s.name} />)}</datalist>
          </Field>
          <Field label="Data e horário" hint={`Fuso: ${localTimeZone()}`}><Input type="datetime-local" value={toLocalInput(v.at)} onChange={(e) => e.target.value && set({ at: fromLocalInput(e.target.value) })} /></Field>
          <Field label="Quantidade digitada">
            <div className="flex gap-2">
              <Input inputMode="decimal" disabled={v.is_unknown_dose} value={v.amount ?? ""} onChange={(e) => set({ amount: e.target.value })} placeholder="sem sugestão" />
              <Input className="w-32" list="dose-units" value={v.unit ?? ""} onChange={(e) => set({ unit: e.target.value })} />
              <datalist id="dose-units">{[...new Set([...UNITS,...(selectedProduct?[unit]:[])])].map((u) => <option key={u} value={u} />)}</datalist>
            </div>
            <p className="mt-1 text-xs text-muted-foreground" data-testid="documentary-dose-band">
              Categoria documental: <strong>{cocaine ? "Sem faixa clínica validada para classificação toxicológica" : doseCategory.label}</strong>. {cocaine ? "A massa da amostra não permite inferir dose ativa ou toxicidade." : doseCategory.reason}
            </p>
            {!cocaine && doseCategory.valid && <p className="mt-1 text-xs text-muted-foreground">Fonte: {doseCategory.source}</p>}
          </Field>
          <div className="flex flex-col justify-end gap-2 text-sm">
            <label className="flex items-center gap-2"><Checkbox checked={!!v.is_unknown_dose} onCheckedChange={(c) => set({ is_unknown_dose: !!c, amount: c ? "" : v.amount })} />Quantidade desconhecida</label>
            <label className="flex items-center gap-2"><Checkbox checked={!!v.is_dose_estimate} onCheckedChange={(c) => set({ is_dose_estimate: !!c })} />Quantidade estimada</label>
          </div>
          <div className="rounded-md border p-3 text-sm md:col-span-2">
            <label className="font-medium" htmlFor="dose-reported-intensity">Intensidade percebida após a exposição (autorrelato, não classificação de segurança)</label>
            <select id="dose-reported-intensity" className="mt-1 h-9 w-full rounded border bg-background px-2"
              value={reportedIntensity} onChange={e=>setReportedIntensity(e.target.value as ReportedIntensity)}>
              {INTENSITY_OPTIONS.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}
            </select>
            <p className="mt-1 text-xs text-muted-foreground">Sem faixas de dose validadas para esta via e formulação, não é possível classificar automaticamente a quantidade como fraca, comum, perigosa ou segura. Sintomas e risco são dimensões distintas.</p>
          </div>
          {cocaine && <div className="grid gap-3 rounded-md border p-3 md:col-span-2 sm:grid-cols-2" data-testid="cocaine-purity-fields">
            <Field label="Composição / grau declarado" hint="Relato de composição não comprova identidade química ou pureza.">
              <select className="h-9 w-full rounded border bg-background px-2" value={sampleGrade} onChange={e=>setSampleGrade(e.target.value)}>
                {["Composição não informada","Cloridrato (relatado)","Base (relatada)","Amostra analisada em laboratório","Outra / indeterminada"].map(x=><option key={x} value={x}>{x}</option>)}
              </select>
            </Field>
            <Field label="Pureza" hint="Estimativa de composição, não biodisponibilidade.">
              <select className="h-9 w-full rounded border bg-background px-2" value={purityStatus} onChange={e=>setPurityStatus(e.target.value as PurityStatus)}>
                <option value="unknown">Pureza não estimada</option>
                <option value="reported">Pureza estimada / relatada (%)</option>
                <option value="laboratory">Pureza informada por laboratório (%)</option>
              </select>
            </Field>
            {purityStatus !== "unknown" && <Field label="Percentual de pureza (%)">
              <Input inputMode="decimal" value={purityInput} onChange={e=>setPurityInput(e.target.value)} placeholder="0 a 100" />
            </Field>}
            <div className="sm:col-span-2 text-xs" role="status">
              {cocainePreview && <p>{formatCocaineExposure(cocainePreview)}.</p>}
              <p className="text-muted-foreground">A massa digitada continua sendo a massa original da amostra. Pureza não estimada mantém a dose nominal para o diário, mas nunca assume 100% de substância ativa. Concentração plasmática e risco individual não são calculados a partir desse percentual.</p>
            </div>
          </div>}
          <Field label="Via de administração" hint="Via e tipo de liberação (IR/XR) são dimensões independentes.">
            {isMethylphenidate(sub) && <div className="mb-2 flex gap-2">{["Oral","Intranasal"].map(route=><Button type="button" key={route} size="sm"
              variant={canonicalExposureRoute(v.route||"")===canonicalExposureRoute(route)?"default":"outline"}
              onClick={()=>set({route})}>{route}</Button>)}</div>}
            <Input aria-label="Via de administração" list="dose-routes" value={v.route ?? ""} onChange={e=>set({route:e.target.value})}/>
            <datalist id="dose-routes">{ROUTES.map(r=><option key={r} value={r}/>)}</datalist>
          </Field>
          <Field label="Apresentação e liberação" hint={isMethylphenidate(sub) ? "IR significa liberação imediata do comprimido, não via de uso." : undefined}>
            <select aria-label="Apresentação cadastrada" className="h-10 w-full rounded border bg-background px-2" value={v.formulation_id??""} disabled={identityLocked} onChange={e=>{
              const f=forms.find(x=>x.id===e.target.value);
              set({formulation_id:f?.id??null,formulation:f?exposureFormulationLabel(sub,f):"",product_snapshot:null});
            }}><option value="">Sem vínculo · informar descrição</option>{forms.map(f=><option key={f.id} value={f.id}>{f.label} · {f.strength||f.presentation} · via de referência: {f.route||"não informada"}</option>)}</select>
            {!v.formulation_id&&<Input disabled={identityLocked} aria-label="Descrição da apresentação" value={v.formulation??""} onChange={e=>set({formulation:e.target.value})}/>}
            {identityLocked&&<p className="mt-2 text-xs text-muted-foreground">Esta exposição preserva a versão histórica do produto. É possível corrigir a via real, data, quantidade e contexto. Se o produto estiver incorreto, arquive o registro e registre a exposição substituta, sem manter ambos como tomadas realizadas.</p>}
            {selectedProduct&&conversion?.value!=null&&!v.is_unknown_dose&&<p className="mt-2 text-xs">Conversão da quantidade registrada · {Number(conversion.value.toPrecision(5))} {["mg","g","µg","mcg"].includes(v.unit??"")?unit:"mg"}. {conversion.reason}</p>}
          </Field>
          {v.substance_name&&<section className="space-y-3 rounded-lg border bg-muted/20 p-3 md:col-span-2" aria-label="Relação com o tratamento">
            <h3 className="text-sm font-semibold">Relação com o tratamento</h3>
            <p className="text-xs text-muted-foreground">O reconhecimento usa o tratamento cadastrado e esta exposição. Não é necessário marcar uso contínuo.</p>
            <label className="block text-xs">Como relacionar esta exposição?
              <select className="mt-1 h-10 w-full rounded border bg-background px-2" value={treatmentMode} onChange={e=>setTreatmentMode(e.target.value as TreatmentSelection["mode"])}>
                <option value="auto">Reconhecer automaticamente</option><option value="manual">Escolher um tratamento</option><option value="unlinked">Manter sem vínculo com tratamento</option>
              </select>
            </label>
            {treatmentMode==="manual"&&<label className="block text-xs">Tratamento deste prontuário
              <select className="mt-1 h-10 w-full rounded border bg-background px-2" value={manualTreatment} onChange={e=>setManualTreatment(e.target.value)}>
                <option value="">Selecione o tratamento</option>{(inventory.data?.medications??[]).map(m=><option key={m.id} value={m.id}>{m.medication_name} · {m.formulation} · {m.route} · {m.status}</option>)}
              </select>
            </label>}
            {inventory.isLoading?<p className="text-xs" role="status">Consultando tratamentos…</p>:inventory.isError?<div className="text-xs"><p>Não foi possível consultar os tratamentos. No modo automático, a exposição pode ser registrada e conciliada quando o cadastro carregar.</p><Button type="button" size="sm" variant="outline" onClick={()=>void inventory.refetch()}>Tentar novamente</Button></div>:<div className="space-y-1 text-xs" role="status">
              <p className="font-medium">{recognizedTreatment?"Tratamento reconhecido: "+recognizedTreatment.medication_name:treatmentMatch.status==="ambiguous"?"Mais de um tratamento possível; escolha o correspondente.":treatmentMatch.reasons[0]}</p>
              {recognizedTreatment&&<p>{recognizedTreatment.prescribed_dose} · {recognizedTreatment.formulation} · {recognizedTreatment.route}</p>}
              {treatmentMatch.findings.map((item,index)=><p key={item.code+index}><strong>{item.label}:</strong> {item.detail}</p>)}
            </div>}
            <label className="block text-xs">Contexto ou motivo da correção (opcional)<Input maxLength={1500} value={treatmentNote} onChange={e=>setTreatmentNote(e.target.value)} placeholder="Ex.: ajuste orientado, registro excepcional ou correção de vínculo"/></label>
            <p className="text-xs text-muted-foreground">Diferenças de quantidade, apresentação ou via são informações para revisão. Não mudam a quantidade digitada nem estabelecem diagnóstico de uso problemático.</p>
          </section>}
          {v.substance_id&&<div data-testid="dose-linked-profile" className="rounded-lg border bg-muted/25 p-2 text-xs md:col-span-2">
            <strong>Integração farmacológica desta administração</strong>
            <p className="mt-1">{linkedCurve
             ? "Perfil compatível: "+(linkedCurve.label||linkedCurve.formulation||linkedCurve.route)+"."
             : communityReference?"Sem perfil PK/PD pessoal unívoco para esta administração. Há uma referência comunitária disponível para a curva diária."
             : "Sem perfil PK/PD unívoco para esta via, formulação e liberação. Os registros permanecem válidos, mas o gráfico exigirá conferir o vínculo."}</p>
            {linkedCurve&&<p>PK relativa visual: {linkedPk?"Tmax/t½ suficientes para proxy ilustrativo":"parâmetros incompletos ou modelo não aplicável"}.
              {" "}Fases pessoais de efeitos: {linkedPhases?"onset, subida, pico e offset disponíveis":"cronologia incompleta"}.
              {" "}Perfis PD específicos compatíveis: {linkedPd.length}. A presença destes campos não implica concentração ou resposta individual validada.</p>}
            {communityReference&&<p className="mt-2" data-testid="dose-community-reference"><strong>Referência visual comunitária disponível.</strong>{" "}
              A curva diária usa tempos editoriais de início, subida, pico e declínio para esta via e apresentação, sem estimar concentração plasmática ou intensidade individual.{" "}
              <a className="underline" href={communityReference.source} target="_blank" rel="noreferrer">Fonte: PsychonautWiki / Journal</a>.
            </p>}
          </div>}
          {isMethylphenidate(sub)&&canonicalExposureRoute(v.route||"")==="intranasal"&&
            <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-xs md:col-span-2">
              <strong>Metilfenidato por via intranasal (não aprovada).</strong> A via é apenas documental e não determina o tipo de liberação do produto.
              Uma curva quantitativa exige evidência específica para a apresentação e a via; o Tmax oral não pode ser reutilizado.
              <a className="underline" href="https://pubmed.ncbi.nlm.nih.gov/12927656/" target="_blank" rel="noreferrer">Estudo humano por via intranasal</a>. Pode produzir lesão de mucosa e toxicidade sistêmica e elevar o risco de uso problemático.
            </p>}
          {v.substance_id && <p className="text-xs text-muted-foreground md:col-span-2">
            {communityReference?"Via documentada com referência comunitária de efeitos disponível. Esses tempos editoriais não representam uma curva PK.":compat.length
              ? "Perfis PK para esta via: "+compat.map(c=>c.label||c.formulation).join("; ")+". A curva só é gerada quando via e formulação são compatíveis."
              : "Via documentada sem perfil PK específico validado. Administração aparece como evento, sem curva numérica."}
          </p>}
          {alcohol && <>
            <Field label="Bebida"><Input value={v.alcohol_beverage_name ?? ""} onChange={(e) => set({ alcohol_beverage_name: e.target.value })} /></Field>
            <Field label="Teor alcoólico (% v/v)"><Input inputMode="decimal" value={v.alcohol_abv_percent ?? ""} onChange={(e) => set({ alcohol_abv_percent: e.target.value === "" ? null : Number(e.target.value.replace(",", ".")) })} /></Field>
            <Field label="Volume consumido (mL)"><Input inputMode="decimal" value={v.alcohol_consumed_volume_ml ?? ""} onChange={(e) => set({ alcohol_consumed_volume_ml: e.target.value === "" ? null : Number(e.target.value.replace(",", ".")) })} /></Field>
            <Field label="Etanol (calculado)"><p className="font-data pt-2 text-sm">{ethanol ? `${ethanol.ethanolML.toFixed(1)} mL ≈ ${ethanol.ethanolGrams.toFixed(1)} g` : "—"}</p><p className="text-[11px] text-muted-foreground">Não estima alcoolemia nem comprometimento.</p></Field>
          </>}
          <Field label="Alimentação antes da tomada"><select className="w-full" value={v.meal_context?.state??""} onChange={e=>set({meal_context:{...v.meal_context,state:e.target.value,type:undefined,minutes_before:undefined}})}><option value="">Não informado</option><option>Em jejum</option><option>Após refeição</option></select></Field>
          {v.meal_context?.state==="Após refeição" && <>
            <Field label="Tipo de refeição"><select value={v.meal_context.type??""} onChange={e=>set({meal_context:{...v.meal_context,type:e.target.value}})}><option value="">Não informado</option>{["Lanche leve","Refeição habitual","Refeição completa","Refeição rica em gordura"].map(x=><option key={x}>{x}</option>)}</select></Field>
            <Field label="Tempo desde a refeição (min)"><Input type="number" min="0" value={v.meal_context.minutes_before??""} onChange={e=>set({meal_context:{...v.meal_context,minutes_before:e.target.value}})}/></Field></>}
          <Field label="Sensação no estômago"><select value={v.stomach_fullness??""} onChange={e=>set({stomach_fullness:e.target.value||null})}><option value="">Não informada</option>{[...new Set(["Vazio","Leve","Pouco cheio","Cheio",v.stomach_fullness].filter(Boolean))].map(x=><option key={x}>{x}</option>)}</select></Field>
          <Field label="Contexto"><Input value={v.context ?? ""} onChange={(e) => set({ context: e.target.value })} placeholder="Outros detalhes da tomada" /></Field>
          <Field label="Origem da informação"><select className="h-9 w-full rounded-md border border-input bg-card px-2 text-sm" value={v.information_origin ?? "relatado"} onChange={(e) => set({ information_origin: e.target.value })}>{DATA_NATURES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select></Field>
          <Field label="Consumiu café ou outra cafeína antes da tomada?"><select value={v.meal_context?.caffeine??""} onChange={e=>set({meal_context:{...v.meal_context,caffeine:e.target.value,caffeine_mg:undefined,caffeine_minutes:undefined}})}><option value="">Não informado</option><option>Sim</option><option>Não</option></select></Field>
          {v.meal_context?.caffeine==="Sim"&&<>
            <Field label="Cafeína estimada (mg)" hint="Deixe em branco se desconhecida."><Input type="number" min="0" value={v.meal_context.caffeine_mg??""} onChange={e=>set({meal_context:{...v.meal_context,caffeine_mg:e.target.value}})}/></Field>
            <Field label="Quantos minutos antes?"><Input type="number" min="0" value={v.meal_context.caffeine_minutes??""} onChange={e=>set({meal_context:{...v.meal_context,caffeine_minutes:e.target.value}})}/></Field></>}
          <Field label="Rótulo de origem"><Input value={v.source_label ?? ""} onChange={(e) => set({ source_label: e.target.value })} placeholder="ex.: anotado em papel" /></Field>
          {dose && <details className="md:col-span-2"><summary>Acompanhamento após a tomada</summary>          <Field label="Sintomas"><Textarea rows={2} value={v.symptoms ?? ""} onChange={(e) => set({ symptoms: e.target.value })} /></Field>
          <Field label="Efeitos observados (texto)"><Textarea rows={2} value={v.effects ?? ""} onChange={(e) => set({ effects: e.target.value })} /></Field>
{v.tolerance_context && <p>Tolerância registrada anteriormente · {v.tolerance_context}</p>}</details>}
          <Field label="Notas"><Textarea rows={2} value={v.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} /></Field>
          <Field label="Tags"><ListInput value={v.tags ?? []} onChange={(t) => set({ tags: t })} /></Field>
          <div className="flex flex-col justify-end gap-2 text-sm">
            <label className="flex items-center gap-2"><Checkbox checked={!!v.hidden_in_timeline} onCheckedChange={(c) => set({ hidden_in_timeline: !!c })} />Ocultar das curvas</label>
          </div>
          {dose && <Field label="Motivo da correção (opcional)" className="md:col-span-2"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
        </fieldset>}
        <DialogFooter><Button variant="outline" disabled={saving} onClick={() => setOpen(false)}>Cancelar</Button><Button disabled={saving} onClick={save}>{saving ? "Salvando…" : pendingMetadata?"Concluir contexto":"Salvar"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

