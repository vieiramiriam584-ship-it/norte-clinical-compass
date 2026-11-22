import {it,expect,vi} from "vitest";
import {render,fireEvent,screen,waitFor} from "@testing-library/react";
import {PatientTargets} from "@/components/patients/PatientTargets";
import type {Workspace} from "@/lib/db/workspace";
const {save}=vi.hoisted(()=>({save:vi.fn()}));
vi.mock("@/lib/db/workspace",()=>({useMutate:()=>async(f:()=>Promise<unknown>)=>f(),updateRow:save,insertRow:vi.fn(),currentUser:vi.fn()}));
vi.mock("@/lib/db/account-patient",()=>({useAccountPatient:()=>({patient:{id:"p"},account:{profile:{id:"account",updated_at:"v1",settings:{active_patient_id:"p",patientTreatmentTargets:{other:["preserve"]}}}}}),requireAccountPatient:async()=>({id:"p"})}));
vi.mock("@/components/patients/PatientDiagnosesPanel",()=>({diagnosisRows:()=>[]}));
it("abre e salva um sintoma avulso preservando outro prontuário sem habilitar histórico legado",async()=>{
 render(<PatientTargets id="p" ws={{profile:null,scopedTargets:{patientId:"p",values:[]}} as unknown as Workspace}/>);
 fireEvent.click(screen.getByRole("button",{name:"Editar sintomas-alvo"}));
 fireEvent.change(screen.getByLabelText("Adicionar alvo do catálogo"),{target:{value:"ansiedade"}});
 fireEvent.click(screen.getByRole("button",{name:"Salvar alvos"}));
 await waitFor(()=>expect(save).toHaveBeenCalledWith("clinical_profiles","account",{settings:{active_patient_id:"p",patientTreatmentTargets:{other:["preserve"],p:[expect.objectContaining({key:"ansiedade"})]}}},"v1"));
});
