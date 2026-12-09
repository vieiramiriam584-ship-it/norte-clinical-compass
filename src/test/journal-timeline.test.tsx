import {render,screen} from "@testing-library/react";
import {expect,it} from "vitest";
import {JournalTimeline} from "@/components/curves/JournalTimeline";
import {timelineAnchor,timelineData,timelineDose} from "./fixtures/daily-timeline";
it("mostra um traçado por tomada em escala comum, com horários e sem escala PK residual",()=>{
 const now=timelineAnchor+4*3600000;
 const doses=[timelineDose("one",now-3600000),timelineDose("two",now-1800000)];
 const {container}=render(<JournalTimeline data={timelineData(doses)} doses={doses} now={now} anchor={now} models={[]} observations={[]} selectedTime={null} onSelectTime={()=>{}} colorFor={()=>"#669988"}/>);
 expect(container.querySelectorAll("[data-effect-dose]")).toHaveLength(2);
 expect(container.querySelectorAll("time")).toHaveLength(2);
 expect(screen.getByRole("slider",{name:"Linha de efeitos por tomada"})).toBeInTheDocument();
 expect(screen.queryByText(/cauda residual|400%/i)).toBeNull();
});
