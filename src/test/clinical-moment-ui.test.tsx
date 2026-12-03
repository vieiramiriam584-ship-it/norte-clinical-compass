import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { ClinicalMomentPanel } from "@/components/clinical/ClinicalMomentPanel";
import { DEFAULT_CLINICAL_PREFERENCES } from "@/lib/engine/clinical-preferences";
import { resolveExposureData } from "@/lib/engine/exposure-resolution";
import { toAppData } from "@/lib/db/adapter";
import type { Workspace } from "@/lib/db/workspace";
import { dose, referenceWorkspace } from "./fixtures/workspace";

// The panel and timing/interaction/resolution engines remain real. Only external
// cache boundaries and separately tested editing dialogs are substituted here.
const { app, inventory, reviews, rowDialog } = vi.hoisted(() => ({
  app: vi.fn(), inventory: vi.fn(), reviews: vi.fn(), rowDialog: vi.fn(),
}));
vi.mock("@/lib/db/use-app", () => ({ useApp: app }));
vi.mock("@/lib/db/medication-inventory", () => ({ useMedicationInventory: inventory }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a> }));
vi.mock("@/components/doses/DoseDialog", () => ({ DoseDialog: ({ trigger }: { trigger: ReactNode }) => <>{trigger}</> }));
vi.mock("@/components/journal/MoodCheckinDialog", () => ({ MoodCheckinDialog: ({ trigger }: { trigger: ReactNode }) => <>{trigger}</> }));
vi.mock("@/components/forms", () => ({ RowDialog: (props: { trigger: ReactNode }) => { rowDialog(props); return <>{props.trigger}</>; } }));
vi.mock("@/components/clinical/ClinicalFindingReview", () => ({ ClinicalFindingReview: (props: unknown) => { reviews(props); return <div data-testid="clinical-review"/>; } }));

const T0 = Date.parse("2026-11-09T08:00:00.000Z");
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();
const time = (minutes: number) => Date.parse(at(minutes));
const props = (minutes = 90) => ({ referenceTime: time(minutes), lookbackHours: 24,
  preferences: DEFAULT_CLINICAL_PREFERENCES, onReferenceTimeChange: vi.fn() });

function modelFixture(ws: Workspace, name: string) {
  const substance = ws.substances.find(s => s.name.toLowerCase().includes(name))!;
  const original = ws.curves.find(c => c.substance_id === substance.id)!;
  // Synthetic numbers exercise phase separation, not clinical parameter claims.
  const curve = { ...original, source: "Fonte sintética de teste", model: "first_order", model_source: "Modelo sintético de teste",
    ka_per_min: 0.05, tmax_min: 60, tmax_max: 60, half_life_min: 60, half_life_max: 60,
    absorption_lag_min: 0, absorption_lag_max: 0, dose_scaling: "shape_only", superposition_validated: false };
  ws.curves = ws.curves.filter(c => c.substance_id !== substance.id);
  ws.curves.push(curve);
  ws.effects = [];
  ws.pdProfiles.push({ id: `pd-${substance.id}`, substance_id: substance.id, curve_profile_id: curve.id,
    effect_name: "Sedação", category: "Neurológicos", peak_intensity: 65,
    onset_min: 10, peak_start_min: 45, peak_end_min: 120, offset_end_min: 180, residual_end_min: 300,
    source_text: "Fonte PD sintética de teste", tolerance_note: "", hysteresis_note: "", limitations: "" } as never);
  return curve;
}

function useWorkspace(ws: Workspace) {
  const resolved = resolveExposureData(toAppData(ws));
  app.mockReturnValue({ ws, data: resolved.data, patient: { id: "patient" } });
  return resolved;
}

beforeEach(() => {
  vi.clearAllMocks();
  inventory.mockReturnValue({ data: { medications: [] }, isLoading: false, error: null });
});
afterEach(cleanup);

