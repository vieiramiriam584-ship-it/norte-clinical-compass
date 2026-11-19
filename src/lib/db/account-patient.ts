import { useWorkspace, insertRow, updateRow, currentUser, fetchWorkspace } from "./workspace";
import { fetchPatientWorkspace, usePatientWorkspace } from "./patients";
import { patientSettings, resolveAccountPatient } from "./patient-scope";

export function useAccountPatient() {
  const w = useWorkspace();
  const p = usePatientWorkspace();
  const patient = resolveAccountPatient(p.data?.patients ?? [], w.data?.profile?.settings);
  return { patient, workspace: p.data, account: w.data, isLoading: w.isLoading || p.isLoading,
    error: w.error ?? p.error, ready: Boolean(w.data && p.data),
    refetch: async () => { await Promise.all([w.refetch(), p.refetch()]); } };
}

export async function selectAccountPatient(id: string | null, includeAccountHistory = false) {
  const [ws, pw] = await Promise.all([fetchWorkspace(), fetchPatientWorkspace()]);
  if (id && !pw.patients.some(p => p.id === id && !p.archived)) throw new Error("Perfil indisponível nesta conta.");
  const settings = { ...patientSettings(ws.profile?.settings), active_patient_id: id,
    account_history_patient_id: includeAccountHistory ? id : null };
  if (ws.profile) await updateRow("clinical_profiles", ws.profile.id, { settings: settings as never });
  else await insertRow("clinical_profiles", { user_id: (await currentUser()).id, settings: settings as never });
}

/** Resolve again at write time: never rely on stale UI state. */
export async function requireAccountPatient() {
  const [ws, pw] = await Promise.all([fetchWorkspace(), fetchPatientWorkspace()]);
  const patient = resolveAccountPatient(pw.patients, ws.profile?.settings);
  if (!patient) throw new Error("Defina o perfil da conta no menu Paciente antes de registrar dados clínicos.");
  return patient;
}
