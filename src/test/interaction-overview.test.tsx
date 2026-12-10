import {render,screen,within} from "@testing-library/react";
import {expect,it} from "vitest";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {InteractionOverview} from "@/components/interactions/InteractionOverview";
import {assessCombination} from "@/lib/engine/interactions";
import {toAppData} from "@/lib/db/adapter";
import {dose,referenceWorkspace} from "./fixtures/workspace";

it("mantém a gravidade de uma regra com a cronologia em aberto e qualifica cada fonte",()=>{
  const ws=referenceWorkspace(),at="2026-12-03T05:18:00-03:00";
  const doseIds=["metadona","metilfenidato","clonazepam"].map(name=>dose(ws,name,at));
  const metadona=ws.substances.find(s=>s.name.toLowerCase().includes("metadona"))!;
  ws.rules.push({...ws.rules[0]!,id:"regra-testada",owner_substance_id:metadona.id,with_label:"Clonazepam",
    title:"Metadona e clonazepam",severity:"grave",type:"Farmacodinâmica",source:"https://example.test/fonte",
    mechanism:"Regra de classe do cenário de teste",possible_harms:"Sedação",limitations:"Cenário sintético"});
  const result=assessCombination(ws,toAppData(ws),{doseIds,referenceTime:Date.parse(at)});
  render(<QueryClientProvider client={new QueryClient()}><InteractionOverview result={result} assessments={[]} rules={ws.rules}/></QueryClientProvider>);
  const cards=screen.getAllByRole("article");
  const benzo=cards.find(card=>within(card).queryByText("Evidência regulatória para a classe"))!;
  expect(benzo).toHaveTextContent(/Gravidade potencial · (Grave|Potencialmente crítica)/);
  expect(benzo).toHaveTextContent("Exposição PK · Indeterminada neste horário");
  const stimulant=cards.find(card=>within(card).queryByText("Evidência humana de coadministração"))!;
  expect(stimulant).toHaveTextContent("liberação sustentada");
  expect(stimulant).toHaveTextContent("IR oral ou intranasal permanece indeterminada");
  expect(within(stimulant).getByRole("button",{name:"Revisar regra geral deste par"})).toBeInTheDocument();
});

it("preserva pares com exposição residual ou cronologia incerta no quadro atual",()=>{
  const ws=referenceWorkspace(), at="2026-12-03T08:00:00-03:00";
  const doseIds=["metadona","clonazepam"].map(name=>dose(ws,name,at));
  const result=assessCombination(ws,toAppData(ws),{doseIds,referenceTime:Date.parse(at)});
  const pair=result.pairs[0]!;
  function show(pk:boolean|null,effect:boolean|null,residual:boolean|null) {
    const adjusted={...pair,temporal:{...pair.temporal,activeAtReference:pk},
      effectTemporal:{...pair.effectTemporal,activeAtReference:effect},
      residualTemporal:{...pair.residualTemporal,activeAtReference:residual}};
    return <QueryClientProvider client={new QueryClient()}><InteractionOverview currentOnly result={{...result,pairs:[adjusted]}} assessments={[]}/></QueryClientProvider>;
  }
  const view=render(show(false,false,true));
  expect(screen.getByRole("article")).toHaveTextContent("Sobreposição residual estimada");
  view.rerender(show(true,false,null));
  expect(screen.getByRole("article")).toHaveTextContent("Exposição PK sobreposta");
  view.rerender(show(false,null,false));
  expect(screen.getByRole("article")).toHaveTextContent("Cronologia indeterminada");
  view.rerender(show(false,false,false));
  expect(screen.queryByRole("article")).toBeNull();
});
