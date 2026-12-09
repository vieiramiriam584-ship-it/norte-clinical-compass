import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Moon, Sun, Activity, BookOpen, Brain, Compass, Search, FlaskConical, GitCompare, HeartPulse, LayoutDashboard, LibraryBig, LineChart,
  LogOut, Network, Settings, Syringe, UserRound, Clock3, ChartNoAxesCombined, ClipboardList, Plus, Grip,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DoseDialog } from "@/components/doses/DoseDialog";
import { useApp } from "@/lib/db/use-app";
import { cn } from "@/lib/utils";

export const NAV = [
  { to: "/painel", label: "Visão geral", icon: LayoutDashboard },
  { to: "/pacientes", label: "Paciente", icon: UserRound },
  { to: "/biblioteca", label: "Biblioteca farmacológica", icon: LibraryBig },
  { to: "/substancias", label: "Minhas substâncias", icon: FlaskConical },
  { to: "/diario", label: "Diário do humor", icon: BookOpen },
  { to: "/diario-sono", label: "Diário do sono", icon: Moon },
  { to: "/exposicoes", label: "Exposições", icon: Syringe },
  { to: "/resposta-ao-tratamento", label: "Resposta ao tratamento", icon: ChartNoAxesCombined },
  { to: "/curvas", label: "Curvas PK/PD", icon: LineChart },
  { to: "/interacoes", label: "Interações", icon: Network },
  { to: "/sinais-vitais", label: "Sinais vitais", icon: HeartPulse },
  { to: "/linha-do-tempo", label: "Linha do tempo", icon: Clock3 },
  { to: "/interpretacao-clinica", label: "Inteligência clínica", icon: ClipboardList },
  { to: "/inteligencia", label: "Registro por texto (IA)", icon: Brain },
  { to: "/comparador", label: "Comparador", icon: GitCompare },
  { to: "/fontes", label: "Fontes", icon: LibraryBig },
  { to: "/configuracoes", label: "Dados e configurações", icon: Settings },
] as const;

/** Ações fixas da navegação inferior no celular; o restante fica no painel "Mais". */
const BOTTOM = [
  { to: "/painel", label: "Hoje", icon: LayoutDashboard },
  { to: "/exposicoes", label: "Exposições", icon: Syringe },
  { to: "/curvas", label: "Curvas", icon: LineChart },
  { to: "/interpretacao-clinica", label: "Clínica", icon: Brain },
] as const;

const isActive = (path: string, to: string) => path === to || path.startsWith(to + "/");

const groups = [
 {label:"Estação clínica",paths:["/painel","/interpretacao-clinica","/pacientes","/linha-do-tempo","/resposta-ao-tratamento"]},
 {label:"Registros",paths:["/exposicoes","/diario","/diario-sono","/sinais-vitais","/inteligencia"]},
 {label:"Farmacologia",paths:["/curvas","/interacoes","/comparador","/substancias","/biblioteca","/fontes"]},
 {label:"Sistema",paths:["/configuracoes"]},
];
function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [search,setSearch]=useState("");
  const matches=(label:string)=>label.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().includes(search.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim());
  return (
    <nav aria-label="Menu principal" className="flex flex-col gap-0.5">
      <label className="relative mx-2 mb-2 block"><Search className="absolute left-2.5 top-2.5 size-4 text-sidebar-foreground/70"/><input aria-label="Buscar módulo" placeholder="Buscar módulo…" value={search} onChange={e=>setSearch(e.target.value)} className="h-9 w-full rounded-lg border border-sidebar-border bg-sidebar-accent/30 pl-8 pr-2 text-sm text-sidebar-foreground placeholder:text-sidebar-foreground/60"/></label>
      {!NAV.some(n=>matches(n.label))&&<p className="px-3 py-2 text-xs">Nenhum módulo encontrado.</p>}
      {groups.filter(group=>group.paths.some(to=>NAV.some(n=>n.to===to&&matches(n.label)))).map(group=><div key={group.label} className="mb-2"><p className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/75">{group.label}</p>{group.paths.map(to=>NAV.find(n=>n.to===to)!).filter(n=>matches(n.label)).map(({ to, label, icon: Icon }) => {
        const active = isActive(path, to);
        return (
          <Link
            key={to}
            to={to}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-w-0 items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
              active ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
            )}
          >
            <Icon className={cn("size-4 shrink-0", active ? "text-sidebar-primary" : "text-sidebar-foreground/70")} />
            <span className="truncate">{label}</span>
          </Link>
        );
      })}</div>)}
    </nav>
  );
}

function Brand({ compact }: { compact?: boolean }) {
  return (
    <Link to="/painel" className={cn("flex min-w-0 items-center gap-2.5", !compact && "px-3")}>
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground"><Compass className="size-4" /></span>
      <span className="min-w-0 leading-tight">
        <span className={cn("block font-serif text-lg font-semibold", compact ? "text-foreground" : "text-sidebar-accent-foreground")}>Norte</span>
        {!compact && <span className="block font-data text-[10px] uppercase tracking-[0.18em] text-sidebar-foreground/70">Clinical Sync</span>}
      </span>
    </Link>
  );
}

