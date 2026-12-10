import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {DoseDialog} from "@/components/doses/DoseDialog";
import type {DoseRow,FormulationRow,SubstanceRow,Workspace} from "@/lib/db/workspace";

const state=vi.hoisted(()=>({patientId:"p",record:vi.fn(),update:vi.fn(),error:vi.fn()}));
vi.mock("@/lib/db/account-patient",()=>({
  useAccountPatient:()=>({patient:{id:state.patientId}}),
  requireAccountPatient:async()=>({id:state.patientId}),
}));
vi.mock("@/lib/db/medication-inventory",()=>({useMedicationInventory:()=>({
  data:{medications:[{id:"m",patient_id:"p",substance_id:"s",medication_name:"Tratamento sintético",route:"Oral",formulation:"Comprimido IR",prescribed_dose:"0,1 mg",status:"ativo",start_date:"2020-01-01",end_date:null,regimen:{amount:"0,1",unit:"mg",dailyFrequency:"1"}}]},
  isLoading:false,isError:false,refetch:vi.fn(),
})}));
vi.mock("@/lib/db/patients",()=>({
  usePatientWorkspace:()=>({data:{exposures:[]}}),
  usePatientMutate:()=> (fn:()=>Promise<unknown>)=>fn(),assignDose:vi.fn(),
}));
vi.mock("@/lib/db/workspace",()=>({
  useMutate:()=> (fn:()=>Promise<unknown>)=>fn(),updateRow:state.update,
}));
vi.mock("@/lib/db/record-patient-dose",()=>({recordPatientDose:state.record}));
vi.mock("sonner",()=>({toast:{error:state.error,success:vi.fn()}}));

const ws={substances:[],aliases:[],formulations:[],curves:[],pdProfiles:[],doses:[]} as unknown as Workspace;
const revision="2026-12-02T12:00:00.000Z",laterRevision="2026-12-02T12:01:00.000Z";
const preset:Partial<DoseRow>={substance_id:"s",substance_name:"Tratamento sintético",formulation:"Comprimido IR",route:"Oral",amount:"100",unit:"mcg",at:"2020-01-02T12:00:00Z"};
const dialog=()=> <DoseDialog ws={ws} preset={preset} trigger={<button>Abrir exposição</button>}/>;
function open(){const view=render(dialog());fireEvent.click(screen.getByRole("button",{name:"Abrir exposição"}));return view;}

beforeEach(()=>{
  vi.clearAllMocks();state.patientId="p";
  vi.stubGlobal("crypto",{randomUUID:()=>"11111111-1111-4111-8111-111111111111"});
  // Simulate the server recalculating effective_dose while preserving observed context.
  state.record.mockImplementation(async(_patient,_request,payload)=>({id:"saved",...payload,updated_at:revision,effective_dose:{value:0.1,unit:"mg"}}));
  state.update.mockImplementation(async(_table,id,payload)=>({id,...payload,updated_at:laterRevision,effective_dose:{value:0.1,unit:"mg"}}));
});

const methylPreset:Partial<DoseRow>={substance_id:"mph",substance_name:"Metilfenidato",formulation_id:"product",
  formulation:"Comprimido A",route:"Intranasal",amount:"10",unit:"mg",at:"2020-01-02T12:00:00Z"};
function methylWorkspace(release="IR"):Workspace{
  return {...ws,effects:[],pdTargets:[],sources:[],
    substances:[{id:"mph",name:"Metilfenidato",generic:"Methylphenidate",synonyms:[],archived:false,advanced:{},pd_profile:{},custom:[]} as unknown as SubstanceRow],
    formulations:[{id:"product",substance_id:"mph",label:"Comprimido A",presentation:"Comprimido",route:"Oral",release_type:release,product_spec:null} as unknown as FormulationRow],
  };
}

