import { webcrypto } from "node:crypto";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JournalEntryDialog } from "@/components/journal/JournalEntryDialog";
import { SleepDiaryWorkspace } from "@/components/journal/SleepDiaryWorkspace";
import { displayJournalScore, storedJournalScore } from "@/components/journal/JournalControls";
import { newSleepDraft, sleepDraftPayload } from "@/components/journal/sleep-diary-form";
import { journalFeed } from "@/components/journal/journal-feed";
import { journalInput, journalNights, parseClinicalInput } from "@/components/journal/journal-time";
import type { CheckinRow, JournalRow } from "@/lib/db/workspace";

const { account, workspace, insert, update, errorToast, refetch } = vi.hoisted(() => ({
  account: { id: "p", active: "p" }, workspace: { journal: [] as JournalRow[], checkins: [] as CheckinRow[] },
  insert: vi.fn(), update: vi.fn(), errorToast: vi.fn(), refetch: vi.fn(),
}));
vi.mock("@/lib/db/use-app", () => ({ useApp: () => ({ patient: { id: account.id }, ws: workspace, refetch }) }));
vi.mock("@/lib/db/account-patient", () => ({ requireAccountPatient: async () => ({ id: account.active }) }));
vi.mock("@/lib/db/workspace", () => ({ currentUser: async () => ({ id: "owner" }), insertRow: insert, updateRow: update, useMutate: () => (operation: () => Promise<unknown>) => operation() }));
vi.mock("sonner", () => ({ toast: { error: errorToast, success: vi.fn() } }));

