import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, LoadingBlock } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/sinais-vitais")({
  head: () => ({ meta: [{ title: "Sinais vitais — Norte Clinical Sync" }] }),
  component: () => (<div><PageHeader title="Sinais vitais" /><LoadingBlock label="Módulo em construção" /></div>),
});
