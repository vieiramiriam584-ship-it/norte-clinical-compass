import { describe, expect, it } from "vitest";
import { effectWindows, effectPhase, effectHeight } from "./effect-window";
import type { DoseLog, Substance } from "@/lib/pharma/types";
const windowFor = (name:string, route="oral")=>effectWindows({route} as DoseLog,{name} as Substance,[]);
describe("janelas clínicas por desfecho",()=>{
  it("mantém a duração analgésica independente da meia-vida",()=>{
    const [w]=windowFor("Metadona");
    expect(effectHeight(w,90)).toBe(1);
    expect(effectHeight(w,800)).toBeNull();
    expect(effectPhase(w,800)).toContain("após");
    expect(windowFor("Metadona","intravenosa")).toEqual([]);
  });
  it("preserva um pico parcial sem inventar duração ou amplitude",()=>{
    const [w]=windowFor("Clonidina IR");
    expect(effectPhase(w,130)).toContain("pico");
    expect(effectHeight(w,130)).toBeNull();
    expect(windowFor("Clonidina XR")).toEqual([]);
    expect(windowFor("Venlafaxina XR")).toEqual([]);
  });
});
