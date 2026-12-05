import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DailyTimeline } from "@/components/curves/DailyTimeline";
import { EffectTimeline } from "@/components/curves/EffectTimeline";
import { buildDailyTimeline, dailyPkValue } from "@/lib/engine/daily-timeline";
import { effectHeight, effectWindows } from "@/lib/engine/effect-window";
import { visualPkProxyForDose } from "@/lib/engine/visual-pk-proxy";
import { CLONIDINE_STUDY_PROFILE } from "@/lib/pharma/clonidine-reference";
import { timelineAnchor as now, timelineData, timelineDose } from "./fixtures/daily-timeline";

const min=60_000, at=now-180*min;
function scenario() {
  const rows=[timelineDose("older",at-180*min),timelineDose("selected",at)].map(d=>({...d,substance_name:"Clonidina",amount:"0.15"}));
  const data=timelineData(rows), sub=data.substances[0];
  Object.assign(sub,{name:"Clonidina",generic:"Cloridrato de clonidina",curveProfiles:[]});
  return {rows,data,sub,log:data.logs[1]};
}
afterEach(cleanup);
describe("clonidina oral convencional",()=>{
  it("recupera a PK visual sem alterar a ficha e sem somar o traçado populacional",()=>{
    const {rows,data}=scenario(), snapshot=structuredClone(data);
    const [series]=buildDailyTimeline(data,rows,[],{now,exploratoryPk:true});
    expect(series.summed).toBe(false);
    const trace=series.pk.find(t=>t.dose.id==="selected")!;
    expect(trace.profile.id).toBe(CLONIDINE_STUDY_PROFILE.id);
    expect(dailyPkValue(trace,at)).toBe(0);
    expect(dailyPkValue(trace,at+45*min)).toBeCloseTo(.5);
    expect(dailyPkValue(trace,at+90*min)).toBe(1);
    expect(dailyPkValue(trace,at+(90+762)*min)).toBeCloseTo(.5);
    expect(data).toEqual(snapshot);
  });
  it("respeita perfil local, falta parcial de parâmetros, via, tecnologia e identidade histórica",()=>{
    const {sub,log}=scenario();
    const custom={...CLONIDINE_STUDY_PROFILE,id:"local",tmaxMin:72,tmaxMax:84};
    sub.curveProfiles=[custom];
    expect(visualPkProxyForDose(sub,log)?.profile.id).toBe("local");
    sub.curveProfiles=[{...custom,halfLifeMin:null,halfLifeMax:null}];
    expect(visualPkProxyForDose(sub,log)).toBeNull();
    sub.curveProfiles=[];
    for(const change of [{route:"Intranasal"},{formulation:"Comprimido XR"},{formulation:"Adesivo transdérmico"},{formulation:"Solução oral IR"},{formulation:"Comprimido"},{recordedProduct:{release:"XR"}},{formulationId:"a",recordedProduct:{id:"b"}},{substanceId:"outra"},{formulationId:"produto-ausente"}]){
      const d={...log,...change};
      expect(visualPkProxyForDose(sub,d)).toBeNull();
      expect(effectWindows(d,sub,[]).some(w=>w.pressureStudy)).toBe(false);
    }
  });
  it("traça a PK no dia e as três médias pressóricas nas duas visualizações",()=>{
    const {rows,data,sub,log}=scenario(), windows=effectWindows(log,sub,[]);
    expect(effectHeight(windows.find(w=>w.pressureStudy)!,180)).toBeNull();
    const {container,unmount}=render(<DailyTimeline doses={rows} data={data} models={[]} now={now} anchor={now} selectedTime={null} observations={[]} onSelectTime={()=>{}} colorFor={()=>"#3ac"}/>);
    expect(container.querySelector('[data-curve-layer="pk"] path[data-timeline-part="past"]')).not.toBeNull();
    fireEvent.click(screen.getByRole("button",{name:/^Efeitos$/}));
    expect(screen.getByRole("figure",{name:/pressão arterial média/i})).toBeInTheDocument();
    expect(container.querySelectorAll('[data-study-series="systolic"]')).toHaveLength(1);
    expect(screen.getByText("87,2")).toBeInTheDocument();
    unmount();
    const advanced=render(<EffectTimeline doses={[{id:log.id,name:sub.name,color:"#3ac",at,windows}]} now={now} anchor={now} select={()=>{}}/>);
    const points=advanced.container.querySelector('[data-dose] polyline')?.getAttribute("points")!.split(" ").map(p=>Number(p.split(",")[1]));
    expect(points).toHaveLength(3);
    expect(points![1]).toBeGreaterThan(points![0]);
    expect(points![2]).toBeLessThan(points![1]);
  });
});
