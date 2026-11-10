import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, LoadingBlock } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/inteligencia")({
  head: () => ({ meta: [{ title: "Inteligência clínica — Norte Clinical Sync" }] }),
  component: () => (<div><PageHeader title="Inteligência clínica" /><LoadingBlock label="Módulo em construção" /></div>),
});
