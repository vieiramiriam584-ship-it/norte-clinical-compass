import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, LoadingBlock } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/substancias/$id")({
  head: () => ({ meta: [{ title: "Ficha da substância — Norte Clinical Sync" }] }),
  component: () => (<div><PageHeader title="Ficha da substância" /><LoadingBlock label="Módulo em construção" /></div>),
});
