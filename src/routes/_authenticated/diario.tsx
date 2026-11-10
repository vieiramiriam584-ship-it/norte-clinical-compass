import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, LoadingBlock } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/diario")({
  head: () => ({ meta: [{ title: "Diário — Norte Clinical Sync" }] }),
  component: () => (<div><PageHeader title="Diário" /><LoadingBlock label="Módulo em construção" /></div>),
});
