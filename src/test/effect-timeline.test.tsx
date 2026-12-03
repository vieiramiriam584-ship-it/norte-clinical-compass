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
  expect(complete).toBeGreaterThanOrEqual(12*h);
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

it("alterna desenho didático e faixa clínica, sem confundir 36 h com eficácia",()=>{
  const h=3600000,base=Date.UTC(2026,10,21,13),select=vi.fn();
  const doses:EffectDose[]=["Metadona","Clonazepam"].map((name,i)=>({
    id:"oral-"+i,name,at:base,color:i?"#8b5cf6":"#2563eb",amount:i?"2 mg":"10 mg",
    windows:effectWindows({route:"oral",formulation:""} as DoseLog,{name} as Substance,[])
  }));
  const {container}=render(<EffectTimeline doses={doses} anchor={base+4*h} now={base+4*h} select={select}/>);
  expect(container.querySelectorAll('[data-schematic-curve="illustrative"]')).toHaveLength(0);
  fireEvent.click(screen.getByRole("button",{name:"Ver fases cadastradas e exemplos"}));
  expect(container.querySelectorAll('[data-schematic-curve="illustrative"]')).toHaveLength(2);
  expect(screen.getByTestId("schematic-disclaimer").textContent).toMatch(/não parâmetros clínicos/);
  expect(Number(screen.getByRole("slider").getAttribute("aria-valuemax"))).toBeGreaterThan(base+34*h);
  fireEvent.click(screen.getByRole("button",{name:"Ver janelas de referência"}));
  expect(container.querySelectorAll('[data-schematic-curve="illustrative"]')).toHaveLength(0);
  expect(screen.getByText(/analgesia de dose única/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Ver fases cadastradas e exemplos"}));
  expect(container.querySelectorAll('[data-schematic-curve="illustrative"]')).toHaveLength(2);
});

it("desenha três arcos IR orais mesmo com fases de 288 min e mantém a via nasal fora da referência oral",()=>{
  const start=Date.UTC(2026,11,2), minute=60000;
  const oral=effectWindows({route:"oral",formulation:"IR"} as DoseLog,{name:"Metilfenidato IR"} as Substance,[]);
  const nasal=effectWindows({route:"intranasal",formulation:"IR"} as DoseLog,{name:"Metilfenidato IR"} as Substance,[]);
  const configured={...oral[0],label:"Fases da ficha",end:288,onsetRange:undefined,endRange:undefined,
    schematic:{provenance:"perfil_cadastrado" as const,points:[[0,0],[90,1],[288,0]] as const,explanation:"Fases da ficha"}};
  const doses=[620,695,1080,1100].map((m,i)=>({id:String(i),name:"Metilfenidato IR",at:start+m*minute,
    color:"orange",windows:i===3?nasal:[configured,...oral]}));
  const {container}=render(<EffectTimeline doses={doses} anchor={start+1351*minute} now={start+1351*minute} select={()=>{}}/>);
  const arcs=Array.from(container.querySelectorAll("[data-clinical-interval]"));
  expect(arcs).toHaveLength(3);
  const contours=arcs.map(arc=>arc.querySelector("path[stroke-dasharray]")?.getAttribute("d"));
  expect(new Set(contours).size).toBe(3);
  expect(contours.every(path=>path?.includes(" C "))).toBe(true);
  expect(container.querySelector('[data-dose="3"] path')).toBeNull();
  expect(oral[0].endRange).toEqual([180,240]);
});
