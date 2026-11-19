import { useMemo } from "react";
import { EMPTY_WORKSPACE, useWorkspace } from "./workspace";
import { toAppData } from "./adapter";
import { resolveExposureData } from "@/lib/engine/exposure-resolution";
import { usePatientWorkspace } from "./patients";
import { resolveAccountPatient, scopePatientWorkspace } from "./patient-scope";

/** Workspace normalizado + visão para os motores herdados, compartilhados por todas as telas. */
export function useApp() {
  const q = useWorkspace();
  const p = usePatientWorkspace();
  const accountWs = q.data ?? EMPTY_WORKSPACE;
  const patient = resolveAccountPatient(p.data?.patients ?? [], accountWs.profile?.settings);
  const ws = useMemo(() => scopePatientWorkspace(accountWs, p.data ?? { patients: [], exposures: [], checkins: [] }, patient), [accountWs, p.data, patient]);
  const data = useMemo(() => resolveExposureData(toAppData(ws)).data, [ws]);
  return { ws, accountWs, patient, data, isLoading: q.isLoading || p.isLoading, error: (q.error ?? p.error) as Error | null,
    refetch: async () => { await Promise.all([q.refetch(), p.refetch()]); }, ready: Boolean(q.data && p.data) };
}
