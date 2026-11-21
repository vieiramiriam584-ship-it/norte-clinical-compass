import { describe, expect, it } from "vitest";
import { effectWindows, effectPhase, effectHeight, lastEffectMinute } from "./effect-window";
import type { DoseLog, Substance } from "@/lib/pharma/types";
import type { PdModel } from "./curves";

const windowFor=(name:string,route="oral",formulation="")=>effectWindows({route,formulation} as DoseLog,{name} as Substance,[]);
describe("janelas clínicas por desfecho",()=>{
  it("distingue tempo até o pico, duração analgésica e meia-vida",()=>{
    const [w]=windowFor("Metadona");
    expect(w.endRange).toEqual([240,480]);
    expect(lastEffectMinute(w)).toBe(480);
    expect(w.plateauEnd).toBeNull();
    expect(effectHeight(w,90)).toBeNull();
    expect(effectPhase(w,-1)).toContain("antes");
    expect(effectPhase(w,45)).toContain("início");
    expect(effectPhase(w,90)).toContain("pico");
    expect(effectPhase(w,300)).toContain("término");
    expect(effectPhase(w,800)).toContain("após");
    expect(windowFor("Metadona","intravenosa")).toEqual([]);
  });
  it("preserva os marcos incompletos da clonidina e a resposta longitudinal da venlafaxina",()=>{
    const [w]=windowFor("Clonidina IR");
    expect(effectPhase(w,130)).toContain("pico");
    expect(effectHeight(w,130)).toBeNull();
    expect(windowFor("Clonidina XR")).toEqual([]);
    expect(windowFor("Venlafaxina XR")).toEqual([]);
  });
  it("distingue a janela do clonazepam da apresentação IR de metilfenidato",()=>{
    expect(windowFor("Clonazepam")[0].endRange).toEqual([360,720]);
    expect(windowFor("Metilfenidato","oral","Comprimido IR")[0].endRange).toEqual([180,240]);
    expect(windowFor("Metilfenidato IR","oral","Comprimido OROS")).toEqual([]);
    expect(windowFor("Metilfenidato","oral","")).toEqual([]);
    expect(windowFor("Clonazepam","sublingual")).toEqual([]);
  });
  it("mantém os horários de avaliação da lisdexanfetamina sem deduzir platô ou offset",()=>{
    const [w]=windowFor("Dimesilato de lisdexanfetamina");
    expect(w.observedAt?.length).toBe(6);
    expect(w.plateauEnd).toBeNull();
    expect(effectPhase(w,480)).toContain("avaliado");
    expect(effectPhase(w,400)).toContain("entre avaliações");
    expect(effectHeight(w,480)).toBeNull();
  });
  it("não cria duração clínica com uma citação que só sustenta a PK",()=>{
    const m={kind:"modelo_de_fases",effect:"Humor",source:"Bula PK",onset:20,comeUpEnd:65,peakEnd:90,offsetEnd:300} as PdModel;
    expect(effectWindows({route:"oral"} as DoseLog,{name:"Venlafaxina XR"} as Substance,[m])).toEqual([]);
  });
  it("usa um platô cadastrado quando duração e fonte são explícitas",()=>{
    const model={kind:"perfil_pd",effect:"Desfecho",source:"Estudo",onset:20,comeUpEnd:65,peakEnd:190,offsetEnd:300} as PdModel;
    const [w]=effectWindows({route:"oral"} as DoseLog,{name:"Metadona"} as Substance,[model]);
    expect(effectHeight(w,100)).toBe(1);
    expect(effectHeight(w,250)).toBeLessThan(1);
    expect(effectPhase(w,120)).toContain("platô");
    expect(effectHeight(w,301)).toBeNull();
  });
});
