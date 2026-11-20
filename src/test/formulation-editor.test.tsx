import {fireEvent,render,screen,waitFor} from "@testing-library/react";
import {expect,it,vi} from "vitest";
import {FormulationsTab} from "@/components/substances/FormulationsTab";
import {insertRow,type SubstanceRow} from "@/lib/db/workspace";
vi.mock("@/lib/db/workspace",()=>({useMutate:()=>async(f:()=>Promise<unknown>)=>f(),insertRow:vi.fn(async(_t,row)=>({...row,id:"f"})),updateRow:vi.fn()}));
it("grava solução com teor por mL e id da substância sem exigir modelo PK",async()=>{
 render(<FormulationsTab s={{id:"s",name:"A",generic:"A"} as SubstanceRow} rows={[]}/>);
 fireEvent.click(screen.getByText("Adicionar apresentação"));
 const set=(label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
 set("Nome da apresentação","A líquida");set("Forma farmacêutica","Solução oral");set("Via de administração","Oral");set("Sistema de liberação","IR");
 set("Concentração","2");set("Unidade","mg/mL");set("Fonte do teor","Rótulo de teste");fireEvent.click(screen.getByLabelText("Teor conferido na fonte"));
 fireEvent.click(screen.getByText("Salvar apresentação"));
 await waitFor(()=>expect(insertRow).toHaveBeenCalledWith("substance_formulations",expect.objectContaining({substance_id:"s",strength:"2 mg/mL",product_spec:expect.objectContaining({kind:"liquido",pkModel:null})})));
});
it("troca mg/mL para mg/L e µg/L sem alterar a quantidade física cadastrada",async()=>{
 render(<FormulationsTab s={{id:"s",name:"A",generic:"A"} as SubstanceRow} rows={[]}/>);
 fireEvent.click(screen.getByText("Adicionar apresentação"));
 const set=(label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
 set("Nome da apresentação","A concentração convertida");
 set("Forma farmacêutica","Solução oral");
 set("Via de administração","Oral");
 set("Sistema de liberação","IR");
 set("Concentração","2");
 set("Fonte do teor","Rótulo de teste");
 fireEvent.click(screen.getByLabelText("Teor conferido na fonte"));
 set("Unidade","mg/L");
 expect((screen.getByLabelText("Concentração") as HTMLInputElement).value).toBe("2000");
 set("Unidade","µg/L");
 expect((screen.getByLabelText("Concentração") as HTMLInputElement).value).toBe("2000000");
 fireEvent.click(screen.getByText("Salvar apresentação"));
 await waitFor(()=>expect(insertRow).toHaveBeenLastCalledWith("substance_formulations",expect.objectContaining({
  strength:"2000 µg/mL",
  product_spec:expect.objectContaining({actives:[expect.objectContaining({
   displayVolumeUnit:"L",
   strength:expect.objectContaining({value:2000,unit:"µg",status:"documentado",source:"Rótulo de teste"}),
  })]}),
 })));
});
