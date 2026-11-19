import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/pacientes/$patientId")({
  beforeLoad: ({ location }) => {
    const hash = location.hash.replace(/^#/, "");
    if (hash === "curvas") throw redirect({ to: "/curvas", replace: true });
    if (hash === "interpretacao") throw redirect({ to: "/interpretacao-clinica", replace: true });
    throw redirect({ to: "/configuracoes", replace: true });
  },
});