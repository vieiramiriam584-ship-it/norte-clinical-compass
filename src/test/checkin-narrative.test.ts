import {describe,expect,it} from "vitest";
import {observedCheckinStatements,observedCheckinText} from "@/lib/engine/checkin-narrative";

describe("narrativa literal dos check-ins",()=>{
  it("inclui atividade, mudança e efeitos mesmo sem notes, preservando a origem e as negativas",()=>{
    const row={notes:"",sleep:{confounders:"Noite interrompida",clinical:{activity:"Trabalhando no computador",change:"Consegui começar a tarefa",effect_summary:"Não senti sonolência",summary:"RESUMO GERADO",unified:{readings:[{meaning:"INTERPRETAÇÃO DE IA",quote:"Não senti sonolência"}],exposures:[{pd:"CURVA MODELADA"}]}}}};
    const statements=observedCheckinStatements(row),text=observedCheckinText(row);
    expect(statements.map(s=>s.field)).toEqual(["activity","change","effect_summary","sleep.confounders"]);
    expect(text).toContain("Atividade e impacto relatados: Trabalhando no computador");
    expect(text).toContain("Mudança ou acontecimento relatado: Consegui começar a tarefa");
    expect(text).toContain("Efeitos percebidos — relato: Não senti sonolência");
    expect(text).not.toMatch(/RESUMO GERADO|INTERPRETAÇÃO DE IA|CURVA MODELADA/);
    expect(text.split("Não senti sonolência")).toHaveLength(2);
  });
  it("preserva registros antigos e não transforma ausências ou valores de outro tipo em texto observado",()=>{
    expect(observedCheckinText({notes:"Relato antigo",sleep:{}})).toBe("Relato livre: Relato antigo");
    expect(observedCheckinStatements({notes:null,sleep:{context:[],clinical:{activity:0,change:"  ",effect_summary:false,summary:"Único texto, mas calculado"}}})).toEqual([]);
    expect(observedCheckinText({sleep:{clinical:{note:"Reavaliar na consulta",morning_dose_context:"Antes da primeira tomada"}}})).toContain("Contexto informado das medicações ao acordar: Antes da primeira tomada");
  });
});
