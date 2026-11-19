import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PatientDiagnosesPanel } from "@/components/patients/PatientDiagnosesPanel";
import { replacePatientDiagnoses } from "@/lib/db/patients";
vi.mock("@/lib/db/patients", () => ({
  usePatientMutate: () => (save: () => Promise<unknown>) => save(),
  replacePatientDiagnoses: vi.fn().mockResolvedValue(undefined),
}));

it("completa F84.O com Enter, edita um registro legado e exclui só o registro escolhido", async () => {
  const existing = [null, "Registro antigo"];
  const view = render(<PatientDiagnosesPanel patientId="teste" existing={existing}/>);
  fireEvent.click(screen.getByRole("button",{name:"Editar"}));
  const input = screen.getByPlaceholderText("Digite código ou descrição para filtrar o catálogo");
  fireEvent.change(input,{target:{value:"F84.O"}});
  await screen.findByRole("button",{name:/F84.0.*Autismo infantil/i});
  fireEvent.keyDown(input,{key:"Enter"});
  expect(screen.getByPlaceholderText("Descrição clínica")).toHaveValue("Autismo infantil");
  fireEvent.change(screen.getByPlaceholderText("Registro de avaliação profissional, documento e data"),{target:{value:"Fonte de teste"}});
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button",{name:"Salvar alterações"}));
  await waitFor(()=>expect(replacePatientDiagnoses).toHaveBeenCalledWith("teste",existing,[null,expect.objectContaining({code:"F84.0",verified_catalog:true})]));
  const next=[null,{name:"Autismo infantil",code:"F84.0",status:"confirmado",source:"Fonte de teste"}];
  view.rerender(<PatientDiagnosesPanel patientId="teste" existing={next}/>);
  fireEvent.click(screen.getByRole("button",{name:"Excluir"}));
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button",{name:"Excluir"}));
  await waitFor(()=>expect(replacePatientDiagnoses).toHaveBeenCalledWith("teste",next,[null]));
});
