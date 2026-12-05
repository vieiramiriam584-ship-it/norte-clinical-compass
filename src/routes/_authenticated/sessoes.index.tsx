import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/sessoes/")({
  beforeLoad: () => { throw redirect({ to: "/resposta-ao-tratamento", replace: true }); },
});
