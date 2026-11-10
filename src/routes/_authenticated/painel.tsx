import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, LoadingBlock } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/painel")({
  head: () => ({ meta: [{ title: "Visão geral — Norte Clinical Sync" }] }),
  component: () => (<div><PageHeader title="Visão geral" /><LoadingBlock label="Módulo em construção" /></div>),
});