/** Botão principal "Registrar exposição": reaproveita o formulário existente de exposição. */
function AddExposure({ variant }: { variant: "fab" | "sidebar" }) {
  const { ws, ready, patient } = useApp();
  const navigate=useNavigate();
  const button = variant === "fab" ? (
    <button
      type="button"
      disabled={!ready || !patient}
      aria-label="Registrar exposição"
      className="grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-[0_10px_30px_-8px_color-mix(in_oklab,var(--primary)_55%,transparent)] transition-transform active:scale-95 disabled:opacity-50"
    >
      <Plus className="size-6" />
    </button>
  ) : (
    <button
      type="button"
      disabled={!ready || !patient}
      className="flex w-full items-center justify-center gap-2 rounded-lg bg-sidebar-primary px-3 py-2.5 text-sm font-semibold text-sidebar-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
    >
      <Plus className="size-4" /> Registrar exposição
    </button>
  );
  if (!ready || !patient) return button;
  return <DoseDialog ws={ws} trigger={button} onSaved={()=>{
    navigate({to:"/curvas"});
  }} />;
}

export function AppShell() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [light, setLight] = useState(false);
  useEffect(() => {
    let preferred = false;
    try { preferred = localStorage.getItem("norte-theme-v1") === "light"; } catch { /* Theme remains available without storage. */ }
    document.documentElement.classList.toggle("light", preferred);
    document.documentElement.classList.toggle("dark", !preferred);
    setLight(preferred);
  }, []);
  const toggleTheme = () => {
    const next = !light;
    document.documentElement.classList.toggle("light", next);
    document.documentElement.classList.toggle("dark", !next);
    try { localStorage.setItem("norte-theme-v1", next ? "light" : "dark"); } catch { /* Keep the selection for this session. */ }
    setLight(next);
  };
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const current = NAV.find((n) => isActive(path, n.to));
  const moreActive = !BOTTOM.some((b) => isActive(path, b.to));
  const signOut = async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    navigate({ to: "/auth" });
  };
  return (
    <div className="min-h-dvh overflow-x-clip bg-background lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
      {/* Desktop: barra lateral escura */}
      <aside className="sticky top-0 hidden h-dvh flex-col gap-5 overflow-y-auto border-r border-sidebar-border bg-sidebar py-5 lg:flex">
        <Brand />
        <div className="px-3"><AddExposure variant="sidebar" /></div>
        <div className="flex-1 px-2"><NavList /></div>
        <div className="px-3">
          <button type="button" onClick={toggleTheme} aria-label={light ? "Ativar tema escuro" : "Ativar tema claro"} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent/60">
            {light ? <Moon className="size-4"/> : <Sun className="size-4"/>} Tema {light ? "escuro" : "claro"}
          </button>
          <button onClick={signOut} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent/60">
            <LogOut className="size-4" /> Sair
          </button>
          <p className="mt-3 px-3 text-[11px] leading-snug text-sidebar-foreground/70">
            <Activity className="mr-1 inline size-3" />Apoio informativo; não substitui avaliação clínica.
          </p>
        </div>
      </aside>

      <div className="min-w-0"><div className="hidden items-center gap-3 border-b border-border bg-card px-8 py-3 text-sm lg:flex"><span className="text-muted-foreground">Norte Clinical Sync</span><span aria-hidden="true">/</span><strong>{current?.label??"Prontuário"}</strong></div>
        {/* Celular: cabeçalho compacto */}
        <header className="sticky top-0 z-30 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b border-border bg-background/90 px-4 py-2.5 backdrop-blur lg:hidden">
          <Brand compact />
          <p className="truncate text-right text-sm text-muted-foreground">{current?.label ?? ""}</p>
          <button type="button" onClick={toggleTheme} aria-label={light ? "Ativar tema escuro" : "Ativar tema claro"} className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted">
            {light ? <Moon className="size-4"/> : <Sun className="size-4"/>}
          </button>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-[1400px] px-4 pt-5 pb-[calc(7rem+env(safe-area-inset-bottom))] md:px-8 md:py-8 lg:pb-8">
          <Outlet />
        </main>
      </div>

      {/* Celular: botão principal flutuante */}
      <div className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 lg:hidden">
        <AddExposure variant="fab" />
      </div>

      {/* Celular: navegação inferior fixa */}
      <nav
        aria-label="Navegação rápida"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-sidebar-border bg-sidebar/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        {BOTTOM.map(({ to, label, icon: Icon }) => {
          const active = isActive(path, to);
          return (
            <Link
              key={to}
              to={to}
              aria-current={active ? "page" : undefined}
              className={cn("flex min-w-0 flex-col items-center gap-1 px-1 pt-2 pb-2 text-[11px] font-medium", active ? "text-sidebar-primary" : "text-sidebar-foreground/80")}
            >
              <span className={cn("grid h-7 w-12 place-items-center rounded-full transition-colors", active && "bg-sidebar-accent")}><Icon className="size-5" /></span>
              <span className="max-w-full truncate">{label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Mais opções do menu"
          aria-expanded={open}
          className={cn("flex min-w-0 flex-col items-center gap-1 px-1 pt-2 pb-2 text-[11px] font-medium", moreActive ? "text-sidebar-primary" : "text-sidebar-foreground/80")}
        >
          <span className={cn("grid h-7 w-12 place-items-center rounded-full", moreActive && "bg-sidebar-accent")}><Grip className="size-5" /></span>
          <span>Mais</span>
        </button>
      </nav>

      {/* Painel "Mais": acesso a todos os menus */}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[85dvh] rounded-t-2xl border-sidebar-border bg-sidebar p-0 text-sidebar-foreground">
          <div className="flex max-h-[85dvh] flex-col gap-4 pt-5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <SheetHeader className="px-5 py-0 text-left">
              <SheetTitle className="text-sidebar-accent-foreground">Menu</SheetTitle>
              <SheetDescription className="text-sidebar-foreground/70">Todas as áreas do Norte Clinical Sync.</SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto px-3"><NavList onNavigate={() => setOpen(false)} /></div>
            <div className="border-t border-sidebar-border px-3 pt-3">
              <button onClick={signOut} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent/60"><LogOut className="size-4" />Sair</button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