beforeEach(() => {
  vi.clearAllMocks();
  account.id = "p"; account.active = "p";
  workspace.journal = []; workspace.checkins = [];
  insert.mockResolvedValue({ id: "saved" }); update.mockResolvedValue({ id: "updated" });
  refetch.mockResolvedValue(undefined);
  vi.stubGlobal("crypto", webcrypto);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function journal(overrides: Partial<JournalRow> = {}): JournalRow {
  return { id: "j", user_id: "owner", at: "2020-01-02T12:00:00.000Z", created_at: "2020-01-02T12:00:00.000Z", updated_at: "2020-01-02T12:00:00.000Z", title: "Relato original", body: "Uma observação", tags: [], ratings: {}, timed_notes: [], data_nature: "relatado", location: "", archived: false, is_favorite: false, change_reason: null, external_source_id: null, import_batch_id: null, legacy_id: null, legacy_owner_id: null, legacy_payload: { patient_id: "p" }, legacy_updated_at: null, source_label: "", source_system: "mood_diary", ...overrides };
}
function night(overrides: Partial<CheckinRow> = {}): CheckinRow {
  return { id: "n", user_id: "owner", at: "2020-01-02T08:00:00.000Z", created_at: "2020-01-02T08:00:00.000Z", updated_at: "2020-01-02T08:00:00.000Z", kind: "livre", overall: "nao_avaliado", notes: "", scores: {}, sleep: { diary: "night", patient_id: "p", wakeDate: "2020-01-02", hours: 0, awakenings: 0, latencyMinutes: null, context: "Noite original", extra: { ausente: null } }, certainty: "autorrelato", timezone: "America/Sao_Paulo", dose_entry_id: null, related_dose_ids: [], vital_sign_id: null, change_reason: null, ...overrides };
}
function openJournal(row?: JournalRow) {
  if (row) workspace.journal = [row];
  const view = render(<JournalEntryDialog entry={row} trigger={<button>Escrever</button>}/>);
  fireEvent.click(screen.getByRole("button", { name: "Escrever" }));
  return view;
}

describe("relato com detalhes opcionais", () => {
  it("adiciona uma dimensão sem presumir nota e bloqueia envio duplicado", async () => {
    openJournal();
    fireEvent.change(screen.getByLabelText("Relato livre · como foi seu dia?"), { target: { value: "Relato escrito pela pessoa" } });
    fireEvent.click(screen.getByText("Como você se sentiu"));
    fireEvent.click(screen.getByRole("button", { name: "+ Ansiedade" }));
    expect(screen.getByLabelText("Ansiedade")).toHaveValue(null);
    const save = screen.getByRole("button", { name: "Guardar relato" });
    act(() => { fireEvent.click(save); fireEvent.click(save); });
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0]).toMatchObject(["journal_entries", { body: "Relato escrito pela pessoa", ratings: {}, legacy_payload: { patient_id: "p" } }]);
  });

  it("preserva valores e extras do histórico, converte somente a edição explícita e usa a revisão aberta", async () => {
    const row = journal({ ratings: { Ansiedade: 0, Foco: 42.5, metadata: { origem: "legada", limite: null } } });
    const revision = row.updated_at;
    const view = openJournal(row);
    fireEvent.click(screen.getByText("Como você se sentiu"));
    expect(screen.getByLabelText("Ansiedade")).toHaveValue(0);
    expect(screen.getByLabelText("Foco")).toHaveValue(4.25);
    fireEvent.change(screen.getByLabelText("Foco"), { target: { value: "3.1" } });
    row.updated_at = "2020-01-02T13:00:00.000Z";
    view.rerender(<JournalEntryDialog entry={row} trigger={<button>Escrever</button>}/>);
    update.mockRejectedValueOnce(new Error("Conflito de revisão"));
    fireEvent.click(screen.getByRole("button", { name: "Salvar correção do relato" }));
    await waitFor(() => expect(errorToast).toHaveBeenCalledWith("Conflito de revisão"));
    expect(update.mock.calls[0][3]).toBe(revision);
    expect(update.mock.calls[0][2].ratings).toEqual({ Ansiedade: 0, Foco: 31, metadata: { origem: "legada", limite: null } });
    expect(screen.getByLabelText("Foco")).toHaveValue(3.1);
    expect(insert).not.toHaveBeenCalled();
  });

  it("oculta o rascunho e impede salvar em outro paciente", () => {
    const view = openJournal(journal());
    fireEvent.change(screen.getByLabelText("Relato livre · como foi seu dia?"), { target: { value: "Rascunho privado do paciente original" } });
    account.id = "outro"; account.active = "outro"; workspace.journal = [];
    view.rerender(<JournalEntryDialog entry={journal()} trigger={<button>Escrever</button>}/>);
    expect(screen.getByRole("alert")).toHaveTextContent("O prontuário ativo mudou");
    expect(screen.queryByDisplayValue("Rascunho privado do paciente original")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar correção do relato" })).toBeDisabled();
    expect(update).not.toHaveBeenCalled();
  });
});

describe("diário de sono", () => {
  it("mantém rascunhos separados por noite e paciente", () => {
    const view = render(<SleepDiaryWorkspace/>);
    fireEvent.change(screen.getByLabelText("Data do despertar"), { target: { value: "2020-01-02" } });
    fireEvent.change(screen.getByLabelText("Como foi a noite?"), { target: { value: "Rascunho da primeira noite" } });
    fireEvent.change(screen.getByLabelText("Data do despertar"), { target: { value: "2020-01-03" } });
    expect(screen.getByLabelText("Como foi a noite?")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("Como foi a noite?"), { target: { value: "Rascunho da segunda noite" } });
    fireEvent.change(screen.getByLabelText("Data do despertar"), { target: { value: "2020-01-02" } });
    expect(screen.getByLabelText("Como foi a noite?")).toHaveValue("Rascunho da primeira noite");
    account.id = "outro"; account.active = "outro";
    view.rerender(<SleepDiaryWorkspace/>);
    expect(screen.getByLabelText("Como foi a noite?")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Salvar noite" })).toBeDisabled();
  });

  it("preserva zero, nulidade e extras numa correção, com CAS e rascunho após conflito", async () => {
    const row = night(); workspace.checkins = [row]; const revision = row.updated_at;
    const view = render(<SleepDiaryWorkspace/>);
    fireEvent.click(screen.getByRole("button", { name: "Editar noite de 02/01/2020" }));
    expect(screen.getByLabelText("Horas efetivamente dormidas")).toHaveValue(0);
    fireEvent.change(screen.getByLabelText("Como foi a noite?"), { target: { value: "Contexto corrigido" } });
    row.updated_at = "2020-01-02T09:00:00.000Z";
    view.rerender(<SleepDiaryWorkspace/>);
    update.mockRejectedValueOnce(new Error("Conflito de revisão"));
    fireEvent.click(screen.getByRole("button", { name: "Atualizar noite" }));
    await waitFor(() => expect(errorToast).toHaveBeenCalledWith("Conflito de revisão"));
    expect(update.mock.calls[0][3]).toBe(revision);
    expect(update.mock.calls[0][2].sleep).toMatchObject({ hours: 0, awakenings: 0, latencyMinutes: null, extra: { ausente: null }, context: "Contexto corrigido" });
    expect(screen.getByLabelText("Como foi a noite?")).toHaveValue("Contexto corrigido");
    expect(insert).not.toHaveBeenCalled();
  });

  it("salva zero explícito sem preencher ausências e não duplica cliques", async () => {
    render(<SleepDiaryWorkspace/>);
    fireEvent.change(screen.getByLabelText("Data do despertar"), { target: { value: "2020-01-02" } });
    fireEvent.change(screen.getByLabelText("Horas efetivamente dormidas"), { target: { value: "0" } });
    const save = screen.getByRole("button", { name: "Salvar noite" });
    act(() => { fireEvent.click(save); fireEvent.click(save); });
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert.mock.calls[0][1].sleep).toMatchObject({ diary: "night", patient_id: "p", hours: 0, observed_time_known: false });
    expect(insert.mock.calls[0][1].sleep).not.toHaveProperty("awakenings");
    expect(insert.mock.calls[0][1].overall).toBe("nao_avaliado");
  });

  it("busca a versão atual sem perder o rascunho e só a reabre após descarte explícito", async () => {
    workspace.checkins = [night()];
    const view = render(<SleepDiaryWorkspace/>);
    fireEvent.click(screen.getByRole("button", { name: "Editar noite de 02/01/2020" }));
    fireEvent.change(screen.getByLabelText("Como foi a noite?"), { target: { value: "Meu rascunho ainda não salvo" } });
    workspace.checkins = [night({ updated_at: "2020-01-02T10:00:00.000Z", sleep: { diary: "night", patient_id: "p", wakeDate: "2020-01-02", hours: 7, context: "Correção registrada em outra tela" } })];
    view.rerender(<SleepDiaryWorkspace/>);
    expect(screen.getByRole("status")).toHaveTextContent("O registro mudou");
    fireEvent.click(screen.getByText("Revisar rascunho e versão atual"));
    fireEvent.click(screen.getByRole("button", { name: "Buscar versão atual" }));
    await waitFor(() => expect(refetch).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Buscar versão atual" })).toBeEnabled());
    expect(screen.getByLabelText("Como foi a noite?")).toHaveValue("Meu rascunho ainda não salvo");
    expect(screen.getByLabelText("Versão atual da noite")).toHaveTextContent("Correção registrada em outra tela");
    fireEvent.click(screen.getByRole("button", { name: "Descartar rascunho e reabrir esta noite" }));
    expect(screen.getByLabelText("Como foi a noite?")).toHaveValue("Correção registrada em outra tela");
    expect(screen.getByLabelText("Horas efetivamente dormidas")).toHaveValue(7);
    expect(screen.getByRole("button", { name: "Atualizar noite" })).toBeDisabled();
    expect(update).not.toHaveBeenCalled();
  });
});

describe("projeções de diário sem inferência de respostas", () => {
  it("usa o calendário de São Paulo sem reescrever o horário ou JSON do basal histórico", () => {
    const source = night({ kind: "basal", at: "2026-11-21T01:30:00.000Z", sleep: { hours: 0, patient_id: "p" } });
    expect(journalInput(source.at)).toBe("2026-11-20T22:30");
    expect(parseClinicalInput("2026-11-20T22:30")).toBe(source.at);
    expect(journalNights([source])[0].day).toBe("2026-11-20");
    expect(source.sleep).toEqual({ hours: 0, patient_id: "p" });
    expect(source.at).toBe("2026-11-21T01:30:00.000Z");
  });
  it("mantém a conversão de exibição reversível para zero, vazio e valores fracionários", () => {
    for (const value of ["0", "42.5", "100", ""]) expect(storedJournalScore(displayJournalScore(value, "10"), "10")).toBe(value);
  });
  it("valida limites e horários sem calcular sono automaticamente a partir deles", () => {
    const draft = newSleepDraft("p", "2020-01-02", null);
    draft.values = { bedtime: "23:00", waking: "08:00" };
    expect(sleepDraftPayload(draft).sleep).not.toHaveProperty("hours");
    draft.values.hours = "25";
    expect(() => sleepDraftPayload(draft)).toThrow("Confira as durações");
    draft.values.hours = "0";
    draft.values.bedDate = "2020-01-02";
    expect(() => sleepDraftPayload(draft)).toThrow("anteceder o despertar");
  });
  it("não recopia avaliação clínica do basal ao criar uma noite dedicada", () => {
    const source = night({ kind: "basal", sleep: { hours: 0, clinical: { note: "Observação do basal" }, patient_id: "p" } });
    const draft = newSleepDraft("p", "2020-01-02", source); draft.values.context = "Sono descrito";
    expect(sleepDraftPayload(draft).sleep).not.toHaveProperty("clinical");
    expect(sleepDraftPayload(draft).sleep.hours).toBe(0);
  });
  it("combina relatos e check-ins em ordem temporal e aplica busca e favoritos a todos os resultados", () => {
    const narrative = journal({ is_favorite: true, body: "Leitura e trabalho" });
    const check = night({ id: "mood", at: "2020-01-03T12:00:00.000Z", sleep: { clinical: { activity: "Leitura após mudança" } } });
    const filter = { query: "leitura", kind: "all" as const, favorites: false, archived: false };
    expect(journalFeed([narrative], [check, night()], filter).map(item => item.key)).toEqual(["checkin:mood", "journal:j"]);
    expect(journalFeed([narrative], [check], { ...filter, favorites: true }).map(item => item.key)).toEqual(["journal:j"]);
    expect(journalFeed([narrative], [check], { ...filter, archived: true })).toEqual([]);
  });
});
