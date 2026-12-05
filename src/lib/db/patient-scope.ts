import type { Patient, PatientWorkspace } from "./patients";
import type { Workspace } from "./workspace";

export function patientSettings(settings: unknown): Record<string, unknown> {
  return settings && typeof settings === "object" && !Array.isArray(settings) ? settings as Record<string, unknown> : {};
}

/** A missing/archived saved identity fails closed, never falls back to another person. */
export function resolveAccountPatient(patients: Patient[], settings: unknown): Patient | null {
  const s = patientSettings(settings);
  const active = patients.filter(p => !p.archived);
  if (Object.hasOwn(s, "active_patient_id")) return active.find(p => p.id === s.active_patient_id) ?? null;
  return active.length === 1 ? active[0] ?? null : null;
}

/** Unlinked account history is included only after an explicit identity confirmation. */
export function scopePatientWorkspace(ws: Workspace, pw: PatientWorkspace, patient: Patient | null): Workspace {
  const includeUnlinked = Boolean(patient && patientSettings(ws.profile?.settings).account_history_patient_id === patient.id);
  const doseLinks = new Map(pw.exposures.map(l => [l.dose_entry_id, l.patient_id]));
  const checkLinks = new Map(pw.checkins.map(l => [l.checkin_id, l.patient_id]));
  const belongs = (owner: string | undefined) => Boolean(patient && (owner === patient.id || (!owner && includeUnlinked)));
  const doses = ws.doses.filter(d => belongs(doseLinks.get(d.id)));
  const doseIds = new Set(doses.map(d => d.id));
  const checkins = ws.checkins.filter(c => belongs(checkLinks.get(c.id) ?? (typeof patientSettings(c.sleep).patient_id==="string" ? String(patientSettings(c.sleep).patient_id) : undefined)));
  const checkIds = new Set(checkins.map(c => c.id));
  // A shared session containing another patient's exposure is never shown.
  const foreignSessions = new Set(ws.doses.filter(d => doseLinks.has(d.id) && doseLinks.get(d.id) !== patient?.id).map(d => d.session_id));
  const sessionIds = new Set(doses.map(d => d.session_id));
  const chartEntries=ws.journal.filter(j=>!j.archived && j.source_system==="patient_chart_v1" && patient && patientSettings(j.legacy_payload).patient_id===patient.id);
  const journal = ws.journal.filter(j=>j.source_system!=="patient_chart_v1").filter(j => !foreignSessions.has(j.id) && (j.source_system==="mood_diary" ? Boolean(patient && patientSettings(j.legacy_payload).patient_id===patient.id) : includeUnlinked || sessionIds.has(j.id)));
  const journalIds = new Set(journal.map(j => j.id));
  const symptoms = ws.symptoms.filter(s =>
    (s.dose_entry_id ? doseIds.has(s.dose_entry_id) : s.checkin_id ? checkIds.has(s.checkin_id) : s.journal_entry_id ? journalIds.has(s.journal_entry_id) : includeUnlinked));
  const vitalIds = new Set([...checkins.map(c => c.vital_sign_id), ...symptoms.map(s => s.vital_sign_id)]);
  const excludedVitals = new Set([
    ...ws.checkins.filter(c => !checkIds.has(c.id)).map(c => c.vital_sign_id),
    ...ws.symptoms.filter(s => !symptoms.includes(s)).map(s => s.vital_sign_id),
  ]);
  const vitals = ws.vitals.filter(v => {
    if (excludedVitals.has(v.id)) return false;
    const link = patientSettings(patientSettings(v.legacy_payload).norte_exposure_review);
    if (Object.hasOwn(link,"patient_id") || Object.hasOwn(link,"dose_id")) {
      return Boolean(patient && link.patient_id === patient.id && typeof link.dose_id === "string" && doseIds.has(link.dose_id));
    }
    return includeUnlinked || vitalIds.has(v.id);
  });
  return { ...ws, chartEntries, scopedTargets: patient ? {patientId:patient.id,values:patientSettings(patientSettings(ws.profile?.settings).patientTreatmentTargets)[patient.id]} : undefined, doses, checkins, journal, symptoms, vitals,
    orthostatics: ws.orthostatics.filter(o => vitals.some(v => v.orthostatic_id === o.id)),
    tolerance: includeUnlinked ? ws.tolerance : [], profile: includeUnlinked ? ws.profile : null,
    assessments: ws.assessments.filter(a => {
      const owner = patientSettings(a.snapshot).patient_id;
      if (!patient || (owner && owner !== patient.id)) return false;
      if (!a.dose_entry_ids.length) return owner === patient.id || includeUnlinked;
      return a.dose_entry_ids.every(id => doseIds.has(id));
    }),
  };
}
