import { describe, expect, it } from "vitest";
import { durationDiscrepancy, effectWindows, effectPhase, effectHeight, lastEffectMinute } from "./effect-window";
import { schematicHeight, schematicPeakMinute } from "./effect-schematic";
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

describe("curvas visuais normalizadas, separadas da evidência clínica",()=>{
  it("usa os horários de ápice apenas como desenho e preserva os desfechos clínicos",()=>{
    const meth=windowFor("Metadona"),clon=windowFor("Clonazepam");
    expect(meth[0]!.label).toContain("Analgesia");
    expect(clon[0]!.endRange).toEqual([360,720]);
    const m=meth.find(w=>w.schematic)!,c=clon.find(w=>w.schematic)!;
    expect(m.schematic?.provenance).toBe("exemplo_visual");
    expect(schematicPeakMinute(m.schematic!.points)).toBe(225);
    expect(schematicPeakMinute(c.schematic!.points)).toBe(165);
    expect(lastEffectMinute(m)).toBe(2160);
    expect(lastEffectMinute(meth[0]!)).toBe(480);
    expect(effectHeight(m,225)).toBeNull();
    expect(effectPhase(m,225)).toContain("não Tmax");
    expect(m.detail).toMatch(/NÃO estima concentração/);
    expect(windowFor("Metadona","intravenosa")).toEqual([]);
    expect(windowFor("Clonazepam","sublingual")).toEqual([]);
    const pd={kind:"perfil_pd",effect:"Sedação",source:"Estudo humano",onset:25,comeUpEnd:85,peakEnd:220,offsetEnd:420} as PdModel;
    const combined=effectWindows({route:"oral"} as DoseLog,{name:"Clonazepam"} as Substance,[pd]);
    expect(combined[0]?.label).toBe("Sedação");
    expect(combined.some(w=>Boolean(w.schematic))).toBe(true);
  });
  it("faz subida e descida contínuas, sem saltos nem extrapolação da cauda",()=>{
    for(const drug of ["Metadona","Clonazepam"]){
      const w=windowFor(drug).find(x=>x.schematic)!;
      const p=w.schematic!.points,peak=schematicPeakMinute(p);
      const before=Array.from({length:peak+1},(_,i)=>schematicHeight(p,i)!);
      const after=Array.from({length:2160-peak+1},(_,i)=>schematicHeight(p,peak+i)!);
      expect(before[0]).toBe(0);
      expect(before.at(-1)).toBe(1);
      expect(before.every((v,i)=>i===0||v>=before[i-1]!-1e-9)).toBe(true);
      expect(after.every((v,i)=>i===0||v<=after[i-1]!+1e-9)).toBe(true);
      expect(after.at(-1)).toBeGreaterThan(0);
      expect(schematicHeight(p,2161)).toBeNull();
      expect(schematicHeight(p,-1)).toBeNull();
    }
  });
});

describe("apresentação e coerência da duração",()=>{
  it("preserva a referência IR quando há um perfil PD com duração maior",()=>{
    const m={kind:"perfil_pd",effect:"Atenção",source:"Ficha",onset:30,comeUpEnd:60,peakEnd:360,offsetEnd:480} as PdModel;
    const windows=effectWindows({route:"oral",formulation:"Comprimido IR"} as DoseLog,{name:"Metilfenidato"} as Substance,[m]);
    const reference=windows.find(w=>w.endRange);
    expect(reference?.endRange).toEqual([180,240]);
    expect(durationDiscrepancy(windows[0],reference)).toContain("480 min");
    expect(effectPhase(reference!,150)).toContain("intensidade indeterminada");
  });
  it("respeita o produto oral e mantém a liberação modificada inespecífica em aberto",()=>{
    expect(windowFor("Metilfenidato","oral","Concerta")[0]?.endRange).toEqual([720,720]);
    expect(windowFor("Metilfenidato","oral","Ritalina LA")[0]?.endRange).toEqual([480,480]);
    expect(windowFor("Metilfenidato","oral","XR")).toEqual([]);
    const nasal=windowFor("Metilfenidato","intranasal","IR");
    expect(nasal).toHaveLength(1);
    expect(nasal[0]?.schematic?.provenance).toBe("referencia_comunitaria");
    expect(nasal[0]?.endRange).toBeUndefined();
    expect(nasal[0]?.detail).toMatch(/170–345.*120–240/);
    expect(windowFor("Metilfenidato","intranasal","XR")).toEqual([]);
    expect(windowFor("Metilfenidato","intranasal","")).toEqual([]);
  });
});
