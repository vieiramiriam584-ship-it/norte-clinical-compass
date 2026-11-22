import {useState} from "react";
import {render,screen,fireEvent} from "@testing-library/react";
import {expect,it} from "vitest";
import {TargetPicker} from "@/components/patients/TargetPicker";
import type {Target} from "@/lib/engine/treatment-checkin";
function Example(){const [value,set]=useState<Target[]>([]);return <TargetPicker value={value} change={set}/>;}
it("permite revisar a interpretação antes de vincular um alvo e evita duplicá-lo",()=>{
 render(<Example/>);
 fireEvent.change(screen.getByLabelText("Descrever sintoma-alvo"),{target:{value:"dificuldade de iniciar tarefas"}});
 expect(screen.getByText(/quanto conseguiu dar o primeiro passo/i)).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Confirmar alvo"}));
 expect(screen.getByRole("button",{name:"Remover Iniciação de tarefas"})).toBeTruthy();
 fireEvent.change(screen.getByLabelText("Descrever sintoma-alvo"),{target:{value:"dificuldade de começar uma tarefa"}});
 expect((screen.getByRole("button",{name:"Confirmar alvo"}) as HTMLButtonElement).disabled).toBe(true);
});
