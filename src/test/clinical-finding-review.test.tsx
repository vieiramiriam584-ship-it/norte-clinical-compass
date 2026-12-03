import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClinicalFindingReview, clinicalReviewHistory, clinicalReviewSignature } from "@/components/clinical/ClinicalFindingReview";
import type { AssessmentRow } from "@/lib/db/workspace";

const { insert, error, account } = vi.hoisted(() => ({ insert: vi.fn(), error: vi.fn(), account: { id: "p" } }));
vi.mock("@/lib/db/workspace", () => ({ insertRow: insert, useMutate: () => (fn: () => Promise<unknown>) => fn() }));
vi.mock("@/lib/db/account-patient", () => ({ requireAccountPatient: async () => ({ id: account.id }) }));
vi.mock("sonner", () => ({ toast: { error, success: vi.fn() } }));
const at = Date.parse("2026-11-20T10:00:30Z");
const props = { patientId: "p", findingKey: "pair:a:b", title: "A + B", doseIds: ["a", "b"], referenceTime: at, original: { dose: "10 mg", phase: "pico" }, assessments: [] as AssessmentRow[] };
const row = (values: Partial<AssessmentRow> = {}) => ({ id: "r", created_at: "2026-11-20T12:00:00Z", reference_time: new Date(at).toISOString(), dose_entry_ids: ["b", "a"], snapshot: { patient_id: "p", clinical_review_key: "pair:a:b", original: props.original }, findings: { status: "revisado" }, note: "Hipótese contextualizada", ...values } as AssessmentRow);

beforeEach(() => { vi.clearAllMocks(); account.id = "p"; insert.mockResolvedValue({ id: "saved" }); });
afterEach(cleanup);
describe("revisão clínica rastreável", () => {
  it("isola paciente, horário com segundos e conjunto de doses", () => {
    const correct = row();
    const rows = [correct, row({ id: "other-patient", snapshot: { patient_id: "q", clinical_review_key: "pair:a:b" } }), row({ id: "other-time", reference_time: "2026-11-20T10:00:00Z" }), row({ id: "other-dose", dose_entry_ids: ["a", "c"] })];
    expect(clinicalReviewHistory(rows, "p", "pair:a:b", ["a", "b", "a"], at)).toEqual([correct]);
    expect(clinicalReviewSignature({ a: 0, b: [1, 2] })).toBe(clinicalReviewSignature({ b: [1, 2], a: 0 }));
    expect(clinicalReviewSignature({ a: 0 })).not.toBe(clinicalReviewSignature({ a: null }));
  });
  it("não reaplica uma revisão quando os dados farmacológicos foram alterados", () => {
    const { rerender } = render(<ClinicalFindingReview {...props} assessments={[row()]}/>);
    expect(screen.getByText(/Revisão registrada/)).toBeTruthy();
    rerender(<ClinicalFindingReview {...props} assessments={[row()]} original={{ ...props.original, dose: "20 mg" }}/>);
    expect(screen.queryByText(/Revisão registrada/)).toBeNull();
    expect(screen.getByText(/Os dados ou critérios deste achado mudaram/)).toBeTruthy();
    expect(screen.getByText(/Histórico de revisões deste contexto \(1\)/)).toBeTruthy();
  });
  it("salva o contexto capturado ao abrir, mesmo que o horário da tela mude", async () => {
    const { rerender } = render(<ClinicalFindingReview {...props}/>);
    fireEvent.click(screen.getByText("Revisar / editar interpretação"));
    fireEvent.change(screen.getByLabelText("Interpretação clínica"), { target: { value: "Dados insuficientes; considerar privação do sono." } });
    fireEvent.change(screen.getByLabelText("Fonte ou referência da revisão"), { target: { value: "Entrevista registrada" } });
    rerender(<ClinicalFindingReview {...props} referenceTime={at + 3_600_000} original={{ dose: "20 mg", phase: "declínio" }}/>);
    fireEvent.click(screen.getByText("Salvar revisão"));
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert).toHaveBeenCalledWith("interaction_assessments", expect.objectContaining({ reference_time: new Date(at).toISOString(), snapshot: expect.objectContaining({ patient_id: "p", original: props.original }), findings: expect.objectContaining({ source: "Entrevista registrada" }) }));
  });
  it("bloqueia uma revisão aberta antes da troca de prontuário", async () => {
    const { rerender } = render(<ClinicalFindingReview {...props}/>);
    fireEvent.click(screen.getByText("Revisar / editar interpretação"));
    fireEvent.change(screen.getByLabelText("Interpretação clínica"), { target: { value: "Minha revisão." } });
    account.id = "q";
    rerender(<ClinicalFindingReview {...props} patientId="q"/>);
    fireEvent.click(screen.getByText("Salvar revisão"));
    await waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringMatching(/prontuário mudou/)));
    expect(insert).not.toHaveBeenCalled();
  });
});
