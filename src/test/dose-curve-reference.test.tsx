import type {ReactNode} from "react";
import {fireEvent, render, screen} from "@testing-library/react";
import {beforeEach, expect, it, vi} from "vitest";
import {DoseCurveOverview} from "@/components/curves/DoseCurveOverview";
import {effectWindows, type EffectWindow} from "@/lib/engine/effect-window";
import {schematicHeight} from "@/lib/engine/effect-schematic";
import {buildReferenceSubstances} from "@/lib/pharma/catalog-seeds";
import type {DoseLog, Substance} from "@/lib/pharma/types";

const chart=vi.hoisted(()=>({points:[] as Array<{t:number;value:number|null}>,
  tick:undefined as undefined|((value:number)=>string),tooltip:undefined as undefined|((value:number)=>string)}));
vi.mock("recharts",()=>({
  ResponsiveContainer:({children}:{children:ReactNode})=><>{children}</>,
  AreaChart:({data,children}:{data:typeof chart.points;children:ReactNode})=>{chart.points=data;return <div>{children}</div>;},
  XAxis:({tickFormatter}:{tickFormatter:(value:number)=>string})=>{chart.tick=tickFormatter;return null;},
  Tooltip:({labelFormatter}:{labelFormatter:(value:number)=>string})=>{chart.tooltip=labelFormatter;return null;},
  Area:()=>null,CartesianGrid:()=>null,ReferenceLine:()=>null,YAxis:()=>null,
}));
beforeEach(()=>{chart.points=[];chart.tick=undefined;chart.tooltip=undefined;});
const at=Date.UTC(2026,11,2,3,15),minute=60000;
const [community]=effectWindows({route:"IN",formulation:"Comprimido IR"} as DoseLog,{name:"Metilfenidato IR"} as Substance,[]);
const personal:EffectWindow={label:"Fases pessoais",source:"Ficha pessoal",detail:"Tempos sintéticos de teste",onset:15,peak:45,plateauEnd:80,end:300,
  schematic:{provenance:"perfil_cadastrado",points:[[0,0],[15,0],[45,1],[80,1],[300,0]],explanation:"Fases pessoais"}};
const item={id:"dose",label:"Metilfenidato · via intranasal",at,color:"orange",profile:null,windows:[community]};

it("abre a referência comunitária por padrão e usa o mesmo desenho e fuso da linha do tempo",()=>{
  render(<DoseCurveOverview items={[item]}/>);
  expect(screen.getByRole("img",{name:/Referência comunitária/})).toBeInTheDocument();
  expect(screen.getByTestId("dose-curve-origin")).toHaveTextContent("Referência comunitária · índice temporal visual");
  expect(screen.getByRole("link",{name:"PsychonautWiki · cronologia editorial"})).toHaveAttribute("href",community.source);
  expect(screen.getByText(/sem validação PK\/PD individual/)).toBeInTheDocument();
  const sample=chart.points[Math.floor(chart.points.length/2)];
  expect(sample.value).toBeCloseTo(100*schematicHeight(community.schematic!.points,(sample.t-at)/minute)!,8);
  expect(Math.max(...chart.points.map(point=>point.value??0))).toBe(100);
  expect(chart.tick?.(at)).toBe("00:15");
  expect(chart.tooltip?.(at)).toContain("00:15");
});

it("mantém a curva pessoal divergente, prioriza seus tempos e permite comparar a referência",()=>{
  const reference:EffectWindow={label:"Referência temporal sintética",source:"Fonte de teste",detail:"",onset:30,peak:null,plateauEnd:null,end:null,
    onsetRange:[20,40],endRange:[180,240]};
  render(<DoseCurveOverview items={[{...item,windows:[community,reference,personal]}]}/>);
  expect(screen.getByTestId("dose-curve-origin")).toHaveTextContent("Fases pessoais cadastradas");
  expect(screen.getByRole("status")).toHaveTextContent("300 min");
  expect(screen.getByRole("status")).toHaveTextContent("curva cadastrada permanece disponível");
  expect(chart.points.at(-1)?.t).toBe(at+300*minute);
  const middle=chart.points.find(point=>point.t===at+150*minute)!;
  expect(middle.value).toBeCloseTo(100*schematicHeight(personal.schematic!.points,150)!,8);
  fireEvent.change(screen.getByRole("combobox",{name:"Curva"}),{target:{value:community.label}});
  expect(screen.getByTestId("dose-curve-origin")).toHaveTextContent("Referência comunitária");
  expect(chart.points.at(-1)?.t).toBe(at+community.end!*minute);
});

it("mantém a qualidade comunitária explícita quando os tempos já foram salvos na ficha pessoal",()=>{
  render(<DoseCurveOverview items={[{...item,windows:[{...personal,evidence:"community",source:community.source}]}]}/>);
  expect(screen.getByTestId("dose-curve-origin")).toHaveTextContent("Referência comunitária");
  expect(screen.getByRole("link",{name:"PsychonautWiki · cronologia editorial"})).toBeInTheDocument();
});

it("mantém exemplos visuais como escolha explícita",()=>{
  const example:EffectWindow={...personal,label:"Exemplo didático",schematic:{...personal.schematic!,provenance:"exemplo_visual"}};
  render(<DoseCurveOverview items={[{...item,windows:[example]}]}/>);
  expect(screen.queryByRole("img")).toBeNull();
  fireEvent.change(screen.getByRole("combobox",{name:"Curva"}),{target:{value:example.label}});
  expect(screen.getByRole("img",{name:/Exemplo visual/})).toBeInTheDocument();
  expect(screen.getByTestId("dose-curve-origin")).toHaveTextContent("Exemplo visual · sem validação PK/PD");
});

it("permite alternar exposição e fases sem alterar a seleção de outra tomada",()=>{
  const profile=buildReferenceSubstances().find(sub=>sub.id==="seed-clonidine")!.curveProfiles![0]!;
  render(<DoseCurveOverview items={[{...item,profile,windows:[personal]},{...item,id:"outra",label:"Outra tomada"}]}/>);
  expect(screen.getByRole("combobox",{name:"Curva"})).toHaveValue("__pk");
  fireEvent.change(screen.getByRole("combobox",{name:"Curva"}),{target:{value:personal.label}});
  expect(screen.getByTestId("dose-curve-origin")).toHaveTextContent("Fases pessoais");
  fireEvent.change(screen.getByRole("combobox",{name:"Tomada"}),{target:{value:"outra"}});
  expect(screen.getByTestId("dose-curve-origin")).toHaveTextContent("Referência comunitária");
  fireEvent.change(screen.getByRole("combobox",{name:"Tomada"}),{target:{value:item.id}});
  expect(screen.getByRole("combobox",{name:"Curva"})).toHaveValue(personal.label);
});
