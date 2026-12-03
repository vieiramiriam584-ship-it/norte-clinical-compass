import { useMemo } from "react";
import { EMPTY_WORKSPACE, useWorkspace } from "./workspace";
import { toAppData } from "./adapter";
import { resolveExposureData } from "@/lib/engine/exposure-resolution";
import { usePatientWorkspace } from "./patients";
import { resolveAccountPatient, scopePatientWorkspace } from "./patient-scope";
import { useLibrary, payloadOf } from "@/lib/library/service";
import { supplementLibraryProfiles } from "@/lib/pharma/library-curve-bridge";
import { supplementCuratedEffects } from "@/lib/pharma/curated-pharmacology";

/** Workspace normalizado + visão para os motores herdados, compartilhados por todas as telas. */
export function useApp() {
  const q = useWorkspace();
  const p = usePatientWorkspace();
  const library = useLibrary();
  const accountWs = q.data ?? EMPTY_WORKSPACE;
  const patient = resolveAccountPatient(p.data?.patients ?? [], accountWs.profile?.settings);
  const ws = useMemo(() => scopePatientWorkspace(accountWs, p.data ?? { patients: [], exposures: [], checkins: [] }, patient), [accountWs, p.data, patient]);
  const data = useMemo(() => {
    const local=toAppData(ws);
    const globalBySlug=new Map((library.data?.substances??[]).map(l=>[l.slug,l]));
    const links=new Map(ws.substances.map(s=>[s.id,s.library_slug]));
    const resolved=resolveExposureData({...local,substances:local.substances.map(s=>{
      const slug=links.get(s.id), ref=slug?globalBySlug.get(slug):undefined;
      return ref && !s.archived ? supplementLibraryProfiles(s,payloadOf(ref)) : s;
    })}).data;
    return {...resolved,substances:resolved.substances.map(supplementCuratedEffects)};
  }, [ws,library.data]);
  return { ws, accountWs, patient, data, isLoading: q.isLoading || p.isLoading, error: (q.error ?? p.error) as Error | null,
    refetch: async () => { await Promise.all([q.refetch(), p.refetch(),library.refetch()]); }, ready: Boolean(q.data && p.data) };
}
