import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { EffectTimeline, type EffectDose } from "@/components/curves/EffectTimeline";
import { effectWindows } from "@/lib/engine/effect-window";
import type { DoseLog, Substance } from "@/lib/pharma/types";

it("mantém quatro medicamentos visíveis e permite isolar a redose com sua janela inteira",()=>{
  const h=3600000,base=Date.UTC(2026,0,3,8),select=vi.fn();
  const doses:EffectDose[]=["Metadona","Clonazepam","Metilfenidato IR","Venlafaxina XR","Metilfenidato IR"].map((name,i)=>({
    id:"dose"+i,name,at:base+(i===4?2:0)*h,color:"teal",amount:"teste",
    windows:effectWindows({route:"oral",formulation:""} as DoseLog,{name} as Substance,[])
  }));
  const {container}=render(<EffectTimeline doses={doses} anchor={base+h} now={base+h} select={select}/>);
  const plot=screen.getByRole("slider");
  const span=()=>Number(plot.getAttribute("aria-valuemax"))-Number(plot.getAttribute("aria-valuemin"));
  const complete=span();
  expect(complete).toBeGreaterThan(12*h);
  expect(container.querySelectorAll("g[data-medication]")).toHaveLength(4);
  expect(container.querySelectorAll("g[data-dose]")).toHaveLength(5);
  expect(screen.getAllByText(/Resposta antidepressiva/).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button",{name:"Aumentar zoom"}));
  expect(span()).toBeLessThan(complete);
  fireEvent.click(screen.getByRole("button",{name:"Ver tudo"}));
  expect(span()).toBe(complete);
  fireEvent.change(screen.getByRole("combobox",{name:"Tomada"}),{target:{value:"dose4"}});
  expect(container.querySelectorAll("g[data-dose]")).toHaveLength(1);
  expect(Number(plot.getAttribute("aria-valuemin"))).toBeLessThan(doses[4].at);
  expect(Number(plot.getAttribute("aria-valuemax"))).toBeGreaterThan(doses[4].at+4*h);
});
