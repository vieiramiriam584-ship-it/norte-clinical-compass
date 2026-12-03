import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight, BookOpen, Moon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PatientAnalysisGate } from "@/components/patients/PatientAnalysisGate";
import { SleepDiaryWorkspace } from "@/components/journal/SleepDiaryWorkspace";

export const Route = createFileRoute("/_authenticated/diario-sono")({
  head: () => ({ meta: [{ title: "Diário do sono — Norte Clinical Sync" }, { name: "description", content: "Observe o descanso, registre suas noites e revisite o que mudou." }] }),
  component: () => <PatientAnalysisGate area="Diário do sono"><SleepDiaryPage/></PatientAnalysisGate>,
});

function SleepDiaryPage() {
  return <div className="mx-auto max-w-4xl space-y-6 pb-8">
    <header className="relative overflow-hidden rounded-3xl border border-border/70 bg-gradient-to-br from-chart-5/10 via-card/70 to-primary/5 p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4"><div className="max-w-lg"><p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.2em] text-chart-5"><Moon className="size-4" aria-hidden="true"/>Entre uma noite e outra</p><h1 className="mt-2 font-serif text-3xl font-medium tracking-tight sm:text-4xl">Seu diário do sono</h1><p className="mt-2 text-sm leading-relaxed text-muted-foreground">Como você descansou? Escolha a data em que acordou e guarde o que lembra da noite anterior.</p></div><Button asChild size="sm" variant="ghost" className="rounded-full bg-background/40 text-xs"><Link to="/diario"><BookOpen className="size-3.5"/>Diário de humor<ArrowUpRight className="size-3"/></Link></Button></div>
    </header>
    <SleepDiaryWorkspace/>
  </div>;
}
