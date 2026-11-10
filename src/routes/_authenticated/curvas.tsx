import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, LoadingBlock } from "@/components/kit";

export const Route = createFileRoute("/_authenticated/curvas")({
  head: () => ({ meta: [{ title: "Curvas PK/PD — Norte Clinical Sync" }] }),
  component: () => (<div><PageHeader title="Curvas PK/PD" /><LoadingBlock label="Módulo em construção" /></div>),
});
