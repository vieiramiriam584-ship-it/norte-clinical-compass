import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { EmergencyBanner, Field, ListInput } from "@/components/kit";
import { requireAccountPatient } from "@/lib/db/account-patient";
import { insertRow, insertRows, updateRow, useMutate, type VitalRow } from "@/lib/db/workspace";
import { validateVitals, type VitalInput } from "@/lib/engine/vitals";
import { DATA_NATURES, EMERGENCY_SYMPTOMS, normalize, POSITIONS } from "@/lib/domain";
import { fromLocalInput, toLocalInput } from "@/lib/format";

const NUMS: Array<[keyof VitalInput, string, string]> = [["sys", "PA sistólica", "mmHg"], ["dia", "PA diastólica", "mmHg"], ["hr", "FC", "bpm"], ["rr", "FR", "irpm"], ["spo2", "SpO₂", "%"], ["temperature", "Temperatura", "°C"], ["glucose", "Glicemia", "mg/dL"]];
const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));

export function VitalDialog({ vital, trigger, preset, exposure }: { vital?: VitalRow; trigger: ReactNode; preset?: Partial<VitalRow>; exposure?: {id:string;patientId:string} }) {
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
        if (!vital && exposure) {
          const active=await requireAccountPatient();
          if(active.id!==exposure.patientId) throw new Error("O prontuário mudou. Reabra a medição na exposição selecionada.");
          payload.legacy_payload={norte_exposure_review:{patient_id:active.id,dose_id:exposure.id}};
        }
        const saved = vital ? await updateRow("vital_signs", vital.id, payload) : await insertRow("vital_signs", payload as never);
        if (!vital && (v.symptoms ?? []).length) await insertRows("symptom_records", (v.symptoms ?? []).map((s) => ({ symptom: s, at: saved.at, ...(exposure?{dose_entry_id:exposure.id}:{}), vital_sign_id: saved.id, data_nature: "relatado", certainty: "confirmado", category: "" })));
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

