import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, LoadingBlock } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/perfil-clinico")({
  head: () => ({ meta: [{ title: "Perfil clínico — Norte Clinical Sync" }] }),
  component: () => (<div><PageHeader title="Perfil clínico" /><LoadingBlock label="Módulo em construção" /></div>),
});
