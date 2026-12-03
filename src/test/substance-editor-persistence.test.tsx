import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RowDialog, type FieldSpec } from "@/components/forms";
import { PdProfileFields, ProfileTab, SafetyTab } from "@/components/substances/ProfileTab";
import { FormulationProfilePanel } from "@/components/substances/FormulationWorkspace";
import { TemporalRangeEditor } from "@/components/substances/TemporalRangeEditor";
import { EffectsEditor } from "@/components/substances/EffectsTab";
import type { CurveRow, EffectRow, FormulationRow, PkParamRow, SubstanceRow, Workspace } from "@/lib/db/workspace";
import { PD_PROFILE_FIELDS, SAFETY_FIELDS } from "@/lib/domain";

const { update, insert } = vi.hoisted(() => ({ update: vi.fn(), insert: vi.fn() }));
vi.mock("@/lib/db/workspace", () => ({
  updateRow: update, insertRow: insert, deleteRow: vi.fn(),
  useMutate: () => async (fn: () => Promise<unknown>) => fn(),
}));
// jsdom does not measure element sizes; these tests exercise persistence, not layout.
class TestResizeObserver implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  update.mockReset();
  insert.mockReset();
});
afterEach(() => { vi.unstubAllGlobals(); });

const specs: FieldSpec[] = [{ key: "peak_intensity", label: "Intensidade", type: "slider" }];

it("permite salvar uma intensidade desconhecida como nulo, sem transformá-la em zero", async () => {
  insert.mockResolvedValue({ id: "new", peak_intensity: null });
  render(<RowDialog table="pd_effect_profiles" title="Novo efeito" trigger={<button>Abrir</button>} specs={specs} defaults={{ substance_id: "s" }} />);
  fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
  expect(screen.getByLabelText("Intensidade (0–100)")).toHaveValue(null);
  fireEvent.click(screen.getByRole("button", { name: /^Salvar$/ }));
  await waitFor(() => expect(insert).toHaveBeenCalledWith("pd_effect_profiles", { substance_id: "s", peak_intensity: null }));
});

it("preserva zero e usa a revisão da abertura mesmo após atualizar as propriedades", async () => {
  const row = { id: "effect", updated_at: "revision-1", peak_intensity: null };
  update.mockResolvedValue({ ...row, peak_intensity: 0 });
  const view = render(<RowDialog table="pd_effect_profiles" title="Efeito" trigger={<button>Abrir</button>} specs={specs} row={row} />);
  fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
  view.rerender(<RowDialog table="pd_effect_profiles" title="Efeito" trigger={<button>Abrir</button>} specs={specs} row={{ ...row, updated_at: "revision-2", peak_intensity: 70 }} />);
  fireEvent.change(screen.getByLabelText("Intensidade (0–100)"), { target: { value: "0" } });
  fireEvent.click(screen.getByRole("button", { name: /^Salvar$/ }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("pd_effect_profiles", "effect", { peak_intensity: 0 }, "revision-1"));
});

it("bloqueia duas submissões no mesmo evento antes de atualizar a interface", async () => {
  let resolve!: (value: object) => void;
  insert.mockImplementation(() => new Promise<object>(done => { resolve = done; }));
  render(<RowDialog table="pd_effect_profiles" title="Novo efeito" trigger={<button>Abrir</button>} specs={specs} />);
  fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
  const save=screen.getByRole("button", { name: /^Salvar$/ });
  act(() => { save.click();save.click(); });
  expect(insert).toHaveBeenCalledTimes(1);
  await act(async () => { resolve({ id: "e", peak_intensity: null }); });
});

it("mantém o rascunho de perfil em refresh e grava apenas os campos modificados", async () => {
  const row = { id: "s", updated_at: "revision-1", name: "Nome original", generic: "Genérico", brands: [], source_links: [], mechanism: "Mecanismo original", advanced: { keep: true } } as unknown as SubstanceRow;
  update.mockRejectedValue(new Error("Versão alterada"));
  const view = render(<ProfileTab s={row} simple />);
  fireEvent.change(screen.getByDisplayValue("Nome original"), { target: { value: "Meu rascunho" } });
  view.rerender(<ProfileTab s={{ ...row, updated_at: "revision-2", name: "Outra edição" }} simple />);
  expect(screen.getByDisplayValue("Meu rascunho")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /^Salvar$/ }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("substances", "s", { name: "Meu rascunho", change_reason: "Edição do perfil" }, "revision-1"));
  expect(screen.getByDisplayValue("Meu rascunho")).toBeInTheDocument();
});

it.each(["pd", "seguranca"] as const)("preserva rascunhos de %s e a versão anterior ao refresh", async mode => {
  const Component=mode==="pd"?PdProfileFields:SafetyTab;
  const property=mode==="pd"?"pd_profile":"safety_profile";
  const key=(mode==="pd"?PD_PROFILE_FIELDS:SAFETY_FIELDS)[0]!.key;
  const row={id:"s",updated_at:"revision-1",[property]:{[key]:"Texto original",campo_legado:"Preservar"}} as unknown as SubstanceRow;
  update.mockRejectedValue(new Error("Versão alterada"));
  const view=render(<Component s={row}/>);
  fireEvent.change(screen.getByDisplayValue("Texto original"),{target:{value:"Texto em edição"}});
  view.rerender(<Component s={{...row,updated_at:"revision-2",[property]:{[key]:"Outra versão"}}}/>);
  expect(screen.getByDisplayValue("Texto em edição")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:/^Salvar$/}));
  await waitFor(()=>expect(update).toHaveBeenCalledWith("substances","s",expect.objectContaining({[property]:{[key]:"Texto em edição",campo_legado:"Preservar"}}),"revision-1"));
});

