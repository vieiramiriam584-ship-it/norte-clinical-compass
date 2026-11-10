import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, LoadingBlock } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/exposicoes")({
  head: () => ({ meta: [{ title: "Exposições — Norte Clinical Sync" }] }),
  component: () => (<div><PageHeader title="Exposições" /><LoadingBlock label="Módulo em construção" /></div>),
});
