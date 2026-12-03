import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { TemporalRangeEditor } from "@/components/substances/TemporalRangeEditor";
import type { CurveRow } from "@/lib/db/workspace";
import { METHYLPHENIDATE_NASAL_REFERENCE } from "@/lib/pharma/methylphenidate-nasal-reference";

const { update } = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock("@/lib/db/workspace", () => ({ updateRow: update, useMutate: () => async (fn: () => Promise<unknown>) => fn() }));
beforeEach(() => { update.mockReset(); });
const substance = { name: "Metilfenidato IR", generic: "Cloridrato de metilfenidato" };
const row = { id: "nasal-profile", substance_id: "methyl", updated_at: "revision-1", label: "Comprimido IR", formulation: "Comprimido IR",
  route: "Intranasal", release: "IR", source: "Minha fonte PK", limitations: "Meu limite PK", steady_state_source: "",
  effect_timeline_source: "Minha fonte anterior de fases", effect_timeline_confidence: "verificado", effect_timeline_limitations: "Meu contexto",
  tmax_min: 120, tmax_max: 180, half_life_min: 180, half_life_max: 240,
  effect_onset_min: null, effect_onset_max: null, come_up_min: null, come_up_max: null,
  peak_duration_min: 0, peak_duration_max: 0, offset_duration_min: null, offset_duration_max: null,
  subjective_total_min: null, subjective_total_max: null, after_effects_min: null, after_effects_max: null,
  timeline_units: { tmax: "h", half_life: "h", offset_duration: "min" } } as unknown as CurveRow;

it("fills an editable draft on explicit click, preserves old fields, and saves only on the normal versioned action", async () => {
  update.mockImplementation(async (_table: string, _id: string, patch: object) => ({ ...row, ...patch, updated_at: "revision-2" }));
  render(<TemporalRangeEditor row={row} substance={substance} expanded />);
  expect(screen.getByRole("region", { name: "Referência editorial intranasal" })).toBeInTheDocument();
  expect(screen.getByText(/170–345 min/)).toBeInTheDocument();
  expect(screen.getByLabelText("Onset / primeiros efeitos mínimo")).toHaveValue(null);
  fireEvent.click(screen.getByRole("button", { name: "Preencher campos temporais vazios no rascunho" }));
  expect(update).not.toHaveBeenCalled();
  expect(screen.getByText("Origem comunitária ou mista")).toBeInTheDocument();
  expect(screen.getByText(/A confiança anteriormente cadastrada é preservada, mas não valida os campos comunitários/)).toBeInTheDocument();
  expect(screen.getByLabelText("Onset / primeiros efeitos mínimo")).toHaveValue(5);
  expect(screen.getByLabelText("Onset / primeiros efeitos máximo")).toHaveValue(20);
  expect(screen.getByLabelText("Peak (fase de pico) mínimo")).toHaveValue(0);
  expect(screen.getByLabelText("Offset / declínio mínimo")).toHaveValue(120);
  expect(screen.getByLabelText("Unidade de Offset / declínio")).toHaveValue("min");
  expect(screen.getByLabelText("Tmax plasmático mínimo")).toHaveValue(2);
  expect(screen.getByLabelText("Meia-vida terminal (t½) mínimo")).toHaveValue(3);
  expect((screen.getByLabelText("Fonte cronologia PD") as HTMLInputElement).value).toContain("Minha fonte anterior de fases");
  fireEvent.change(screen.getByLabelText("Onset / primeiros efeitos mínimo"), { target: { value: "7" } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar intervalos" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("pk_curve_profiles", row.id, expect.objectContaining({
    effect_onset_min: 7, effect_onset_max: 20, peak_duration_min: 0, peak_duration_max: 0,
    offset_duration_min: 120, offset_duration_max: 240, tmax_min: 120, tmax_max: 180, half_life_min: 180, half_life_max: 240,
    source: row.source, limitations: row.limitations, effect_timeline_confidence: "verificado",
    effect_timeline_source: expect.stringContaining(METHYLPHENIDATE_NASAL_REFERENCE.sourceUrl),
  }), "revision-1"));
  expect(update).toHaveBeenCalledTimes(1);
});

it("keeps a conflicting partial range empty and keeps an open draft against a workspace refresh", async () => {
  const original = { ...row, effect_onset_min: 40, effect_onset_max: null };
  update.mockRejectedValue(new Error("Revisão alterada"));
  const view = render(<TemporalRangeEditor row={original} substance={substance} expanded />);
  expect(screen.getByText(/Onset: o valor existente conflita/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Preencher campos temporais vazios no rascunho" }));
  expect(screen.getByLabelText("Onset / primeiros efeitos mínimo")).toHaveValue(40);
  expect(screen.getByLabelText("Onset / primeiros efeitos máximo")).toHaveValue(null);
  view.rerender(<TemporalRangeEditor row={{ ...original, updated_at: "revision-2", come_up_min: 99 }} substance={substance} expanded />);
  expect(screen.getByLabelText("Come-up (subida) mínimo")).toHaveValue(15);
  expect(screen.getByRole("button", { name: "Preencher campos temporais vazios no rascunho" })).toBeDisabled();
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Salvar intervalos" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("pk_curve_profiles", row.id, expect.objectContaining({
    effect_onset_min: 40, effect_onset_max: null, come_up_min: 15,
  }), "revision-1"));
  expect(screen.getByLabelText("Come-up (subida) mínimo")).toHaveValue(15);
});

it.each([
  { substance, profile: { ...row, route: "Oral" } },
  { substance, profile: { ...row, release: "XR" } },
  { substance: { name: "Clonidina", generic: "Clonidine" }, profile: { ...row, label: "Metilfenidato IR" } },
  { substance: { name: "Dexmetilfenidato", generic: "Dexmethylphenidate" }, profile: row },
])("does not offer the editorial fill for an incompatible identity %#", ({ substance: own, profile }) => {
  render(<TemporalRangeEditor row={profile} substance={own} expanded />);
  expect(screen.queryByRole("button", { name: "Preencher campos temporais vazios no rascunho" })).not.toBeInTheDocument();
  expect(update).not.toHaveBeenCalled();
});
