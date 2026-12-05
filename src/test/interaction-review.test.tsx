import {render,screen,fireEvent,waitFor} from "@testing-library/react";
import {expect,it,vi} from "vitest";
import type { AssessmentRow } from "@/lib/db/workspace";
import {PairReview} from "@/components/interactions/PairReview";

const {insert,prepare}=vi.hoisted(()=>({insert:vi.fn(),prepare:vi.fn()}));
vi.mock("@/lib/db/workspace",()=>({insertRow:insert,useMutate:()=>async(fn:()=>Promise<unknown>)=>fn()}));
vi.mock("@tanstack/react-start",()=>({useServerFn:()=>prepare}));
vi.mock("@/lib/ai/interpret.functions",()=>({prepareInteractionReview:vi.fn()}));

it("grava a interpretação confirmada e recupera somente para o mesmo paciente e exposições",async()=>{
  const props={findingKey:"a:b",title:"A + B",exposures:["d2","d1"],original:{status:"automático"},
    patientId:"p1",assessments:[],time:1000,version:"1"};
  const first=render(<PairReview {...props}/>);
  fireEvent.click(screen.getByText("Verificar / editar interpretação"));
  fireEvent.change(screen.getByLabelText("O que você corrigiria e por quê?"),{target:{value:"Fase incerta porque falta o horário."}});
  fireEvent.change(screen.getByLabelText(/Fonte ou observação/),{target:{value:"Registro conferido pela equipe"}});
  first.rerender(<PairReview {...props} time={2000} original={{status:"outro instante"}}/>);
  fireEvent.click(screen.getByText("Organizar localmente"));
  expect(insert).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Confirmar revisão destas administrações"));
  await waitFor(()=>expect(insert).toHaveBeenCalledTimes(1));
  const row={...insert.mock.calls[0]![1],created_at:new Date().toISOString(),id:"review"} as AssessmentRow;
  expect(row.findings).toMatchObject({justification:"falta o horário.",source:"Registro conferido pela equipe"});
  expect(row.reference_time).toBe(new Date(1000).toISOString());
  expect(row.snapshot).toMatchObject({patient_id:"p1",original:{status:"automático"}});
  first.unmount();
  const next=render(<PairReview {...props} assessments={[row]}/>);
  expect(screen.getByText("Fase incerta")).toBeTruthy();
  next.rerender(<PairReview {...props} assessments={[row]} patientId="p2"/>);
  expect(screen.queryByText("Fase incerta")).toBeNull();
  next.rerender(<PairReview {...props} assessments={[row]} exposures={["outra"]}/>);
  expect(screen.queryByText("Fase incerta")).toBeNull();
});

it("envia o contexto do achado e permite revisar o rascunho antes de salvar",async()=>{
  prepare.mockResolvedValue({ok:true,draft:{conclusion:"Janela incerta",reason:"Via divergente"}});
  render(<PairReview findingKey="a:b" title="A + B" exposures={["1"]} original={{}} context="sobreposição inconclusiva" patientId="paciente-restrito" assessments={[]} time={1000} version="1"/>);
  fireEvent.click(screen.getByText("Verificar / editar interpretação"));
  fireEvent.change(screen.getByLabelText("O que você corrigiria e por quê?"),{target:{value:"A via foi intranasal."}});
  fireEvent.click(screen.getByText("Interpretar com IA"));
  await waitFor(()=>expect(prepare).toHaveBeenCalledWith({data:{text:"A via foi intranasal.",context:"A + B · sobreposição inconclusiva"}}));
  expect(await screen.findByDisplayValue("Janela incerta")).toBeTruthy();
});
