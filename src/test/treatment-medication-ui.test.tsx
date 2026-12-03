import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { MedicationOrderEditor } from "@/components/patients/MedicationOrderEditor";
import { TreatmentMedicationCard } from "@/components/patients/TreatmentMedicationCard";
import { medicationOrderDraft, medicationOrderErrors, parseTreatmentTimes } from "@/components/patients/medication-order-form";
import type { PatientMedication } from "@/lib/db/medication-inventory";
import type { DoseRow, Workspace } from "@/lib/db/workspace";

const { insert, update, errorToast, doseDialog, activePatient } = vi.hoisted(() => ({
  insert: vi.fn(), update: vi.fn(), errorToast: vi.fn(), doseDialog: vi.fn(), activePatient: { id: "p" },
}));
vi.mock("@/lib/db/workspace", () => ({ currentUser: async () => ({ id: "owner" }), insertRow: insert, updateRow: update }));
vi.mock("@/lib/db/account-patient", () => ({ requireAccountPatient: async () => ({ id: activePatient.id }) }));
vi.mock("@/lib/db/medication-inventory", () => ({
  useMedicationInventoryMutate: () => (fn: () => Promise<unknown>) => fn(),
  medicationStockTotal: () => [],
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <span>{children}</span> }));
vi.mock("@/components/doses/DoseDialog", () => ({
  DoseDialog: (props: { trigger: ReactNode }) => { doseDialog(props); return props.trigger; },
}));
vi.mock("sonner", () => ({ toast: { error: errorToast, success: vi.fn() } }));

