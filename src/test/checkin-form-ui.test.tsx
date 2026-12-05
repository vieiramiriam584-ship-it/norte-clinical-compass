import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MoodCheckinDialog } from "@/components/journal/MoodCheckinDialog";
import { checkinSleepChanges, draftFromCheckin, eligibleCheckinDoses, emptyCheckinDraft, hasCheckinResponse, summarizeCheckinForm, visibleCheckinQuestions } from "@/components/journal/checkin-form";
import { treatmentQuestions, type CheckinFrame } from "@/lib/engine/treatment-checkin";
import type { CheckinRow } from "@/lib/db/workspace";

const { insert, update, assign, errorToast, interpret, context, medication, workspace, account } = vi.hoisted(() => ({
  insert: vi.fn(), update: vi.fn(), assign: vi.fn(), errorToast: vi.fn(), interpret: vi.fn(),
  context: vi.fn(),
  account: { id: "p" },
  medication: {
    id: "med-1", medication_name: "Tratamento sintético", status: "ativo",
    start_date: null as string | null, end_date: null, indication: "", substance_id: "s1",
    formulation: "Comprimido", prescribed_dose: "10 mg", regimen: {},
  },
  workspace: {
    profile: null, effects: [], checkins: [] as CheckinRow[],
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
  currentUser: async () => ({ id: "owner" }), insertRow: insert, updateRow: update,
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
  workspace.checkins = [];
  workspace.doses = [{ id: "dose-1", substance_name: "Tratamento sintético", at: "2020-01-01T12:00:00.000Z",
    amount: "10", unit: "mg", demo: false, archived: false, is_unknown_dose: false }];
  insert.mockResolvedValue({ id: "saved" });
  update.mockResolvedValue({ id: "check-1" });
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

function originalFrame(): CheckinFrame {
  return {
    version: 1, context: { kind: "livre", purpose: "Rápido", observedAt: "2020-01-02T15:00:00.000Z" },
    questions: [{ key: "humor", label: "Humor histórico", question: "Pergunta preservada da observação original?",
      direction: "down", targets: [], monitor: [], adverse: [] }],
    meds: [{ id: "med-1", name: "Tratamento sintético", regimen: "Esquema registrado", substanceId: "s1", targets: [], diagnoses: [] }],
    exposures: [], interactions: [], limitations: ["Limitação registrada originalmente."],
    attributions: { "med-1": "Percepção registrada originalmente." },
    readings: [{ quote: "Relato original", meaning: "Tema registrado" }],
  };
}

function historicalCheckin(overrides: Partial<CheckinRow> = {}): CheckinRow {
  return {
    id: "check-1", user_id: "owner", created_at: "2020-01-02T15:05:00.000Z", updated_at: "2020-01-02T15:05:00.000Z",
    at: "2020-01-02T15:00:00.000Z", timezone: "America/Sao_Paulo", kind: "livre", overall: "nao_avaliado",
    certainty: "autorrelato", notes: "Relato original", dose_entry_id: null, related_dose_ids: [], vital_sign_id: null, change_reason: null,
    scores: { humor: 0, ansiedade: null, escala_antiga: 25, metadata: { origem: "legada", limite: null } },
    sleep: {
      hours: 0, latencyMinutes: null, awakenings: 0, bedtime: null, waking: "07:00", status: null,
      restorative: "nao_avaliado", context: "Descanso registrado", extra_sleep: { origem: "legada", desconhecido: null },
      clinical: { purpose: "Rápido", reference_dose_id: null, extra_clinical: { valor: 0, ausente: null },
        unified: JSON.parse(JSON.stringify(originalFrame())) },
    },
    ...overrides,
  };
}

function openEdit(row: CheckinRow, includeSleep = true) {
  workspace.checkins = [row];
  const view = render(<MoodCheckinDialog entry={row} includeSleep={includeSleep} trigger={<button>Editar registro</button>}/>);
  fireEvent.click(screen.getByRole("button", { name: "Editar registro" }));
  return view;
}

describe("check-ins basal e livre", () => {
  it("registra uma escolha breve sem inventar pontuações e permite limpar a escolha", async () => {
    open();
    expect(screen.getByLabelText("Humor")).not.toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: "Bem" }));
    fireEvent.click(screen.getByRole("button", { name: "Limpar escolha" }));
    expect(screen.queryByRole("radio", { checked: true })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Regular" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar check-in" }));
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0][1]).toMatchObject({ overall: "regular", scores: {}, notes: "" });
  });

  it("converte apenas a escala explícita e mantém respostas ao alternar 0–10 e 0–100", async () => {
    open();
    fireEvent.click(screen.getByText("Sintomas e funcionamento"));
    fireEvent.change(screen.getByLabelText("Humor"), { target: { value: "4.2" } });
    fireEvent.click(screen.getByRole("button", { name: "Escala 0–100" }));
    expect(screen.getByLabelText("Humor")).toHaveValue(42);
    fireEvent.click(screen.getByRole("button", { name: "Escala 0–10" }));
    expect(screen.getByLabelText("Humor")).toHaveValue(4.2);
    expect(screen.getByLabelText("Energia")).toHaveValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Salvar check-in" }));
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0][1].scores).toEqual({ humor: 42 });
  });

  it("oferece acompanhamento após ajuste com mudança funcional, sono e efeitos sem presumir causalidade", async () => {
    render(<MoodCheckinDialog initialPurpose="Após ajuste" trigger={<button>Abrir ajuste</button>}/>);
    fireEvent.click(screen.getByRole("button", { name: "Abrir ajuste" }));
    expect(screen.getByRole("button", { name: "Após ajuste" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Horas dormidas")).toBeVisible();
    fireEvent.change(screen.getByLabelText("Qual tarefa concreta ficou mais fácil ou difícil desde o ajuste?"), { target: { value: "Consegui começar a leitura" } });
    fireEvent.change(screen.getByLabelText("O que mudou nos sintomas desde o ajuste?"), { target: { value: "Não percebi mudança na ansiedade" } });
    fireEvent.change(screen.getByLabelText("Efeitos ou incômodos novos desde o ajuste"), { target: { value: "Relato de boca seca" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar check-in" }));
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0][1].sleep.clinical).toMatchObject({ purpose: "Após ajuste", free_prompt: "apos_ajuste", activity: "Consegui começar a leitura", change: "Não percebi mudança na ansiedade", effect_summary: "Relato de boca seca" });
    expect(insert.mock.calls[0][1].scores).toEqual({});
  });

  it("oferece perguntas breves no livre, detalhes opcionais e nenhum estado presumido", () => {
    open();
    expect(screen.queryByRole("radio", { checked: true })).not.toBeInTheDocument();
    expect(screen.getByLabelText("O que estava fazendo e como isso foi afetado?")).toBeVisible();
    expect(screen.getByLabelText("Horas dormidas")).not.toBeVisible();
    expect(screen.queryByText("Sono anterior ao despertar")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Percepção sobre Tratamento sintético")).not.toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Basal / despertar" }));
    expect(screen.getByLabelText("Horas dormidas")).toBeVisible();
    expect(screen.queryByRole("radio", { checked: true })).not.toBeInTheDocument();
    expect(screen.getByText(/O basal pode incluir efeitos de doses anteriores/)).toBeVisible();
    expect(screen.queryByLabelText("O que estava fazendo e como isso foi afetado?")).not.toBeInTheDocument();
  });

  it("isola todos os rascunhos, incluindo descanso e contexto das medicações", async () => {
    open("basal");
    fireEvent.click(screen.getByRole("radio", { name: "Mal" }));
    fireEvent.change(screen.getByLabelText("Horas dormidas"), { target: { value: "7" } });
    fireEvent.click(within(screen.getByLabelText("Como foi o descanso?")).getByRole("button", { name: "Reparador" }));
    fireEvent.change(screen.getByLabelText(/Em relação às medicações ao acordar/), { target: { value: "Após uma tomada" } });
    fireEvent.change(screen.getByLabelText("Resumo dos efeitos da noite e ao acordar"), { target: { value: "Relato basal" } });
    fireEvent.change(screen.getByLabelText("Ansiedade", { exact: true }), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: "Livre / durante o dia" }));
    expect(screen.queryByRole("radio", { checked: true })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Horas dormidas")).toHaveValue(null);
    expect(screen.getByLabelText("Como foi o descanso?").querySelector('[aria-pressed="true"]')).toBeNull();
    fireEvent.change(screen.getByLabelText("Humor", { exact: true }), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Basal / despertar" }));
    expect(screen.getByLabelText("Horas dormidas")).toHaveValue(7);
    expect(within(screen.getByLabelText("Como foi o descanso?")).getByRole("button", { name: "Reparador" })).toHaveAttribute("aria-pressed", "true");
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
    fireEvent.click(screen.getByRole("button", { name: "Pós-dose" }));
    fireEvent.change(screen.getByLabelText("Quando ocorreu esta observação?"), { target: { value: "2026-11-21T12:30" } });
    fireEvent.change(screen.getByLabelText(/O que percebeu, quando começou/), { target: { value: "Consegui retomar a atividade." } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar check-in" }));
    expect(insert).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/^Administração de referência/), { target: { value: "dose-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar check-in" }));
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    const saved = insert.mock.calls[0][1];
    expect(saved.at).toBe("2026-11-21T15:30:00.000Z");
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
    fireEvent.click(screen.getByRole("radio", { name: "Bem" }));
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
    fireEvent.click(screen.getByRole("radio", { name: "Bem" }));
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

describe("correção de check-ins", () => {
  it("atualiza o mesmo registro e preserva zero, nulos, campos extras e sono sem editor", async () => {
    const row = historicalCheckin();
    openEdit(row, false);
    expect(screen.getByLabelText("Humor histórico", { exact: true })).toHaveValue(0);
    expect(screen.getByText("Pergunta preservada da observação original?")).toBeVisible();
    expect(screen.queryByLabelText("Horas dormidas")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("metadata", { exact: true })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Contexto capturado originalmente"));
    expect(screen.getByText("Limitação registrada originalmente.")).toBeVisible();
    fireEvent.change(screen.getByLabelText("Algo mais que queira registrar?"), { target: { value: "Relato corrigido" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar correção do check-in" }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0][0]).toBe("checkins");
    expect(update.mock.calls[0][1]).toBe(row.id);
    expect(update.mock.calls[0][3]).toBe(row.updated_at);
    const saved = update.mock.calls[0][2];
    expect(saved).toMatchObject({ at: row.at, timezone: row.timezone, notes: "Relato corrigido", overall: "nao_avaliado", dose_entry_id: null });
    expect(saved.scores).toEqual(row.scores);
    expect(saved.sleep).toMatchObject({
      hours: 0, latencyMinutes: null, awakenings: 0, bedtime: null, waking: "07:00", status: null,
      restorative: "nao_avaliado", context: "Descanso registrado", extra_sleep: { origem: "legada", desconhecido: null },
      clinical: { extra_clinical: { valor: 0, ausente: null }, context_at_creation: originalFrame() },
    });
    expect(saved.sleep.clinical.unified.context).toEqual({ kind: "livre", purpose: "Rápido", observedAt: row.at });
    expect(saved.sleep.clinical.unified.questions.find((q: { key: string }) => q.key === "humor")).toEqual(originalFrame().questions[0]);
    expect(insert).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("usa a revisão capturada na abertura e mantém o rascunho quando o CAS falha", async () => {
    const row = historicalCheckin();
    const revision = row.updated_at;
    const view = openEdit(row);
    fireEvent.change(screen.getByLabelText("Algo mais que queira registrar?"), { target: { value: "Correção ainda local" } });
    row.updated_at = "2020-01-02T16:00:00.000Z";
    row.notes = "Alteração concorrente";
    view.rerender(<MoodCheckinDialog entry={row} trigger={<button>Editar registro</button>}/>);
    update.mockRejectedValueOnce(new Error("O registro mudou em outra edição."));
    fireEvent.click(screen.getByRole("button", { name: "Salvar correção do check-in" }));
    await waitFor(() => expect(errorToast).toHaveBeenCalledWith("O registro mudou em outra edição."));
    expect(update.mock.calls[0][3]).toBe(revision);
    expect(screen.getByLabelText("Algo mais que queira registrar?")).toHaveValue("Correção ainda local");
    expect(screen.getByRole("button", { name: "Salvar correção do check-in" })).toBeEnabled();
    expect(insert).not.toHaveBeenCalled();
  });

  it.each([{ purpose: "Pós-dose", reference: "dose-2" }, { purpose: "Rápido", reference: null }])(
    "corrige referência explícita para $reference sem reintroduzir o vínculo anterior", async ({ purpose, reference }) => {
      const row = historicalCheckin({ dose_entry_id: "dose-1", related_dose_ids: ["dose-1", "fora-do-prontuario", "futura"],
        sleep: { clinical: { purpose: "Pós-dose", reference_dose_id: "dose-1", unified: JSON.parse(JSON.stringify(originalFrame())) } } });
      workspace.doses.push({ ...workspace.doses[0], id: "dose-2", at: "2020-01-02T13:00:00.000Z" });
      workspace.doses.push({ ...workspace.doses[0], id: "futura", at: "2099-01-01T13:00:00.000Z" });
      openEdit(row);
      if (reference) fireEvent.change(screen.getByLabelText(/^Administração de referência/), { target: { value: reference } });
      else fireEvent.click(screen.getByRole("button", { name: purpose === "Rápido" ? "Como estou" : purpose }));
      fireEvent.click(screen.getByRole("button", { name: "Salvar correção do check-in" }));
      await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
      const saved = update.mock.calls[0][2];
      expect(saved.dose_entry_id).toBe(reference);
      expect(saved.sleep.clinical.reference_dose_id).toBe(reference);
      expect(saved.related_dose_ids).toEqual(reference ? [reference] : []);
      expect(context.mock.calls[0][7]).toEqual(reference ? [reference] : []);
      expect(insert).not.toHaveBeenCalled();
    },
  );

  it.each(["depois-do-checkin", "fora-do-prontuario"])("exige corrigir a referência %s antes de salvar", async reference => {
    const row = historicalCheckin({ dose_entry_id: reference, related_dose_ids: [reference],
      sleep: { clinical: { purpose: "Pós-dose", reference_dose_id: reference } } });
    if (reference === "depois-do-checkin") workspace.doses.push({ ...workspace.doses[0], id: reference, at: "2020-01-03T12:00:00.000Z" });
    openEdit(row);
    expect(screen.getByLabelText(/^Administração de referência/)).toHaveValue("");
    expect(screen.getByRole("alert")).toHaveTextContent("A referência anterior está indisponível");
    fireEvent.click(screen.getByRole("button", { name: "Salvar correção do check-in" }));
    expect(errorToast).toHaveBeenCalledWith("Vincule uma administração registrada antes deste check-in.");
    expect(update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Como estou" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar correção do check-in" }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0][2]).toMatchObject({ dose_entry_id: null, related_dose_ids: [] });
  });

  it("não herda questões ou pontuações históricas ao mudar o tipo do check-in", async () => {
    openEdit(historicalCheckin());
    expect(screen.getByLabelText("escala antiga", { exact: true })).toHaveValue(2.5);
    fireEvent.click(screen.getByRole("button", { name: "Basal / despertar" }));
    expect(screen.queryByLabelText("Humor histórico", { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("escala antiga", { exact: true })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Humor", { exact: true })).toHaveValue(null);
    fireEvent.change(screen.getByLabelText("Energia", { exact: true }), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar correção do check-in" }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    const saved = update.mock.calls[0][2];
    expect(saved.kind).toBe("basal");
    expect(saved.scores.energia).toBe(0);
    expect(saved.scores).not.toHaveProperty("humor");
    expect(saved.scores).not.toHaveProperty("escala_antiga");
    expect(saved.sleep.clinical.context_at_creation).toEqual(originalFrame());
  });

  it("mantém a primeira captura em correções subsequentes", async () => {
    const first = { ...originalFrame(), limitations: ["Primeira captura preservada."] };
    const row = historicalCheckin({ sleep: { clinical: { purpose: "Rápido", unified: JSON.parse(JSON.stringify(originalFrame())), context_at_creation: JSON.parse(JSON.stringify(first)) } } });
    openEdit(row);
    fireEvent.click(screen.getByText("Contexto capturado originalmente"));
    expect(screen.getByText("Primeira captura preservada.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Salvar correção do check-in" }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0][2].sleep.clinical.context_at_creation).toEqual(first);
  });

  it("bloqueia uma correção ao mudar de paciente e rejeita reabrir um registro fora do prontuário", () => {
    const row = historicalCheckin();
    const view = openEdit(row);
    fireEvent.change(screen.getByLabelText("Algo mais que queira registrar?"), { target: { value: "Correção do prontuário anterior" } });
    account.id = "outro";
    workspace.checkins = [];
    view.rerender(<MoodCheckinDialog entry={row} trigger={<button>Editar registro</button>}/>);
    expect(screen.getByRole("alert")).toHaveTextContent("O prontuário ativo mudou");
    expect(screen.queryByDisplayValue("Correção do prontuário anterior")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar correção do check-in" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(screen.getByRole("button", { name: "Editar registro" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(errorToast).toHaveBeenCalledWith("Este check-in não pertence ao prontuário ativo.");
    expect(update).not.toHaveBeenCalled();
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

  it("preserva sono intacto e interpretações ao reabrir, e respeita referência explicitamente limpa", () => {
    const row = historicalCheckin({ dose_entry_id: "referencia-legada" });
    const draft = draftFromCheckin(row);
    expect(draft).toMatchObject({ hours: "0", latency: "", wakeUps: "0", scores: { humor: "0" }, doseRef: "" });
    expect(draft.readings).toEqual(originalFrame().readings);
    expect(checkinSleepChanges(draft, true, row, "livre")).toEqual({});
    expect(checkinSleepChanges({ ...draft, hours: "" }, true, row, "livre")).toEqual({ hours: null });
    expect(checkinSleepChanges({ ...draft, hours: "8" }, false, row, "livre")).toEqual({});
  });

  it("exclui referências futuras, arquivadas e de demonstração mesmo quando o horário informado está adiante", () => {
    const now = Date.parse("2020-01-02T12:00:00.000Z");
    const doses = [workspace.doses[0],
      { ...workspace.doses[0], id: "futura", at: "2020-01-03T12:00:00.000Z" },
      { ...workspace.doses[0], id: "arquivada", archived: true },
      { ...workspace.doses[0], id: "demo", demo: true }];
    expect(eligibleCheckinDoses(doses, "2020-01-05T12:00:00.000Z", now).map(d => d.id)).toEqual(["dose-1"]);
  });
});

it("abre da curva no horário fixado, preserva a tomada ao mover o cursor e grava só o escore relatado",async()=>{
  const initialAt=Date.parse("2020-01-02T05:18:00-03:00");
  const props={patientId:"p",initialAt,initialScale:"100" as const,initialMode:"livre" as const,initialPurpose:"Pós-dose",relatedDoseIds:["dose-1"],trigger:<button>Abrir da curva</button>};
  const view=render(<MoodCheckinDialog {...props}/>);
  fireEvent.click(screen.getByRole("button",{name:"Abrir da curva"}));
  expect(screen.getByLabelText("Quando ocorreu esta observação?")).toHaveValue("2020-01-02T05:18");
  view.rerender(<MoodCheckinDialog {...props} relatedDoseIds={[]} initialAt={initialAt+60000}/>);
  fireEvent.click(screen.getByText("Sintomas e funcionamento"));
  fireEvent.change(screen.getByLabelText("Ansiedade"),{target:{value:"37"}});
  fireEvent.click(screen.getByRole("button",{name:"Salvar check-in"}));
  await waitFor(()=>expect(insert).toHaveBeenCalledTimes(1));
  expect(insert.mock.calls[0][1]).toMatchObject({at:new Date(initialAt).toISOString(),scores:{ansiedade:37},related_dose_ids:["dose-1"]});
});
