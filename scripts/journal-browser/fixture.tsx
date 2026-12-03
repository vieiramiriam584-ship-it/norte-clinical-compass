import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "sonner";
import { Route as JournalRoute } from "../../src/routes/_authenticated/diario";
import { Route as SleepRoute } from "../../src/routes/_authenticated/diario-sono";
import { MoodCheckinDialog } from "../../src/components/journal/MoodCheckinDialog";
import { Button } from "../../src/components/ui/button";
import { writes } from "./mock-workspace";

const Journal = JournalRoute.options.component!;
const Sleep = SleepRoute.options.component!;
const cases = ["Diário", "Sono", "Basal", "Livre", "Após ajuste"] as const;
function Fixture() {
  const [active, setActive] = useState<string>("Diário");
  return <main className="mx-auto max-w-5xl p-3">
    <div className="mb-4 rounded-xl border border-dashed p-3 text-xs"><p className="mb-2 text-muted-foreground">Validação sintética de interface · sem banco ou persistência</p><div className="flex flex-wrap gap-1.5">{cases.map(name => <Button key={name} size="sm" variant="outline" onClick={() => setActive(name)}>{name}</Button>)}</div></div>
    {active === "Diário" ? <Journal/> : active === "Sono" ? <Sleep/> : <MoodCheckinDialog key={active} initialMode={active === "Basal" ? "basal" : "livre"} initialPurpose={active === "Após ajuste" ? "Após ajuste" : "Rápido"} trigger={<Button>Registrar agora</Button>}/>}
    <Toaster/>
  </main>;
}
(window as unknown as { journalWrites: unknown[] }).journalWrites = writes;
createRoot(document.getElementById("root")!).render(<Fixture/>);
