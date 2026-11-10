import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, LoadingBlock } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/fontes")({
  head: () => ({ meta: [{ title: "Fontes — Norte Clinical Sync" }] }),
  component: () => (<div><PageHeader title="Fontes" /><LoadingBlock label="Módulo em construção" /></div>),
});
