import { createFileRoute, Outlet, useLocation } from "@tanstack/react-router";

import { AccountProfile } from "@/components/patients/AccountProfile";

export const Route=createFileRoute("/_authenticated/pacientes")({component:PatientsLayout});

export function PatientsLayout() {
  const pathname = useLocation({ select: location => location.pathname });
  return pathname.replace(/\/$/, "") === "/pacientes" ? <AccountProfile/> : <Outlet/>;
}
