import { fireEvent,render,screen,waitFor } from "@testing-library/react";
import { it,expect,vi } from "vitest";
import { MedicationOrderEditor } from "@/components/patients/MedicationOrderEditor";
import { EMPTY_WORKSPACE,insertRow } from "@/lib/db/workspace";
vi.mock("@/lib/db/medication-inventory",()=>({useMedicationInventoryMutate:()=> (f:()=>Promise<unknown>)=>f()}));
vi.mock("@/lib/db/account-patient",()=>({requireAccountPatient:async()=>({id:"p"})}));
vi.mock("@/lib/db/workspace",async(original)=>({...await original<typeof import("@/lib/db/workspace")>(),currentUser:async()=>({id:"owner"}),insertRow:vi.fn().mockResolvedValue({id:"order"})}));
it("salva apresentação, posologia confirmada, diagnósticos e duração juntos",async()=>{
 const ws={...EMPTY_WORKSPACE,substances:[{id:"s",name:"Substância teste"}],formulations:[{id:"f",substance_id:"s",label:"Cápsula XR",route:"Oral"}]} as unknown as typeof EMPTY_WORKSPACE;
 render(<MedicationOrderEditor patientId="p" ws={ws} diagnoses={["A","B"]} close={()=>{}}/>);
 const change=(name:RegExp,value:string)=>fireEvent.change(screen.getByLabelText(name),{target:{value}});
 change(/^Substância$/,"s");change(/Apresentação e via/,"f");change(/Quantidade por unidade/,"75");change(/Dose por tomada/,"150");change(/Posologia original/,"Tomar 2 comprimidos pela manhã");
 expect(screen.getByText("2 unidade(s) por tomada")).toBeTruthy();
 fireEvent.click(screen.getByText(/Confirmar leitura/));change(/Início do tratamento/,"2026-11-19");
 fireEvent.click(screen.getByLabelText(/Uso contínuo/));fireEvent.click(screen.getByLabelText("A"));fireEvent.click(screen.getByLabelText("B"));
 fireEvent.click(screen.getByText("Salvar tratamento"));
 await waitFor(()=>expect(insertRow).toHaveBeenCalledWith("patient_medications",expect.objectContaining({patient_id:"p",end_date:null,regimen:expect.objectContaining({amount:"150",strength:"75",dailyFrequency:"1",diagnoses:["A","B"],continuous:true})})));
});
