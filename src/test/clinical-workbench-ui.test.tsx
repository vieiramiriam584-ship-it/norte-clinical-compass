import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClinicalWorkbench } from "@/components/clinical/ClinicalWorkbench";
import { EMPTY_WORKSPACE } from "@/lib/db/workspace";
import { workbenchPatch, newWorkbenchDraft } from "@/lib/engine/clinical-workbench";
const mocks = vi.hoisted(() => ({ insert: vi.fn(), update: vi.fn(), error: vi.fn(), success: vi.fn(), accountId: "p", app: {} as Record<string, any> }));
vi.mock("@/lib/db/use-app", () => ({ useApp: () => mocks.app }));
vi.mock("@/lib/db/account-patient", () => ({ requireAccountPatient: async () => ({ id: mocks.accountId }) }));
vi.mock("@/lib/db/medication-inventory", () => ({ useMedicationInventory: () => ({ data: { medications: [] }, isLoading: false, error: null }) }));
vi.mock("@/lib/db/workspace", async importOriginal => ({ ...await importOriginal<object>(), insertRow: mocks.insert, updateRow: mocks.update, useMutate: () => (fn: () => Promise<unknown>) => fn() }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, to, ...rest }: any) => <a href={to} {...rest}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { error: mocks.error, success: mocks.success } }));
const now = Date.parse("2026-12-03T15:00:00Z");
beforeEach(() => {
  vi.clearAllMocks(); mocks.accountId = "p";
  vi.spyOn(Date, "now").mockReturnValue(now);
  mocks.app = { patient: { id: "p", code: "Teste" }, ws: { ...EMPTY_WORKSPACE, chartEntries: [] } };
  mocks.insert.mockResolvedValue({ id: "new" }); mocks.update.mockResolvedValue({ id: "old" });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("fluxo persistente da mesa clínica", () => {
  it("salva uma proposta como registro clínico sem atualizar tratamento ou doses", async () => {
    render(<ClinicalWorkbench referenceTime={now}/>);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Decisões" }), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByRole("button", { name: "Criar decisão em discussão" }));
    fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Rever cobertura funcional" } });
    fireEvent.change(screen.getByLabelText("Estratégia em discussão"), { target: { value: "Discutir redistribuição após conciliar os horários" } });
    fireEvent.change(screen.getByLabelText("Situação"), { target: { value: "agreed" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar acompanhamento" }));
    await waitFor(() => expect(mocks.insert).toHaveBeenCalledOnce());
    expect(mocks.insert).toHaveBeenCalledWith("journal_entries", expect.objectContaining({ source_system: "patient_chart_v1", legacy_payload: expect.objectContaining({ patient_id: "p", workbench: expect.objectContaining({ kind: "decision", status: "agreed" }) }) }));
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("usa revisão capturada ao abrir e mantém o rascunho quando há conflito", async () => {
    const original = { ...workbenchPatch({ ...newWorkbenchDraft("hypothesis", now - 17_000), title: "Causa em investigação" }, "p", [], undefined, now), id: "old", created_at: "2026-12-03T12:00:00Z", updated_at: "revision-open", archived: false };
    mocks.app.ws.chartEntries = [original];
    mocks.update.mockRejectedValueOnce(Error("O registro mudou em outra edição."));
    const { rerender } = render(<ClinicalWorkbench referenceTime={now}/>);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Hipóteses" }), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.change(screen.getByLabelText("Interpretação da revisão"), { target: { value: "Não perder esta discussão" } });
    mocks.app.ws = { ...mocks.app.ws, chartEntries: [{ ...original, updated_at: "revision-new" }] };
    rerender(<ClinicalWorkbench referenceTime={now}/>);
    fireEvent.click(screen.getByRole("button", { name: "Salvar acompanhamento" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledOnce());
    expect(mocks.update.mock.calls[0][3]).toBe("revision-open");
    expect(mocks.update.mock.calls[0][2].at).toBe(original.at);
    expect(mocks.error).toHaveBeenCalledWith("O registro mudou em outra edição.");
    expect((screen.getByLabelText("Interpretação da revisão") as HTMLTextAreaElement).value).toBe("Não perder esta discussão");
  });
  it("não salva após troca da identidade ativa", async () => {
    render(<ClinicalWorkbench referenceTime={now}/>);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Adesão" }), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByRole("button", { name: "Criar apoio à adesão" }));
    fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Organização" } });
    mocks.accountId = "other";
    fireEvent.click(screen.getByRole("button", { name: "Salvar acompanhamento" }));
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith(expect.stringMatching(/prontuário mudou/)));
    expect(mocks.insert).not.toHaveBeenCalled(); expect(mocks.update).not.toHaveBeenCalled();
  });
  it("não transforma barreira selecionada em ação acordada automaticamente", () => {
    render(<ClinicalWorkbench referenceTime={now}/>);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Adesão" }), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByRole("button", { name: "Criar apoio à adesão" }));
    fireEvent.click(screen.getByRole("button", { name: "Acesso / estoque" }));
    expect((screen.getByLabelText("Ação combinada") as HTMLTextAreaElement).value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Usar no rascunho" }));
    expect((screen.getByLabelText("Ação combinada") as HTMLTextAreaElement).value).toContain("Conferir disponibilidade");
    expect(mocks.insert).not.toHaveBeenCalled();
  });
  it("não mostra rascunho de outro paciente quando a identidade do workspace muda", () => {
    const { rerender } = render(<ClinicalWorkbench referenceTime={now}/>);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Decisões" }), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByRole("button", { name: "Criar decisão em discussão" }));
    fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Discussão restrita ao primeiro prontuário" } });
    mocks.app = { ...mocks.app, patient: { id: "other", code: "Outro" } };
    rerender(<ClinicalWorkbench referenceTime={now}/>);
    expect(screen.queryByLabelText("Editar acompanhamento clínico")).toBeNull();
    expect(screen.queryByDisplayValue("Discussão restrita ao primeiro prontuário")).toBeNull();
    expect(mocks.insert).not.toHaveBeenCalled();
  });
});
