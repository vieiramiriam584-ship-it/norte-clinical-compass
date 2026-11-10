import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, LoadingBlock } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/linha-do-tempo")({
  head: () => ({ meta: [{ title: "Linha do tempo — Norte Clinical Sync" }] }),
  component: () => (<div><PageHeader title="Linha do tempo" /><LoadingBlock label="Módulo em construção" /></div>),
});
