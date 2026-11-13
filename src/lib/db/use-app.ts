import { useMemo } from "react";
import { EMPTY_WORKSPACE, useWorkspace } from "./workspace";
import { toAppData } from "./adapter";
import { resolveExposureData } from "@/lib/engine/exposure-resolution";

/** Workspace normalizado + visão para os motores herdados, compartilhados por todas as telas. */
export function useApp() {
  const q = useWorkspace();
  const ws = q.data ?? EMPTY_WORKSPACE;
  const data = useMemo(() => resolveExposureData(toAppData(ws)).data, [ws]);
  return { ws, data, isLoading: q.isLoading, error: q.error as Error | null, refetch: q.refetch, ready: Boolean(q.data) };
}
