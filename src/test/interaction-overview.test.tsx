import {render,screen,within} from "@testing-library/react";
import {expect,it} from "vitest";
import {InteractionOverview} from "@/components/interactions/InteractionOverview";
import {assessCombination} from "@/lib/engine/interactions";
import {toAppData} from "@/lib/db/adapter";
import {dose,referenceWorkspace} from "./fixtures/workspace";

it("mantém a gravidade de uma regra com a cronologia em aberto e qualifica cada fonte",()=>{
  const ws=referenceWorkspace(),at="2026-12-03T05:18:00-03:00";
  const doseIds=["metadona","metilfenidato","clonazepam"].map(name=>dose(ws,name,at));
  const result=assessCombination(ws,toAppData(ws),{doseIds,referenceTime:Date.parse(at)});
  render(<InteractionOverview result={result} assessments={[]}/>);
  const cards=screen.getAllByRole("article");
  const benzo=cards.find(card=>within(card).queryByText("Evidência regulatória para a classe"))!;
  expect(benzo).toHaveTextContent(/Gravidade potencial · (Grave|Potencialmente crítica)/);
  expect(benzo).toHaveTextContent("Exposição PK · Indeterminada neste horário");
  const stimulant=cards.find(card=>within(card).queryByText("Evidência humana de coadministração"))!;
  expect(stimulant).toHaveTextContent("liberação sustentada");
  expect(stimulant).toHaveTextContent("IR oral ou intranasal permanece indeterminada");
  expect(within(stimulant).getByRole("button",{name:"Revisar regra geral deste par"})).toBeInTheDocument();
});
