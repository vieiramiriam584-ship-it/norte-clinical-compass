import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DoseCurveOverview } from "@/components/curves/DoseCurveOverview";

vi.mock("recharts",async importOriginal=>({
  ...await importOriginal<typeof import("recharts")>(),
  ResponsiveContainer:()=>null,
}));

it("abre uma única tomada e troca para uma apresentação sem inventar uma curva",()=>{
  const item={id:"a",at:Date.UTC(2026,1,1,10),color:"cyan",profile:null,label:"Medicamento A",windows:[
    {label:"Fases registradas",detail:"",source:"Ficha",onset:10,peak:40,plateauEnd:50,end:180}
  ]};
  render(<DoseCurveOverview items={[item,{...item,id:"b",label:"Medicamento B",windows:[]}]}/>);
  expect(screen.getAllByRole("img")).toHaveLength(1);
  fireEvent.change(screen.getByRole("combobox",{name:"Tomada"}),{target:{value:"b"}});
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getByText(/ainda não permitem estimar/)).toBeInTheDocument();
});


it("oferece navegação e seleção do instante na curva individual",()=>{
  const at=Date.UTC(2026,1,1,10);
  render(<DoseCurveOverview items={[{id:"a",at,color:"cyan",profile:null,label:"Medicamento A",windows:[{label:"Fases",detail:"",source:"Ficha",onset:10,peak:40,plateauEnd:50,end:180}]}]}/>);
  const plot=screen.getByRole("slider",{name:"Navegar pela curva desta tomada"});
  const before=Number(plot.getAttribute("aria-valuemax"))-Number(plot.getAttribute("aria-valuemin"));
  fireEvent.click(screen.getByRole("button",{name:"Aumentar zoom"}));
  expect(Number(plot.getAttribute("aria-valuemax"))-Number(plot.getAttribute("aria-valuemin"))).toBeLessThan(before);
  fireEvent.click(screen.getByRole("button",{name:"Ver tudo"}));
  expect(Number(plot.getAttribute("aria-valuemax"))-Number(plot.getAttribute("aria-valuemin"))).toBe(before);
});