const form = { id: "f", substance_id: "s", label: "Comprimido IR", route: "Oral" };
const target = { key: "foco", label: "Foco", direction: "up" as const, question: "Como esteve o foco?" };
const medication = (): PatientMedication => ({
  id: "m", patient_id: "p", substance_id: "s", medication_name: "Tratamento teste",
  formulation: form.label, route: "Oral", start_date: "2026-12-01", end_date: null,
  status: "ativo", prescribed_dose: "Esquema documentado", frequency: "2 vezes ao dia",
  prescriber: "Fonte original", indication: "Alvo clínico", notes: "", created_at: "revision-0", updated_at: "revision-1", user_id: "owner",
  regimen: {
    amount: "10", strength: "10", unit: "mg", dailyFrequency: "2", time: "",
    continuous: true, diagnoses: ["Diagnóstico A"], targets: [target], reviews: [], tolerance: "Não avaliada",
    scheduleType: "scheduled", scheduledTimes: ["08:00", "20:00"], formulationId: "f",
  },
});
const workspace = (doses: DoseRow[] = []) => ({
  substances: [{ id: "s", name: "Tratamento teste", archived: false }],
  formulations: [form], doses, profile: null, effects: [],
}) as unknown as Workspace;
const dose = (id: string, day: number, hour: number): DoseRow => ({
  id, substance_id: "s", substance_name: "Tratamento teste", formulation_id: "f", formulation: form.label,
  route: "Oral", amount: "10", unit: "mg", at: new Date(2026, 11, day, hour).toISOString(),
  archived: false, demo: false, is_unknown_dose: false, is_dose_estimate: false, is_background_med: false,
  effective_dose: null,
}) as DoseRow;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 23, 0));
  activePatient.id = "p";
  insert.mockResolvedValue({ id: "new" });
  update.mockResolvedValue(medication());
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("edição do tratamento", () => {
  it("preserva o rascunho e a revisão de abertura após outra atualização do cadastro", async () => {
    const original = medication();
    const props = { patientId: "p", ws: workspace(), diagnoses: ["Diagnóstico A"], close: vi.fn() };
    update.mockRejectedValueOnce(new Error("O registro mudou em outra edição."));
    const view = render(<MedicationOrderEditor {...props} medication={original}/>);
    fireEvent.change(screen.getByLabelText(/^Dose por tomada/), { target: { value: "20" } });
    view.rerender(<MedicationOrderEditor {...props} medication={{ ...original, updated_at: "revision-2", notes: "Outra revisão" }}/>);
    expect(screen.getByLabelText(/^Dose por tomada/)).toHaveValue(20);
    expect(screen.getByRole("status")).toHaveTextContent("Seu rascunho foi mantido");
    fireEvent.click(screen.getByRole("button", { name: "Salvar tratamento" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith("patient_medications", "m",
      expect.objectContaining({ regimen: expect.objectContaining({ amount: "20", targets: [target] }) }), "revision-1"));
    expect(screen.getByLabelText(/^Dose por tomada/)).toHaveValue(20);
    expect(props.close).not.toHaveBeenCalled();
  });

  it("separa SOS de duração contínua e preserva alvos, fonte e dados avançados do esquema", async () => {
    const original = medication();
    original.regimen = { ...original.regimen, externalEvidence: { source: "preservar" } } as PatientMedication["regimen"];
    render(<MedicationOrderEditor patientId="p" ws={workspace()} diagnoses={["Diagnóstico A"]} medication={original} close={() => {}}/>);
    fireEvent.change(screen.getByLabelText("Forma de uso"), { target: { value: "as_needed" } });
    fireEvent.change(screen.getByLabelText(/Intervalo mínimo documentado/), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar tratamento" }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0][2]).toMatchObject({
      end_date: null, frequency: "Se necessário (SOS)", prescriber: "Fonte original",
      regimen: { scheduleType: "as_needed", continuous: true, dailyFrequency: "", scheduledTimes: [],
        minIntervalHours: "8", targets: [target], externalEvidence: { source: "preservar" }, formulationId: "f" },
    });
  });

  it("rejeita frequência fracionária e horários incoerentes sem inferir intervalo mínimo", async () => {
    render(<MedicationOrderEditor patientId="p" ws={workspace()} diagnoses={[]} medication={medication()} close={() => {}}/>);
    fireEvent.change(screen.getByLabelText("Tomadas por dia confirmadas"), { target: { value: "2.5" } });
    fireEvent.submit(screen.getByRole("button", { name: "Salvar tratamento" }).closest("form")!);
    expect(update).not.toHaveBeenCalled();
    expect(errorToast).toHaveBeenCalledWith(expect.stringContaining("número inteiro positivo"));
    fireEvent.change(screen.getByLabelText("Tomadas por dia confirmadas"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText(/Horários planejados/), { target: { value: "08:00, 08:00" } });
    fireEvent.submit(screen.getByRole("button", { name: "Salvar tratamento" }).closest("form")!);
    expect(errorToast).toHaveBeenCalledWith(expect.stringContaining("horários repetidos"));
    fireEvent.change(screen.getByLabelText(/Horários planejados/), { target: { value: "08:00, 20:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar tratamento" }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0][2].regimen.minIntervalHours).toBeNull();
  });

  it("não grava o esquema em outro prontuário se a identidade ativa mudou", async () => {
    render(<MedicationOrderEditor patientId="p" ws={workspace()} diagnoses={[]} medication={medication()} close={() => {}}/>);
    fireEvent.change(screen.getByLabelText("Observações"), { target: { value: "Rascunho do paciente original" } });
    activePatient.id = "other";
    fireEvent.click(screen.getByRole("button", { name: "Salvar tratamento" }));
    await waitFor(() => expect(errorToast).toHaveBeenCalledWith(expect.stringContaining("prontuário ativo mudou")));
    expect(update).not.toHaveBeenCalled();
  });
});

describe("cartão do tratamento", () => {
  it("separa dias completos de dias com registros e mantém correção na exposição de origem", () => {
    const m = medication(), rows = [dose("y1", 2, 8), dose("y2", 2, 20), dose("t1", 3, 8), dose("t2", 3, 16), dose("t3", 3, 20)];
    render(<TreatmentMedicationCard medication={m} medications={[m]} patientId="p" ws={workspace(rows)} diagnoses={[]}
      lots={[]} movements={[]} editing={false} anotherEditing={false} onEdit={() => {}} closeEditor={() => {}} onAddLot={() => {}}/>);
    const summary = within(screen.getByRole("region", { name: "Planejado e registrado" }));
    expect(summary.getByText("2 tomada(s)")).toBeInTheDocument();
    expect(summary.getByText("3 registro(s)")).toBeInTheDocument();
    expect(summary.getByText("1 dia(s)")).toBeInTheDocument();
    expect(summary.getByText("2 dia(s)")).toBeInTheDocument();
    expect(screen.getByText(/Lacunas significam ausência de registro/)).toBeInTheDocument();
    expect(doseDialog.mock.calls.some(([props]) => props.dose?.id === "t3")).toBe(true);
    const preset = doseDialog.mock.calls.map(([props]) => props).find(props => props.preset)?.preset;
    expect(preset.meal_context.treatment).toMatchObject({ patientId: "p", mode: "manual", medicationId: "m" });
    expect(preset).not.toHaveProperty("is_background_med");
    expect(insert).not.toHaveBeenCalled();
  });

  it("não transforma dose de referência de esquema variável em uma tomada sugerida", () => {
    const m = medication(); m.regimen = { ...m.regimen, variableDose: true };
    render(<TreatmentMedicationCard medication={m} medications={[m]} patientId="p" ws={workspace()} diagnoses={[]}
      lots={[]} movements={[]} editing={false} anotherEditing={false} onEdit={() => {}} closeEditor={() => {}} onAddLot={() => {}}/>);
    const preset = doseDialog.mock.calls.map(([props]) => props).find(props => props.preset)?.preset;
    expect(preset.amount).toBe("");
    expect(screen.getByText("Dose variável · conferir posologia")).toBeInTheDocument();
  });
});

it("valida horários e mantém dados ausentes distintos de zero no esquema", () => {
  expect(parseTreatmentTimes("8:00, 20:00")).toEqual({ times: ["08:00", "20:00"], error: null });
  expect(parseTreatmentTimes("08:00, 25:00").error).not.toBeNull();
  const draft = medicationOrderDraft(undefined, "p", []);
  draft.medicationName = "Nome informado"; draft.regimen.amount = "";
  expect(medicationOrderErrors(draft)).toEqual([]);
  draft.regimen.amount = "0";
  expect(medicationOrderErrors(draft).length).toBeGreaterThan(0);
});
