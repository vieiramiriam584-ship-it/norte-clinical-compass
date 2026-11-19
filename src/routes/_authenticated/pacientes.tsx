import { createFileRoute, Navigate, Outlet, useLocation } from "@tanstack/react-router";

export const Route=createFileRoute("/_authenticated/pacientes")({component:PatientsLayout});

export function PatientsLayout() {
  const pathname = useLocation({ select: location => location.pathname });
  return pathname.replace(/\/$/, "") === "/pacientes" ? <Navigate to="/configuracoes" replace /> : <Outlet/>;
}