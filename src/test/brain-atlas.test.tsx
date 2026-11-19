import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { BrainAtlas } from "@/components/curves/EffectAtlas";
vi.mock("@/lib/db/use-app",()=>({useApp:()=>({
  ws:{doses:[{id:"d"}],effects:[],pdTargets:[],substances:[{id:"s",mechanism:"Mecanismo de teste"}]},data:{}
})}));
vi.mock("@/lib/engine/curves",async(importOriginal)=>{
  const actual=await importOriginal<typeof import("@/lib/engine/curves")>();
  return {...actual,buildPdModels:()=>({models:[{key:"pd:d:foco",doseId:"d",substanceId:"s",substanceName:"Medicamento A",effect:"Foco",category:"cognitivo",intensity:80,startMs:Date.now()-1800000,onset:5,comeUpEnd:15,peakEnd:60,offsetEnd:100}],unavailable:[]})};
});
it("atribui a cor ao potencial no horário e atualiza os detalhes ao explorar",()=>{
  render(<BrainAtlas/>);
  const frontal=screen.getByRole("button",{name:"Córtex pré-frontal · Intensa"});
  expect(frontal.getAttribute("fill")).toBe("#df6159");
  expect(screen.getByText("Mecanismo de teste")).toBeTruthy();
  const neutral=screen.getByRole("button",{name:"Cerebelo · Sem contribuição modelada"});
  fireEvent.mouseEnter(neutral);
  expect(screen.getByText("Sem contribuição modelada para esta região neste horário.")).toBeTruthy();
  fireEvent.click(frontal);
  expect(screen.getByText(/Medicamento A · dose/)).toBeTruthy();
});
