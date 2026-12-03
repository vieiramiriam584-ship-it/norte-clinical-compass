import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MoodCheckinDialog } from "@/components/journal/MoodCheckinDialog";
import { emptyCheckinDraft, hasCheckinResponse, summarizeCheckinForm, visibleCheckinQuestions } from "@/components/journal/checkin-form";
import { treatmentQuestions } from "@/lib/engine/treatment-checkin";

const { insert, assign, errorToast, interpret, context, medication, workspace, account } = vi.hoisted(() => ({
  insert: vi.fn(), assign: vi.fn(), errorToast: vi.fn(), interpret: vi.fn(),
  context: vi.fn(),
  account: { id: "p" },
  medication: {
    id: "med-1", medication_name: "Tratamento sintético", status: "ativo",
    start_date: null as string | null, end_date: null, indication: "", substance_id: "s1",
    formulation: "Comprimido", prescribed_dose: "10 mg", regimen: {},
  },
  workspace: {
    profile: null, effects: [],
    doses: [{
      id: "dose-1", substance_name: "Tratamento sintético", at: "2020-01-01T12:00:00.000Z",
      amount: "10", unit: "mg", demo: false, archived: false, is_unknown_dose: false,
    }],
  },
}));

vi.mock("@tanstack/react-start", () => ({ useServerFn: () => interpret }));
vi.mock("@/lib/ai/interpret.functions", () => ({ interpretWithAI: vi.fn() }));
vi.mock("@/lib/db/use-app", () => ({ useApp: () => ({ patient: { id: account.id }, ws: workspace, data: {} }) }));
vi.mock("@/lib/db/medication-inventory", () => ({
  useMedicationInventory: () => ({ data: { medications: [medication] }, isLoading: false, isError: false }),
}));
vi.mock("@/lib/db/workspace", () => ({
  currentUser: async () => ({ id: "owner" }), insertRow: insert,
  useMutate: () => (fn: () => Promise<unknown>) => fn(),
}));
vi.mock("@/lib/db/account-patient", () => ({ requireAccountPatient: async () => ({ id: account.id }) }));
vi.mock("@/lib/db/patients", () => ({
  assignCheckin: assign, usePatientMutate: () => (fn: () => Promise<unknown>) => fn(),
}));
vi.mock("@/lib/engine/checkin-context", () => ({ checkinContext: context }));
vi.mock("sonner", () => ({ toast: { error: errorToast, success: vi.fn(), info: vi.fn() } }));

beforeEach(() => {
  vi.clearAllMocks();
  account.id = "p";
  medication.start_date = null;
  insert.mockResolvedValue({ id: "saved" });
  assign.mockResolvedValue(undefined);
  context.mockImplementation((_ws, _data, at, _meds, questions, attributions, readings, linked, options) => ({
    version: 1, context: { ...options, observedAt: at }, questions, meds: [],
    exposures: linked.map((id: string) => ({ id })), attributions, readings, interactions: [], limitations: [],
  }));
});
afterEach(cleanup);

function open(mode: "basal" | "livre" = "livre") {
  const view = render(<MoodCheckinDialog initialMode={mode} trigger={<button>Abrir check-in</button>}/>);
  fireEvent.click(screen.getByRole("button", { name: "Abrir check-in" }));
  return view;
}

