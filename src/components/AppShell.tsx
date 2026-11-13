import { useState } from "react";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Activity, BookOpen, Brain, Compass, FlaskConical, GitCompare, HeartPulse, LayoutDashboard, LibraryBig, LineChart,
  LogOut, Menu, Network, Settings, Syringe, UserRound, Clock3, Layers3, ClipboardList,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const NAV = [
  { to: "/painel", label: "Visão geral", icon: LayoutDashboard },
  { to: "/biblioteca", label: "Biblioteca farmacológica", icon: LibraryBig },
  { to: "/substancias", label: "Minhas substâncias", icon: FlaskConical },
  { to: "/diario", label: "Diário", icon: BookOpen },
  { to: "/exposicoes", label: "Exposições", icon: Syringe },
  { to: "/sessoes", label: "Sessões", icon: Layers3 },
  { to: "/curvas", label: "Gráficos e interações", icon: LineChart },
  { to: "/interacoes", label: "Interações", icon: Network },
  { to: "/sinais-vitais", label: "Sinais vitais", icon: HeartPulse },
  { to: "/linha-do-tempo", label: "Linha do tempo", icon: Clock3 },
  { to: "/inteligencia", label: "Inteligência clínica", icon: Brain },
  { to: "/interpretacao-clinica", label: "Interpretação clínica", icon: ClipboardList },
  { to: "/comparador", label: "Comparador", icon: GitCompare },
  { to: "/fontes", label: "Fontes", icon: LibraryBig },
  { to: "/perfil-clinico", label: "Perfil clínico", icon: UserRound },
  { to: "/configuracoes", label: "Dados e configurações", icon: Settings },
] as const;

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <nav className="flex flex-col gap-0.5">
      {NAV.map(({ to, label, icon: Icon }) => {
        const active = path === to || path.startsWith(to + "/");
        return (
          <Link
            key={to}
            to={to}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
              active ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
            )}
          >
            <Icon className={cn("size-4", active && "text-sidebar-primary")} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <Link to="/painel" className="flex items-center gap-2.5 px-3">
      <span className="grid size-8 place-items-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground"><Compass className="size-4" /></span>
      <span className="leading-tight">
        <span className="block font-serif text-lg font-semibold text-sidebar-accent-foreground">Norte</span>
        <span className="block font-data text-[10px] uppercase tracking-[0.18em] text-sidebar-foreground/70">Clinical Sync</span>
      </span>
    </Link>
  );
}

export function AppShell() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const signOut = async () => {
    await supabase.auth.signOut();
    navigate({ to: "/auth" });
  };
  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col gap-6 overflow-y-auto bg-sidebar py-5 lg:flex">
        <Brand />
        <div className="flex-1 px-2"><NavList /></div>
        <div className="px-3">
          <button onClick={signOut} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent/60">
            <LogOut className="size-4" /> Sair
          </button>
          <p className="mt-3 px-3 text-[10px] leading-snug text-sidebar-foreground/50">
            <Activity className="mr-1 inline size-3" />Apoio informativo; não substitui avaliação clínica.
          </p>
        </div>
      </aside>
      <div className="min-w-0">
        <div className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-background/95 px-4 py-2 backdrop-blur lg:hidden">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild><Button variant="ghost" size="icon" aria-label="Abrir menu"><Menu /></Button></SheetTrigger>
            <SheetContent side="left" className="w-72 border-sidebar-border bg-sidebar p-0 py-5">
              <div className="flex h-full flex-col gap-6">
                <Brand />
                <div className="flex-1 overflow-y-auto px-2"><NavList onNavigate={() => setOpen(false)} /></div>
                <button onClick={signOut} className="mx-3 flex items-center gap-2 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80"><LogOut className="size-4" />Sair</button>
              </div>
            </SheetContent>
          </Sheet>
          <span className="font-serif text-lg font-semibold">Norte</span>
          <span className="w-9" />
        </div>
        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
