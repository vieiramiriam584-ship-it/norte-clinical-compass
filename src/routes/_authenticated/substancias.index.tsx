import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, LoadingBlock } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/substancias/")({
  head: () => ({ meta: [{ title: "Substâncias — Norte Clinical Sync" }] }),
  component: () => (<div><PageHeader title="Substâncias" /><LoadingBlock label="Módulo em construção" /></div>),
});
