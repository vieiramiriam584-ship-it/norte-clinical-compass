import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MedicationLanes } from "@/components/curves/MedicationLanes";

it("preserva o relógio e consulta as duas substâncias entre amostras",()=>{
  const onSelect=vi.fn();
  const lanes=["A","B"].map(id=>({id,name:id,color:"blue",lines:[{key:id}],administrations:[0],
    describe:(t:number)=>[id+" no instante "+t]}));
  const props={lanes,rows:[{t:0,A:0,B:0},{t:1000,A:1,B:0.5}],start:0,end:1000,now:500,cursor:100,onSelect};
  render(<MedicationLanes {...props}/>);
  const plot=screen.getByLabelText("B").parentElement!;
  vi.spyOn(plot,"getBoundingClientRect").mockReturnValue({left:10,width:200} as DOMRect);
  const move=new MouseEvent("pointermove",{clientX:160,bubbles:true});
  fireEvent(plot,move);
  expect(screen.getByText("A no instante 750")).toBeTruthy();
  expect(screen.getByText("B no instante 750")).toBeTruthy();
  expect(screen.getByText(/^Agora /)).toBeTruthy();
  expect(onSelect).not.toHaveBeenCalled();
  fireEvent.click(plot,{clientX:160});
  expect(onSelect).toHaveBeenCalledWith(750);
});
