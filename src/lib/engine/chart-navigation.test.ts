import { describe, expect, it } from "vitest";
import { atFraction, fitTimes, hour, transformRange, translateRange, widthOf } from "./chart-navigation";
const base={start:20*hour,end:44*hour};
describe("navegação temporal",()=>{
  it("enquadra a primeira tomada, o último ponto residual e o relógio com margem",()=>{
    const fit=fitTimes([0,10*hour,1000*hour,NaN],12*hour);
    expect(fit.start).toBeLessThan(0);
    expect(fit.end).toBeGreaterThan(1000*hour);
    expect(widthOf(fitTimes([],0))).toBeGreaterThanOrEqual(hour);
  });
  it("mantém o horário sob o ponteiro e aceita pinça com translação do centro",()=>{
    expect(atFraction(transformRange(base,.5,.75),.75)).toBe(atFraction(base,.75));
    const moved=transformRange(base,.4,.3,.65);
    expect(atFraction(moved,.65)).toBeCloseTo(atFraction(base,.3),4);
    expect(widthOf(moved)).toBeCloseTo(widthOf(base)*.4,4);
  });
  it("mover a janela preserva sua largura e limites numéricos de zoom",()=>{
    expect(widthOf(translateRange(base,.3))).toBeCloseTo(widthOf(base),4);
    expect(widthOf(transformRange(base,0,.5))).toBe(15*60000);
    expect(widthOf(transformRange(base,1e12,.5))).toBe(90*24*hour);
  });
});
