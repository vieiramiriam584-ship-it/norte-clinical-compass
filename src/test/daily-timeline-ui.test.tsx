import {afterEach,describe,expect,it} from "vitest";
import {cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import {DailyTimeline} from "@/components/curves/DailyTimeline";
import {timelineAnchor as now,timelineData,timelineDose,timelineProfile} from "./fixtures/daily-timeline";
import type {DailyDose} from "@/lib/engine/daily-timeline";
import type {CurveProfile} from "@/lib/pharma/types";
const H=3600000;
afterEach(cleanup);
const proxy={...timelineProfile,model:"temporal_proxy" as const,absorptionRatePerMinute:null,superpositionValidated:false,doseScaling:"shape_only" as const,modelSource:"",
 effectOnsetMin:null,effectOnsetMax:null,comeUpDurationMin:null,comeUpDurationMax:null,peakDurationMin:null,peakDurationMax:null,offsetDurationMin:null,offsetDurationMax:null,effectTimelineSource:""};
function mount(rows:DailyDose[],profile:CurveProfile=proxy){return render(<DailyTimeline data={timelineData(rows,profile)} doses={rows} models={[]} observations={[]}
 now={now} anchor={now} selectedTime={null} onSelectTime={()=>{}} colorFor={()=>"#087cbf"}/>);}
describe("leitura da linha do tempo diária",()=>{
 it("abre uma soma PK explícita quando não há fases clínicas completas, sem esconder a hipótese",()=>{
   const {container}=mount([timelineDose("first",now-6*H),timelineDose("second",now-1.25*H)]);
   expect(screen.getByRole("button",{name:"Exposição PK"})).toHaveAttribute("aria-pressed","true");
   expect(screen.getByText(/Mostrando PK estimada/)).toBeInTheDocument();
   const card=screen.getByRole("article");
   expect(within(card).getByText("Soma PK estimada · hipótese linear")).toBeInTheDocument();
   const numeric=card.textContent?.match(/(\d+)%/);
   expect(Number(numeric?.[1])).toBeGreaterThan(100);
   expect(container.querySelectorAll("g[data-series]")).toHaveLength(1);
   expect(container.querySelectorAll('path[data-timeline-part="past"]')).toHaveLength(1);
   expect(container.querySelectorAll('path[data-timeline-part="projection"]')).toHaveLength(1);
   fireEvent.click(screen.getByRole("button",{name:"6 h"}));
   expect(card.textContent?.match(/(\d+)%/)?.[1]).toBe(numeric?.[1]);
 });
 it("quantidade desconhecida mantém as contribuições separadas e identifica a ausência de escala",()=>{
   const {container}=mount([timelineDose("known",now-6*H),timelineDose("unknown",now-H,{is_unknown_dose:true,amount:""})]);
   expect(within(screen.getByRole("article")).getByText("Maior contribuição individual · sem soma")).toBeInTheDocument();
   expect(container.querySelectorAll("g[data-series]")).toHaveLength(2);
   expect(screen.getByText(/Quantidade desconhecida, estimada ou unidade incompatível/)).toBeInTheDocument();
 });
 it("preserva as camadas e retira comparabilidade entre dias ao escolher perfil da janela",()=>{
   const {container}=mount([timelineDose("first",now-26*H),timelineDose("second",now-1.25*H)]);
   fireEvent.click(screen.getByRole("checkbox",{name:"Comparar com ontem no mesmo horário",hidden:true}));
   expect(container.querySelectorAll('path[data-timeline-part="yesterday"]')).toHaveLength(1);
   fireEvent.change(screen.getByRole("combobox",{name:"Escala PK",hidden:true}),{target:{value:"window"}});
   expect(screen.getByRole("checkbox",{name:"Comparar com ontem no mesmo horário",hidden:true})).toBeDisabled();
   expect(container.querySelectorAll('path[data-timeline-part="yesterday"]')).toHaveLength(0);
   expect(screen.getByRole("article").textContent).toMatch(/\d+%/);
   expect(screen.getByRole("article").textContent).toContain("% do máximo nesta janela");
   fireEvent.click(screen.getByRole("button",{name:"Observações"}));
   expect(screen.queryByRole("slider")).not.toBeInTheDocument();
   expect(screen.getByText(/Ausência de registro não significa ausência de sintomas/)).toBeInTheDocument();
 });
 it("efeito com fases documentadas tem sua própria aba e não assume a escala PK",()=>{
   const {container}=mount([timelineDose("first",now-3*H),timelineDose("second",now-H,{amount:"40"})],timelineProfile);
   expect(screen.getByRole("button",{name:"Efeitos"})).toHaveAttribute("aria-pressed","true");
   expect(within(screen.getByRole("article")).getByText("Envelope temporal de fases · não magnitude clínica")).toBeInTheDocument();
   expect(container.querySelectorAll("g[data-series]")).toHaveLength(1);
   expect(Number(screen.getByRole("article").textContent?.match(/(\d+)%/)?.[1])).toBeLessThanOrEqual(100);
 });
});