describe("prévia comunitária de metilfenidato intranasal",()=>{
  it("reconhece IR só no cadastro oral para uma nova exposição IN, sem enviar o snapshot da prévia",async()=>{
    const workspace=methylWorkspace();
    render(<DoseDialog ws={workspace} preset={methylPreset} trigger={<button>Abrir exposição</button>}/>);
    fireEvent.click(screen.getByRole("button",{name:"Abrir exposição"}));
    expect(screen.getByTestId("dose-community-reference")).toHaveTextContent("Referência visual comunitária disponível");
    expect(screen.getByTestId("dose-community-reference")).toHaveTextContent("sem estimar concentração plasmática ou intensidade individual");
    expect(screen.getByRole("link",{name:"Fonte: PsychonautWiki / Journal"})).toHaveAttribute("href","https://psychonautwiki.org/wiki/Methylphenidate");
    expect(screen.queryByText(/gráfico exigirá conferir o vínculo/)).not.toBeInTheDocument();
    expect(screen.queryByText(/sem curva numérica/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Via de administração")).toHaveValue("Intranasal");
    expect(state.record).not.toHaveBeenCalled();expect(state.update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Salvar"}));
    await waitFor(()=>expect(state.record).toHaveBeenCalledTimes(1));
    const payload=state.record.mock.calls[0][2];
    expect(payload).toMatchObject({substance_id:"mph",formulation_id:"product",formulation:"Comprimido A",route:"Intranasal",amount:"10",unit:"mg"});
    expect(payload).not.toHaveProperty("product_snapshot");
    expect(payload).not.toHaveProperty("effective_dose");
    expect(workspace.formulations[0]).toMatchObject({route:"Oral",release_type:"IR",product_spec:null});
    expect(methylPreset).not.toHaveProperty("product_snapshot");
  });

  it("mantém a elegibilidade da apresentação IR histórica quando o cadastro atual foi alterado para XR",()=>{
    const snapshot={id:"product",label:"Comprimido A",presentation:"Comprimido",route:"Oral",release_type:"IR",product_spec:null};
    const original={...methylPreset,id:"existing",updated_at:revision,product_snapshot:snapshot} as DoseRow;
    render(<DoseDialog ws={methylWorkspace("XR")} dose={original} trigger={<button>Editar exposição</button>}/>);
    fireEvent.click(screen.getByRole("button",{name:"Editar exposição"}));
    expect(screen.getByTestId("dose-community-reference")).toBeInTheDocument();
    expect(screen.getByLabelText("Apresentação cadastrada")).toBeDisabled();
    expect(screen.getByLabelText("Via de administração")).toHaveValue("Intranasal");
    expect(original.product_snapshot).toEqual(snapshot);
    expect(state.record).not.toHaveBeenCalled();expect(state.update).not.toHaveBeenCalled();
  });

  it.each(["XR",null])("não substitui a identidade histórica %s pela apresentação IR atual",release=>{
    const snapshot=release?{id:"product",label:"Comprimido A",presentation:"Comprimido",route:"Oral",release_type:release,product_spec:null}:null;
    const original={...methylPreset,id:"existing",updated_at:revision,product_snapshot:snapshot} as DoseRow;
    render(<DoseDialog ws={methylWorkspace()} dose={original} trigger={<button>Editar exposição</button>}/>);
    fireEvent.click(screen.getByRole("button",{name:"Editar exposição"}));
    expect(screen.queryByTestId("dose-community-reference")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Via de administração")).toHaveValue("Intranasal");
    expect(original.product_snapshot).toEqual(snapshot);
    expect(state.record).not.toHaveBeenCalled();expect(state.update).not.toHaveBeenCalled();
  });

  it("remove a referência intranasal ao mudar apenas a via real para oral",()=>{
    render(<DoseDialog ws={methylWorkspace()} preset={methylPreset} trigger={<button>Abrir exposição</button>}/>);
    fireEvent.click(screen.getByRole("button",{name:"Abrir exposição"}));
    expect(screen.getByTestId("dose-community-reference")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Oral"}));
    expect(screen.queryByTestId("dose-community-reference")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Apresentação cadastrada")).toHaveValue("product");
    expect(state.record).not.toHaveBeenCalled();expect(state.update).not.toHaveBeenCalled();
  });
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});

describe("contexto de tratamento na exposição",()=>{
  it("reconhece o tratamento sem checkbox e preserva substância e quantidade originais",async()=>{
    open();
    expect(screen.getByText("Tratamento reconhecido: Tratamento sintético")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox",{name:/Medicação de uso contínuo/i})).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Intensidade percebida após a exposição (autorrelato, não classificação de segurança)"),{target:{value:"forte"}});
    fireEvent.click(screen.getByRole("button",{name:"Salvar"}));
    await waitFor(()=>expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(state.record).toHaveBeenCalledWith("p",expect.any(String),expect.objectContaining({
      substance_id:"s",substance_name:"Tratamento sintético",amount:"100",unit:"mcg",route:"Oral",is_background_med:false,
      meal_context:expect.objectContaining({
        treatment:{version:1,patientId:"p",mode:"auto",medicationId:"m",note:""},
        exposure_observations:{version:1,perceivedIntensity:"forte"},
      }),
    }));
    expect(state.record.mock.calls[0][2]).not.toHaveProperty("effective_dose");
    expect(state.update).not.toHaveBeenCalled();
  });

  it("impede envio duplo e, se falhar o contexto, repete somente a atualização da dose existente",async()=>{
    let resolveRecord:(value:{id:string;updated_at:string})=>void=()=>{};
    state.record.mockImplementationOnce(()=>new Promise(resolve=>{resolveRecord=resolve;}));
    state.update.mockRejectedValueOnce(new Error("Falha transitória do contexto"));
    open();
    const save=screen.getByRole("button",{name:"Salvar"});
    act(()=>{fireEvent.click(save);fireEvent.click(save);});
    await waitFor(()=>expect(state.record).toHaveBeenCalledTimes(1));
    await act(async()=>{resolveRecord({id:"saved",updated_at:revision});});
    await waitFor(()=>expect(screen.getByRole("button",{name:"Concluir contexto"})).toBeEnabled());
    expect(state.error).toHaveBeenCalledWith("Falha transitória do contexto");
    fireEvent.click(screen.getByRole("button",{name:"Concluir contexto"}));
    await waitFor(()=>expect(state.update).toHaveBeenCalledTimes(2));
    expect(state.record).toHaveBeenCalledTimes(1);
    expect(state.update.mock.calls.map(call=>call[1])).toEqual(["saved","saved"]);
    expect(state.update.mock.calls.map(call=>call[3])).toEqual([revision,revision]);
  });

  it("não transfere um rascunho para outro paciente quando o perfil muda com o diálogo aberto",()=>{
    const view=open();
    state.patientId="outro";view.rerender(dialog());
    fireEvent.click(screen.getByRole("button",{name:"Salvar"}));
    expect(state.error).toHaveBeenCalledWith("O prontuário mudou. Feche e reabra a exposição antes de salvar.");
    expect(state.record).not.toHaveBeenCalled();expect(state.update).not.toHaveBeenCalled();
  });

  it("usa a revisão capturada ao abrir mesmo após refresh externo da prop",async()=>{
    const original={...preset,id:"existing",updated_at:revision} as DoseRow;
    const view=render(<DoseDialog ws={ws} dose={original} trigger={<button>Editar exposição</button>}/>);
    fireEvent.click(screen.getByRole("button",{name:"Editar exposição"}));
    fireEvent.change(screen.getByLabelText("Contexto ou motivo da correção (opcional)"),{target:{value:"Meu contexto"}});
    view.rerender(<DoseDialog ws={ws} dose={{...original,updated_at:laterRevision}} trigger={<button>Editar exposição</button>}/>);
    state.update.mockRejectedValueOnce(new Error("O registro mudou em outra edição."));
    fireEvent.click(screen.getByRole("button",{name:"Salvar"}));
    await waitFor(()=>expect(state.error).toHaveBeenCalledWith("O registro mudou em outra edição."));
    expect(state.update).toHaveBeenCalledWith("dose_entries","existing",expect.objectContaining({
      meal_context:expect.objectContaining({treatment:expect.objectContaining({note:"Meu contexto"})}),
    }),revision);
    expect(state.record).not.toHaveBeenCalled();
  });

  it("não adota revisão posterior ao repetir contexto pendente e permite encerrar sem sobrescrever",async()=>{
    state.record.mockResolvedValueOnce({id:"saved",updated_at:revision});
    state.update.mockRejectedValueOnce(new Error("Falha transitória")).mockRejectedValueOnce(new Error("O registro mudou em outra edição."));
    open();fireEvent.click(screen.getByRole("button",{name:"Salvar"}));
    await waitFor(()=>expect(screen.getByRole("button",{name:"Concluir contexto"})).toBeEnabled());
    fireEvent.click(screen.getByRole("button",{name:"Concluir contexto"}));
    await waitFor(()=>expect(state.error).toHaveBeenCalledWith("O registro mudou em outra edição."));
    expect(state.update.mock.calls.map(call=>call[3])).toEqual([revision,revision]);
    expect(state.record).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button",{name:"Encerrar sem aplicar este contexto"}));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("corrige a via real preservando apresentação e identidade do snapshot histórico",async()=>{
    const snapshot={id:"form",label:"Comprimido XR",route:"Oral",version_at:revision,product_spec:null};
    const original={...preset,id:"existing",updated_at:revision,formulation_id:"form",formulation:"Comprimido XR",product_snapshot:snapshot} as DoseRow;
    const formulation=methylWorkspace("XR").formulations[0]!;
    const workspace: Workspace={...ws,formulations:[{...formulation,id:"form",substance_id:"s",label:"Comprimido XR"}]};
    render(<DoseDialog ws={workspace} dose={original} trigger={<button>Editar exposição</button>}/>);
    fireEvent.click(screen.getByRole("button",{name:"Editar exposição"}));
    expect(screen.getByLabelText("Substância da exposição")).toBeDisabled();
    expect(screen.getByLabelText("Apresentação cadastrada")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Via de administração"),{target:{value:"Intranasal"}});
    expect(screen.getByLabelText("Apresentação cadastrada")).toHaveValue("form");
    fireEvent.click(screen.getByRole("button",{name:"Salvar"}));
    await waitFor(()=>expect(state.update).toHaveBeenCalledTimes(1));
    const payload=state.update.mock.calls[0][2];
    expect(payload).toMatchObject({substance_id:"s",formulation_id:"form",formulation:"Comprimido XR",route:"Intranasal"});
    expect(payload).not.toHaveProperty("product_snapshot");
    expect(original.product_snapshot).toEqual(snapshot);
    expect(state.update.mock.calls[0][3]).toBe(revision);
  });
});
