import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, LoadingBlock } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/comparador")({
  head: () => ({ meta: [{ title: "Comparador — Norte Clinical Sync" }] }),
  component: () => (<div><PageHeader title="Comparador" /><LoadingBlock label="Módulo em construção" /></div>),
});
