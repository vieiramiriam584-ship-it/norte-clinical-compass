import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, LoadingBlock } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/configuracoes")({
  head: () => ({ meta: [{ title: "Dados e configurações — Norte Clinical Sync" }] }),
  component: () => (<div><PageHeader title="Dados e configurações" /><LoadingBlock label="Módulo em construção" /></div>),
});
