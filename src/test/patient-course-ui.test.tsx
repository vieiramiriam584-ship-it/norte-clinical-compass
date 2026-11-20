import {render,screen,fireEvent} from "@testing-library/react";
import {it,expect,vi} from "vitest";
import {PatientCourse} from "@/components/patients/PatientCourse";
import type {Workspace} from "@/lib/db/workspace";
vi.mock("@tanstack/react-router",()=>({Link:({children}:{children:React.ReactNode})=><span>{children}</span>}));
it("mostra o relato sem escala e permite escolher o indicador e o período",()=>{
 const at=new Date(Date.now()-60000).toISOString();
 const ws={checkins:[{id:"c",at,overall:"regular",scores:{humor:65,ansiedade:30},sleep:{}}],journal:[{id:"j",at,body:"Consegui retomar o trabalho.",title:"Retorno",ratings:{},archived:false}],doses:[{id:"d",substance_name:"Medicamento A",amount:"10",unit:"mg",at,archived:false}]} as unknown as Workspace;
 render(<PatientCourse ws={ws}/>);
 expect(screen.getByText("Consegui retomar o trabalho.")).toBeTruthy();
 fireEvent.change(screen.getByRole("combobox",{name:"Indicador"}),{target:{value:"ansiedade"}});
 expect(screen.getByRole("heading",{name:"Ansiedade ao longo do tempo"})).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Todo histórico"}));
 expect(screen.getByRole("button",{name:"Todo histórico"}).getAttribute("aria-pressed")).toBe("true");
 expect(screen.getByText(/Traços na faixa inferior/)).toBeTruthy();
});