describe("integração visual da análise clínica por horário", () => {
  it("mostra PK e PD em fases diferentes e preserva a magnitude residual desconhecida", () => {
    const ws = referenceWorkspace(); modelFixture(ws, "clonidina");
    dose(ws, "clonidina", at(0), { amount: "0.1" });
    useWorkspace(ws);
    const initial = props();
    const view = render(<ClinicalMomentPanel {...initial}/>);
    const section = screen.getByRole("heading", { name: "Efeitos esperados pelos perfis cadastrados" }).closest("section")!;
    expect(within(section).getByText(/declínio PK inicial/)).toBeInTheDocument();
    expect(within(section).getAllByText(/pico\/platô do efeito modelado/).length).toBeGreaterThan(0);
    expect(within(section).getByRole("meter", { name: "Sedação no modelo" })).toHaveAttribute("aria-valuenow", "65");
    expect(within(section).getByText("Fonte PD sintética de teste")).toBeInTheDocument();
    view.rerender(<ClinicalMomentPanel {...initial} referenceTime={time(200)}/>);
    expect(within(section).queryByRole("meter", { name: "Sedação no modelo" })).toBeNull();
    const sedation = within(section).getByText("Sedação", { selector: "strong" }).closest(".border-b")!;
    expect(within(sedation as HTMLElement).getByText("sem magnitude estimável")).toBeInTheDocument();
    expect(within(section).getAllByText(/efeitos residuais: magnitude não documentada/).length).toBeGreaterThan(0);
    expect(within(section).getByText(/referência: 65\/100/)).toBeInTheDocument();
  });

  it("expõe separadamente sobreposição PK, efeito principal e os dois tipos de resíduo", () => {
    const ws = referenceWorkspace(); modelFixture(ws, "clonidina"); modelFixture(ws, "clonazepam");
    dose(ws, "clonidina", at(0), { amount: "0.1" });
    dose(ws, "clonazepam", at(30), { amount: "0.5" });
    useWorkspace(ws);
    render(<ClinicalMomentPanel {...props(200)}/>);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Interações por horário" }), { button: 0, ctrlKey: false });
    const section = screen.getByRole("heading", { name: "Interações no contexto das administrações" }).closest("section")!;
    expect(within(section).getByText("Sobreposição PK")).toBeInTheDocument();
    expect(within(section).getByText("Sobreposição de efeitos")).toBeInTheDocument();
    expect(within(section).getByText("Efeito principal")).toBeInTheDocument();
    expect(within(section).getByText("Cauda do modelo PK")).toBeInTheDocument();
    expect(within(section).getByText("Efeitos residuais documentados")).toBeInTheDocument();
    expect(within(section).getByText(/1 combinações de tomadas · intervalos de 30 a 30 min/)).toBeInTheDocument();
  });

  it("oferece a biblioteca para referência resolvida por nome sem abrir uma ficha pessoal inexistente", () => {
    const ws = referenceWorkspace();
    const id = dose(ws, "clonidina", at(0));
    const substanceId = ws.doses.find(d => d.id === id)!.substance_id;
    ws.substances = ws.substances.filter(s => s.id !== substanceId);
    const resolved = useWorkspace(ws);
    expect(resolved.resolvedIds).toContain(id);
    render(<ClinicalMomentPanel {...props()}/>);
    const section = screen.getByRole("heading", { name: "Efeitos esperados pelos perfis cadastrados" }).closest("section")!;
    expect(within(section).getByRole("link", { name: "Abrir referência e criar ficha editável" })).toHaveAttribute("href", "/biblioteca");
    expect(within(section).queryByRole("link", { name: "Editar efeitos e alvos PD" })).toBeNull();
    expect(within(section).queryByRole("link", { name: "Editar PK e cronologia" })).toBeNull();
  });

  it("analisa o horário exato do check-in e não traz sinais antigos/futuros junto com uma dose de longa duração", () => {
    const ws = referenceWorkspace(), curve = modelFixture(ws, "clonidina");
    curve.half_life_min = 2000; curve.half_life_max = 2000;
    const id = dose(ws, "clonidina", at(0));
    ws.vitals.push({ id: "old", at: at(1800), sys: 190, dia: 120, hr: 130 } as never,
      { id: "in-window", at: at(1950), sys: 110, dia: 70, hr: 65 } as never,
      { id: "future", at: at(2001), sys: 200, dia: 130, hr: 140 } as never);
    ws.checkins.push({ id: "checkin", at: at(1980.25), kind: "livre", scores: { anxiety: 30 }, sleep: {},
      related_dose_ids: [id], dose_entry_id: null, notes: "Sem sonolência percebida neste registro." } as never);
    useWorkspace(ws);
    const options = { ...props(2000), lookbackHours: 1 };
    render(<ClinicalMomentPanel {...options}/>);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Check-ins e sinais" }), { button: 0, ctrlKey: false });
    expect(screen.queryByText(/PA 190\/120/)).toBeNull();
    expect(screen.queryByText(/PA 200\/130/)).toBeNull();
    expect(screen.getByText(/PA 110\/70 mmHg/)).toBeInTheDocument();
    expect(screen.getByText(/Sem sonolência percebida neste registro/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Analisar neste horário" }));
    expect(options.onReferenceTimeChange).toHaveBeenCalledWith(at(1980.25));
  });
});
