import {render,screen,fireEvent,waitFor} from "@testing-library/react";
import {expect,it,vi} from "vitest";
import type { AssessmentRow } from "@/lib/db/workspace";
import {PairReview} from "@/components/interactions/PairReview";

const {insert}=vi.hoisted(()=>({insert:vi.fn()}));
vi.mock("@/lib/db/workspace",()=>({insertRow:insert,useMutate:()=>async(fn:()=>Promise<unknown>)=>fn()}));
vi.mock("@tanstack/react-start",()=>({useServerFn:()=>vi.fn()}));
vi.mock("@/lib/ai/interpret.functions",()=>({prepareInteractionReview:vi.fn()}));

it("grava a interpretação confirmada e recupera somente para o mesmo paciente e exposições",async()=>{
  const props={findingKey:"a:b",title:"A + B",exposures:["d2","d1"],original:{status:"automático"},
    patientId:"p1",assessments:[],time:1000,version:"1"};
  const first=render(<PairReview {...props}/>);
  fireEvent.click(screen.getByText("Verificar / editar interpretação"));
  fireEvent.change(screen.getByLabelText("O que você corrigiria e por quê?"),{target:{value:"Fase incerta porque falta o horário."}});
  fireEvent.click(screen.getByText("Organizar localmente"));
  expect(insert).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Confirmar revisão destas administrações"));
  await waitFor(()=>expect(insert).toHaveBeenCalledTimes(1));
  const row={...insert.mock.calls[0]![1],created_at:new Date().toISOString(),id:"review"} as AssessmentRow;
  expect(row.findings).toMatchObject({justification:"falta o horário."});
  expect(row.snapshot).toMatchObject({patient_id:"p1",original:{status:"automático"}});
  first.unmount();
  const next=render(<PairReview {...props} assessments={[row]}/>);
  expect(screen.getByText("Fase incerta")).toBeTruthy();
  next.rerender(<PairReview {...props} assessments={[row]} patientId="p2"/>);
  expect(screen.queryByText("Fase incerta")).toBeNull();
  next.rerender(<PairReview {...props} assessments={[row]} exposures={["outra"]}/>);
  expect(screen.queryByText("Fase incerta")).toBeNull();
});