describe("check-ins basal e livre", () => {
  it("oferece perguntas breves no livre, detalhes opcionais e nenhum estado presumido", () => {
    open();
    expect(screen.getByLabelText("Como você está agora?")).toHaveValue("");
    expect(screen.getByLabelText("O que estava fazendo e como isso foi afetado?")).toBeVisible();
    expect(screen.getByLabelText("Horas dormidas")).not.toBeVisible();
    expect(screen.queryByText("Sono anterior ao despertar")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Percepção sobre Tratamento sintético")).not.toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Basal / despertar" }));
    expect(screen.getByLabelText("Horas dormidas")).toBeVisible();
    expect(screen.getByLabelText("Como você acordou?")).toHaveValue("");
    expect(screen.getByText(/O basal pode incluir efeitos de doses anteriores/)).toBeVisible();
    expect(screen.queryByLabelText("O que estava fazendo e como isso foi afetado?")).not.toBeInTheDocument();
  });

  it("isola todos os rascunhos, incluindo descanso e contexto das medicações", async () => {
    open("basal");
    fireEvent.change(screen.getByLabelText("Como você acordou?"), { target: { value: "mal" } });
    fireEvent.change(screen.getByLabelText("Horas dormidas"), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText("Como foi o descanso?"), { target: { value: "sim" } });
    fireEvent.change(screen.getByLabelText(/Em relação às medicações ao acordar/), { target: { value: "Após uma tomada" } });
    fireEvent.change(screen.getByLabelText("Resumo dos efeitos da noite e ao acordar"), { target: { value: "Relato basal" } });
    fireEvent.change(screen.getByLabelText("Ansiedade", { exact: true }), { target: { value: "80" } });
    fireEvent.click(screen.getByRole("button", { name: "Livre / durante o dia" }));
    expect(screen.getByLabelText("Como você está agora?")).toHaveValue("");
    expect(screen.getByLabelText("Horas dormidas")).toHaveValue(null);
    expect(screen.getByLabelText("Como foi o descanso?")).toHaveValue("nao_avaliado");
    fireEvent.change(screen.getByLabelText("Humor", { exact: true }), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Basal / despertar" }));
    expect(screen.getByLabelText("Horas dormidas")).toHaveValue(7);
    expect(screen.getByLabelText("Como foi o descanso?")).toHaveValue("sim");
    fireEvent.click(screen.getByRole("button", { name: "Livre / durante o dia" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar check-in" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("p", "saved"));
    const saved = insert.mock.calls[0][1];
    expect(saved).toMatchObject({
      kind: "livre", overall: "nao_avaliado", scores: { humor: 0 },
      sleep: {
        hours: null, restorative: "nao_avaliado",
        clinical: { morning_dose_context: null, effect_summary: "", free_prompt: "estado_atual" },
      },
    });
    expect(saved.scores).not.toHaveProperty("ansiedade");
    expect(saved.sleep.clinical.summary).toContain("Humor: 0/100");
    expect(saved.sleep.clinical.summary).not.toContain("Relato basal");
    expect(insert.mock.calls.map(call => call[0])).toEqual(["checkins"]);
  });

  it("exige uma observação, mantendo zero e ausência distintos sem chamar IA", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Salvar check-in" }));
    expect(errorToast).toHaveBeenCalledWith("Registre ao menos uma observação antes de salvar.");
    expect(insert).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Energia", { exact: true }), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar check-in" }));
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0][1].scores).toEqual({ energia: 0 });
    expect(insert.mock.calls[0][1].overall).toBe("nao_avaliado");
    expect(interpret).not.toHaveBeenCalled();
  });

  it("salva propósito e horário observado e vincula pós-dose sem registrar outra dose", async () => {
    open();
    fireEvent.change(screen.getByLabelText("O que você quer registrar?"), { target: { value: "Pós-dose" } });
    fireEvent.change(screen.getByLabelText("Quando ocorreu esta observação?"), { target: { value: "2026-11-21T12:30" } });
    fireEvent.change(screen.getByLabelText(/O que percebeu, quando começou/), { target: { value: "Consegui retomar a atividade." } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar check-in" }));
    expect(insert).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/^Administração de referência/), { target: { value: "dose-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar check-in" }));
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    const saved = insert.mock.calls[0][1];
    expect(saved.at).toBe(new Date(2026, 10, 21, 12, 30).toISOString());
    expect(saved.related_dose_ids).toEqual(["dose-1"]);
    expect(saved.sleep.clinical).toMatchObject({
      purpose: "Pós-dose", reference_dose_id: "dose-1", free_prompt: "pos_dose",
      change: "Consegui retomar a atividade.", form_version: 2,
    });
    expect(saved.sleep.clinical.unified.context).toMatchObject({ kind: "livre", purpose: "Pós-dose", observedAt: saved.at });
    expect(insert.mock.calls.every(call => call[0] === "checkins")).toBe(true);
  });

  it("protege contra envio duplo e repete apenas o vínculo quando ele falha", async () => {
    let resolveInsert: (value: { id: string }) => void = () => {};
    insert.mockImplementationOnce(() => new Promise(resolve => { resolveInsert = resolve; }));
    assign.mockRejectedValueOnce(new Error("falha transitória"));
    open();
    fireEvent.change(screen.getByLabelText("Como você está agora?"), { target: { value: "bem" } });
    const save = screen.getByRole("button", { name: "Salvar check-in" });
    act(() => { fireEvent.click(save); fireEvent.click(save); });
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    await act(async () => { resolveInsert({ id: "saved" }); });
    await waitFor(() => expect(screen.getByRole("button", { name: "Concluir vínculo" })).toBeEnabled());
    expect(assign).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Concluir vínculo" }));
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(2));
    expect(insert).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenLastCalledWith("p", "saved");
  });

  it("não transfere um rascunho quando o prontuário ativo muda com o diálogo aberto", async () => {
    const view = open();
    fireEvent.change(screen.getByLabelText("Algo mais que queira registrar?"), { target: { value: "Observação do paciente original." } });
    account.id = "outro";
    view.rerender(<MoodCheckinDialog trigger={<button>Abrir check-in</button>}/>);
    expect(screen.getByRole("alert")).toHaveTextContent("O prontuário ativo mudou");
    expect(screen.getByRole("button", { name: "Salvar check-in" })).toBeDisabled();
    expect(screen.queryByDisplayValue("Observação do paciente original.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Salvar check-in" }));
    expect(insert).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(screen.getByRole("button", { name: "Abrir check-in" }));
    expect(screen.getByLabelText("Algo mais que queira registrar?")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("Como você está agora?"), { target: { value: "bem" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar check-in" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("outro", "saved"));
    expect(insert.mock.calls[0][1].notes).toBe("");
  });

  it("não salva um registro vazio quando a única percepção pertence a tratamento fora da data observada", () => {
    medication.start_date = "2020-01-01";
    open();
    fireEvent.click(screen.getByText("Avaliar tratamentos e efeitos percebidos (1)"));
    fireEvent.change(screen.getByLabelText("Percepção sobre Tratamento sintético"), { target: { value: "Percepção isolada." } });
    fireEvent.change(screen.getByLabelText("Quando ocorreu esta observação?"), { target: { value: "2019-12-01T12:30" } });
    expect(screen.queryByLabelText("Percepção sobre Tratamento sintético")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Salvar check-in" }));
    expect(errorToast).toHaveBeenCalledWith("Registre ao menos uma observação antes de salvar.");
    expect(insert).not.toHaveBeenCalled();
  });
});

describe("seleção e resumo do formulário", () => {
  const questions = treatmentQuestions([], [], [], "livre");
  it("mantém breve o livre e conserva respostas explícitas ao recolher a lista completa", () => {
    const draft = emptyCheckinDraft();
    expect(visibleCheckinQuestions(questions, "livre", draft, new Set()).map(q => q.key).sort())
      .toEqual(["energia", "funcionamento", "humor"]);
    draft.scores.ansiedade = "0";
    expect(visibleCheckinQuestions(questions, "livre", draft, new Set()).map(q => q.key)).toContain("ansiedade");
    expect(hasCheckinResponse(draft, questions, "livre", true)).toBe(true);
    const summary = summarizeCheckinForm(draft, questions, "livre", true, []);
    expect(summary).toBe("Ansiedade: 0/100.");
    expect(summary).not.toMatch(/regular|50\/100/);
  });
});
