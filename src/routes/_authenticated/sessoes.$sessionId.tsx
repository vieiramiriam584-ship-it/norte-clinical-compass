import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/sessoes/$sessionId")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/resposta-ao-tratamento", search: { registro: params.sessionId }, replace: true });
  },
});
