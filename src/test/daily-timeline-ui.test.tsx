import {afterEach,describe,expect,it,vi} from "vitest";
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
   expect(screen.getByRole("button",{name:"Dia"})).toHaveAttribute("aria-pressed","true");
   fireEvent.click(screen.getByRole("button",{name:"Exposição PK"}));
   expect(screen.getByRole("button",{name:"Exposição PK"})).toHaveAttribute("aria-pressed","true");
   expect(screen.getByText(/Mostrando PK estimada/)).toBeInTheDocument();
   const card=screen.getByRole("article");
   expect(within(card).getByText("Soma PK estimada · hipótese linear")).toBeInTheDocument();
   const joint=within(card).getByLabelText("Leitura conjunta do gráfico");
   const numeric=joint.textContent?.match(/(\d+)%/);
   expect(within(card).getByLabelText("Percentual do pico desta tomada")).toHaveTextContent("100%");
   expect(Number(numeric?.[1])).toBeGreaterThan(100);
   expect(container.querySelectorAll("g[data-series]")).toHaveLength(1);
   expect(container.querySelectorAll('path[data-timeline-part="past"]')).toHaveLength(1);
   expect(container.querySelectorAll('path[data-timeline-part="projection"]')).toHaveLength(1);
   fireEvent.click(screen.getByRole("button",{name:"6 h"}));
   expect(joint.textContent?.match(/(\d+)%/)?.[1]).toBe(numeric?.[1]);
 });
 it("quantidade desconhecida mantém as contribuições separadas e identifica a ausência de escala",()=>{
   const {container}=mount([timelineDose("known",now-6*H),timelineDose("unknown",now-H,{is_unknown_dose:true,amount:""})]);
   fireEvent.click(screen.getByRole("button",{name:"Exposição PK"}));
   expect(within(screen.getByRole("article")).getByText("Maior contribuição individual · sem soma")).toBeInTheDocument();
   expect(container.querySelectorAll("g[data-series]")).toHaveLength(2);
   expect(screen.getByText(/Quantidade desconhecida, estimada ou unidade incompatível/)).toBeInTheDocument();
 });
 it("preserva as camadas e retira comparabilidade entre dias ao escolher perfil da janela",()=>{
   const {container}=mount([timelineDose("first",now-26*H),timelineDose("second",now-1.25*H)]);
   fireEvent.click(screen.getByRole("button",{name:"Exposição PK"}));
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
   fireEvent.click(screen.getByRole("button",{name:"Efeitos"}));
   expect(screen.getByRole("button",{name:"Efeitos"})).toHaveAttribute("aria-pressed","true");
   expect(within(screen.getByRole("article")).getByText("do pico do traçado desta tomada")).toBeInTheDocument();
   expect(container.querySelectorAll("g[data-series]")).toHaveLength(1);
   expect(Number(screen.getByRole("article").textContent?.match(/(\d+)%/)?.[1])).toBeLessThanOrEqual(100);
 });
 it("o dia reúne uma série oral PK e uma série intranasal de fases, identificando cada origem",()=>{
   const rows=[timelineDose("oral",now-2*H),timelineDose("nasal",now-.5*H,{route:"Intranasal",formulation:"Comprimido IR intranasal"})];
   const data=timelineData(rows,proxy);
   data.substances[0].curveProfiles!.push({...timelineProfile,id:"nasal-phases",route:"Intranasal",formulation:"Comprimido IR intranasal",source:"",effectTimelineSource:"",model:"temporal_proxy",
     tmaxMin:null,tmaxMax:null,halfLifeMin:null,halfLifeMax:null,absorptionRatePerMinute:null,modelSource:"",superpositionValidated:false});
   const {container}=render(<DailyTimeline data={data} doses={rows} models={[]} observations={[]} now={now} anchor={now} selectedTime={null} onSelectTime={()=>{}} colorFor={()=>"#087cbf"}/>);
   expect(screen.getByRole("button",{name:"Dia"})).toHaveAttribute("aria-pressed","true");
   expect(container.querySelectorAll('g[data-curve-layer="pk"]')).toHaveLength(1);
   expect(container.querySelectorAll('g[data-curve-layer="effects"]')).toHaveLength(1);
   expect(container.querySelectorAll('[data-dose-marker]')).toHaveLength(2);
   expect(screen.getByRole("button",{name:/Substância sintética Oral · PK/})).toBeInTheDocument();
   expect(screen.getByRole("button",{name:/Substância sintética Intranasal · Fases/})).toBeInTheDocument();
   expect(screen.getByText(/fases configuradas sem fonte/)).toBeInTheDocument();
   fireEvent.click(screen.getByRole("button",{name:"Exposição PK"}));
   expect(container.querySelectorAll('g[data-curve-layer="pk"]')).toHaveLength(1);
   expect(container.querySelectorAll('g[data-curve-layer="effects"]')).toHaveLength(0);
   expect(screen.getByText("Tomada registrada · PK não calculada")).toBeInTheDocument();
   fireEvent.click(screen.getByRole("button",{name:"Ver curva de efeitos"}));
   expect(screen.getByRole("button",{name:"Efeitos"})).toHaveAttribute("aria-pressed","true");
   expect(container.querySelectorAll('g[data-curve-layer="effects"]')).toHaveLength(1);
 });
 it("uma tomada sem modelo mantém marcador, motivo visível e acesso à ficha",()=>{
   const row=timelineDose("unmodeled",now-.1*H,{route:"Intranasal",formulation:"Comprimido IR intranasal"});
   const {container}=mount([row]);
   expect(container.querySelector('[data-dose-marker="unmodeled"]')).toBeInTheDocument();
   expect(container.querySelectorAll('g[data-series]')).toHaveLength(0);
   fireEvent.click(screen.getByRole("button",{name:"Efeitos"}));
   const article=screen.getByRole("article");
   expect(within(article).getByText("Tomada registrada · fases não calculadas")).toBeInTheDocument();
   expect(within(article).getByRole("link",{name:"Revisar perfil de curva"})).toHaveAttribute("href","/substancias/synthetic-s?aba=formulacoes");
   fireEvent.click(screen.getByRole("button",{name:/Substância sintética Intranasal · Registro/}));
   expect(container.querySelector('[data-dose-marker="unmodeled"]')).not.toBeInTheDocument();
   fireEvent.click(screen.getByRole("button",{name:"Mostrar todas as séries"}));
   expect(container.querySelector('[data-dose-marker="unmodeled"]')).toBeInTheDocument();
 });
 it("identifica a evidência comunitária de fases pessoais e oferece origem e edição",()=>{
   const row=timelineDose("personal-community",now-.5*H,{route:"Intranasal"});
   const profile={...timelineProfile,route:"Intranasal",effectTimelineSource:"https://psychonautwiki.org/wiki/Methylphenidate",model:"temporal_proxy" as const,
     tmaxMin:null,tmaxMax:null,halfLifeMin:null,halfLifeMax:null,absorptionRatePerMinute:null,modelSource:"",superpositionValidated:false};
   const {container}=mount([row],profile);
   fireEvent.click(screen.getByRole("button",{name:"Efeitos"}));
   const card=screen.getByRole("article");
   expect(screen.getByRole("button",{name:/Intranasal · Ref\. comunitária/})).toBeInTheDocument();
   expect(screen.getByText(/Referência comunitária: tempos editoriais/)).toBeInTheDocument();
   expect(screen.queryByText(/fases configuradas sem fonte/)).not.toBeInTheDocument();
   expect(within(card).getByText("Referência comunitária · índice temporal visual")).toBeInTheDocument();
   expect(within(card).getByRole("link",{name:"Fonte: PsychonautWiki/Journal"})).toHaveAttribute("href",profile.effectTimelineSource);
   expect(within(card).getByRole("link",{name:"Editar fases pessoais"})).toHaveAttribute("href","/substancias/synthetic-s?aba=formulacoes");
   fireEvent.click(within(card).getByText("Tempos e limites desta referência"));
   expect(within(card).getByText(/Onset, come-up, duração do pico/)).toBeVisible();
   expect(container.querySelectorAll('g[data-curve-layer="effects"]')).toHaveLength(1);
   expect(container.querySelectorAll('g[data-curve-layer="pk"]')).toHaveLength(0);
 });
 it("os tempos documentais permanecem visíveis junto à PK, sem virarem uma curva PD",()=>{
   const row=timelineDose("clonidine-reference",now-H,{substance_name:"Clonidina IR"}),data=timelineData([row],proxy);
   data.substances[0].name="Clonidina IR";data.substances[0].generic="Clonidina";
   const {container}=render(<DailyTimeline data={data} doses={[row]} models={[]} observations={[]} now={now} anchor={now} selectedTime={null} onSelectTime={()=>{}} colorFor={()=>"#087cbf"}/>);
   fireEvent.click(screen.getByRole("button",{name:"Exposição PK"}));
   expect(screen.getByText("Referências de efeito · separadas da curva PK")).toBeInTheDocument();
   expect(container.querySelectorAll('[data-reference-marker]')).toHaveLength(2);
   expect(container.querySelectorAll('g[data-curve-layer="effects"]')).toHaveLength(0);
 });
 it("recupera a última tomada fora da janela mesmo quando sua série está oculta",()=>{
   const row=timelineDose("older-than-window",now-30*H);
   const {container}=mount([row]);
   expect(container.querySelector('[data-dose-marker="older-than-window"]')).not.toBeInTheDocument();
   fireEvent.click(screen.getByRole("button",{name:/Substância sintética Oral · PK/}));
   fireEvent.click(screen.getByRole("button",{name:"Ir à última tomada"}));
   expect(container.querySelector('[data-dose-marker="older-than-window"]')).toBeInTheDocument();
   expect(screen.queryByText(/A última tomada está fora desta janela/)).not.toBeInTheDocument();
   expect(screen.queryByRole("button",{name:"Mostrar todas as séries"})).not.toBeInTheDocument();
 });
});

