import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, LoadingBlock } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/interacoes")({
  head: () => ({ meta: [{ title: "Interações — Norte Clinical Sync" }] }),
  component: () => (<div><PageHeader title="Interações" /><LoadingBlock label="Módulo em construção" /></div>),
});