it("mantém ADME ao alternar modo e receber uma nova revisão, sem sobrescrever a referência", async () => {
  const form={id:"f",substance_id:"s",route:"Oral",label:"Apresentação A",updated_at:"form-1"} as FormulationRow;
  const parameter={id:"adme",substance_id:"s",formulation_id:"f",parameter:"bioavailability",range_min:50,range_max:90,unit:"%",source_text:"Fonte original",value_numeric:null,updated_at:"revision-1"} as PkParamRow;
  const ws={pkParams:[parameter]} as unknown as Workspace;
  const view=render(<FormulationProfilePanel form={form} curves={[]} mode="pk" ws={ws} simple/>);
  fireEvent.change(screen.getByLabelText("Biodisponibilidade mínimo"),{target:{value:"60"}});
  view.rerender(<FormulationProfilePanel form={form} curves={[]} mode="pk" ws={{...ws,pkParams:[{...parameter,range_min:55,updated_at:"revision-2"}]}} simple={false}/>);
  expect(screen.getByLabelText("Biodisponibilidade mínimo")).toHaveValue(60);
  const card=screen.getByLabelText("Biodisponibilidade mínimo").closest("fieldset")!;
  fireEvent.click(within(card).getByRole("button",{name:/^Salvar$/}));
  await waitFor(()=>expect(within(card).getByRole("button",{name:/^Salvar$/})).toBeEnabled());
  expect(update).not.toHaveBeenCalled();
  expect(insert).not.toHaveBeenCalled();
});

it("preserva o contexto dos alvos ao alternar modo e mantém a revisão de produto", async () => {
  const form={id:"f",substance_id:"s",route:"Oral",label:"Apresentação A",updated_at:"revision-1",product_spec:{pharmacodynamicContext:"Contexto original",campo_legado:"Preservar"}} as unknown as FormulationRow;
  const ws={pdTargets:[],effects:[],pdProfiles:[]} as unknown as Workspace;
  update.mockRejectedValue(new Error("Versão alterada"));
  const view=render(<FormulationProfilePanel form={form} curves={[]} mode="pd" ws={ws} simple/>);
  fireEvent.change(screen.getByLabelText("Contexto farmacodinâmico desta apresentação"),{target:{value:"Meu contexto"}});
  view.rerender(<FormulationProfilePanel form={{...form,updated_at:"revision-2"}} curves={[]} mode="pd" ws={ws} simple={false}/>);
  expect(screen.getByLabelText("Contexto farmacodinâmico desta apresentação")).toHaveValue("Meu contexto");
  fireEvent.click(screen.getByRole("button",{name:"Salvar alvos da apresentação"}));
  await waitFor(()=>expect(update).toHaveBeenCalledWith("substance_formulations","f",{product_spec:{pharmacodynamicContext:"Meu contexto",campo_legado:"Preservar",pharmacodynamicTargetIds:[]}},"revision-1"));
});

it("preserva intervalos avançados e unidades ao editar a PK simples depois de um refresh", async () => {
  const row = { id: "pk", updated_at: "revision-1", route: "Oral", label: "Apresentação A", tmax_min: 60, tmax_max: 180, half_life_min: 360, half_life_max: 720, plateau_min: 15, plateau_max: 30, after_effects_min: 90, after_effects_max: 180, timeline_units: { tmax: "h", half_life: "h", plateau: "min", after_effects: "h" }, source: "Fonte PK", limitations: "", effect_timeline_source: "", effect_timeline_limitations: "", steady_state_source: "" } as unknown as CurveRow;
  update.mockRejectedValue(new Error("Versão alterada"));
  const view = render(<TemporalRangeEditor row={row} expanded simple />);
  fireEvent.change(screen.getByLabelText("Tmax plasmático mínimo"), { target: { value: "2" } });
  view.rerender(<TemporalRangeEditor row={{ ...row, updated_at: "revision-2", tmax_min: 90 }} expanded simple />);
  expect(screen.getByLabelText("Tmax plasmático mínimo")).toHaveValue(2);
  fireEvent.click(screen.getByRole("button", { name: "Salvar intervalos" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("pk_curve_profiles", "pk", expect.objectContaining({ tmax_min: 120, plateau_min: 15, plateau_max: 30, after_effects_min: 90, after_effects_max: 180, timeline_units: row.timeline_units }), "revision-1"));
});

it("não perde efeitos editados ao receber outra linha e não envia colunas de identidade", async () => {
  const first = { id: "e1", updated_at: "revision-1", user_id: "owner", substance_id: "s", dose_entry_id: null, effect_name: "Foco", category: "Cognição", intensity: 20, direction: "aumento", panel: "contextual", information_type: "referencia", source_text: "Fonte", confidence: "desconhecida", notes: "", context: "" } as EffectRow;
  update.mockResolvedValue({ ...first, intensity: 0, updated_at: "revision-2" });
  const props = { target: { substance_id: "s" }, title: "Efeitos" };
  const view = render(<EffectsEditor {...props} rows={[first]} />);
  fireEvent.change(screen.getByLabelText("Valor numérico de Foco"), { target: { value: "0" } });
  view.rerender(<EffectsEditor {...props} rows={[{ ...first }, { ...first, id: "e2", effect_name: "Energia" }]} />);
  expect(screen.getByLabelText("Valor numérico de Foco")).toHaveValue(0);
  fireEvent.click(screen.getByRole("button", { name: /Salvar efeitos/ }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("substance_effects", "e1", { intensity: 0 }, "revision-1"));
  expect(update).toHaveBeenCalledTimes(1);
});