it("identifica redoses pelo marcador e permite escolher a outra tomada pelo teclado",()=>{
 const {container}=mount([timelineDose("first",now-2*H,{amount:"7"}),timelineDose("second",now-H,{amount:"12"})]);
 fireEvent.click(container.querySelector('[data-dose-marker="first"]')!);
 const card=screen.getByRole("region",{name:"Detalhes da tomada"});
 expect(card).toHaveTextContent("7 mg");
 fireEvent.change(screen.getByLabelText("Inspecionar tomada"),{target:{value:"second"}});
 expect(screen.getByRole("region",{name:"Detalhes da tomada"})).toHaveTextContent("12 mg");
 fireEvent.click(screen.getByRole("button",{name:"Ampliar este intervalo"}));
 expect(screen.getByRole("region",{name:"Detalhes da tomada"})).toHaveTextContent("12 mg");
});

it("às 05:18 atribui a leitura das 05:16 àquela dose e identifica quem sustenta os 90% da série",()=>{
 const time=Date.parse("2026-12-03T05:18:00-03:00"), minute=60000;
 const nasal={substance_name:"Metilfenidato IR",route:"Intranasal"};
 const rows=[timelineDose("antes",time-120*minute,nasal),timelineDose("oral",time-11*minute,{substance_name:nasal.substance_name}),
   timelineDose("recente",time-2*minute,nasal)];
 const data=timelineData(rows,proxy);
 Object.assign(data.substances[0],{name:nasal.substance_name,generic:"Metilfenidato"});
 const onSelectTime=vi.fn();
 const props={data,doses:rows,models:[],observations:[],now:time,anchor:time,selectedTime:null,onSelectTime,colorFor:()=>"#087cbf"};
 const {container,rerender}=render(<DailyTimeline {...props}/>);
   fireEvent.click(screen.getByRole("button",{name:"Efeitos"}));
 const nasalCard=screen.getAllByRole("article").find(node=>node.textContent?.includes("Intranasal"))!;
 const reading=within(nasalCard).getByLabelText("Leitura desta tomada");
 expect(reading).toHaveTextContent("05:16");
 expect(reading).toHaveTextContent("05:18 · 2 min após a tomada");
 expect(within(reading).getByLabelText("Percentual do pico desta tomada")).toHaveTextContent(/^0%$/);
 expect(reading).toHaveTextContent("antes do início da referência comunitária");
 expect(reading).not.toHaveTextContent("declínio");
 expect(within(nasalCard).getByLabelText("Leitura conjunta do gráfico")).toHaveTextContent("90% · tomada de 03/12, 03:18");
 fireEvent.change(screen.getByLabelText("Inspecionar tomada"),{target:{value:"antes"}});
 expect(onSelectTime).not.toHaveBeenCalled();
 expect(reading).toHaveTextContent("Tomada selecionada");
 expect(within(reading).getByLabelText("Percentual do pico desta tomada")).toHaveTextContent(/^90%$/);
 expect(reading).toHaveTextContent("declínio");
 expect(container.querySelector('[data-selected-dose="antes"]')).toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"6 h"}));
 expect(reading).toHaveTextContent("Leitura em 03/12, 05:18");
 fireEvent.change(screen.getByLabelText("Inspecionar tomada"),{target:{value:"recente"}});
 rerender(<DailyTimeline {...props} selectedTime={time-3*minute}/>);
 expect(reading).toHaveTextContent("Tomada posterior ao horário de leitura");
 expect(within(reading).getByLabelText("Percentual do pico desta tomada")).toHaveTextContent("—");
});

it("no resumo do dia exclui histórico vencido e separa a tomada intranasal ativa",()=>{
 const time=Date.parse("2026-12-09T16:21:00-03:00");
 const rows=[timelineDose("novembro",time-21*24*H),timelineDose("hoje",time-H,{route:"Intranasal",substance_name:"Metilfenidato IR"})];
 const data=timelineData(rows,proxy);
 Object.assign(data.substances[0],{name:"Metilfenidato IR",generic:"Metilfenidato"});
 render(<DailyTimeline data={data} doses={rows} models={[]} observations={[]} now={time} anchor={time} selectedTime={null} onSelectTime={()=>{}} colorFor={()=>"#087cbf"}/>);
 const card=screen.getByRole("article");
 expect(card).toHaveTextContent("Intranasal");
 expect(card).toHaveTextContent("10 mg");
 expect(card).toHaveTextContent("Pico de referência");
 expect(card).not.toHaveTextContent("18/11");
});
