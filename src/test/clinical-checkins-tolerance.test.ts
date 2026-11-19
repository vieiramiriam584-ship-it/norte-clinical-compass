import {describe, expect, it} from "vitest";
import { summarizeClinicalTrends, clinicianMedicationObservations } from "@/lib/engine/longitudinal-checkins";
import { evaluateToleranceAlerts } from "@/lib/engine/tolerance-triage";

const t = (d:number)=>new Date(Date.UTC(2026,10,d,12)).toISOString();
describe("inteligência clínica longitudinal",()=>{
  it("exige basal real e não fabrica escalas não preenchidas",()=>{
    const one={id:"a",at:t(19),kind:"livre",notes:"",scores:{ansiedade:70},sleep:{}};
    expect(summarizeClinicalTrends([one]).trends).toHaveLength(0);
    const basal={id:"b",at:t(18),kind:"basal",notes:"",scores:{ansiedade:80,humor:20},sleep:{hours:4}};
    const later={id:"c",at:t(20),kind:"livre",notes:"",scores:{ansiedade:40},sleep:{hours:7}};
    const result=summarizeClinicalTrends([later,basal],Date.parse(t(21)));
    expect(result.baseline?.id).toBe("b");
    expect(result.trends.find(x=>x.key==="ansiedade")).toMatchObject({baseline:80,current:40,delta:-40,direction:"melhora"});
    expect(result.trends.find(x=>x.key==="humor")).toBeUndefined();
    expect(result.trends.find(x=>x.key==="horas_sono")?.direction).toBe("estável");
    expect(result.trends.find(x=>x.key==="ansiedade")?.caveat).toMatch(/Apenas uma observação/);
  });
  it("registra hipóteses individuais do profissional sem confirmar efeito adverso automaticamente",()=>{
    const checks=[{id:"a",at:t(19),kind:"livre",notes:"",scores:{},sleep:{clinical:{medications:[{
      medicationId:"m",medicationName:"Venlafaxina XR",impression:"efeito_adverso_suspeito",
      symptom:"aumento de ansiedade",onset:"apos_ajuste",note:"Revisar sono e estressores",
    }]}}}];
    const reports=clinicianMedicationObservations(checks);
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({impression:"efeito_adverso_suspeito",onset:"apos_ajuste",medicationId:"m"});
  });
});
describe("segurança dependente de tolerância",()=>{
  const exposure={id:"d1",at:t(19),substanceId:"s",name:"Metadona",amount:"60",unit:"mg",route:"Oral"};
  const med=(tolerance:string)=>[{
    id:"m",substance_id:"s",medication_name:"Metadona",status:"ativo",start_date:"2026-11-10",
    regimen:{tolerance,amount:"60",unit:"mg",dailyFrequency:"1"}
  }];
  const reference=Date.parse(t(20));
  it("tolerância leve não trata 60mg de metadona como inócuos",()=>{
    const a=evaluateToleranceAlerts([exposure],med("Leve"),reference);
    expect(a.some(x=>x.key==="methadone-high-d1"&&x.level==="prioritário")).toBe(true);
  });
  it("tolerância alta não remove advertência de risco",()=>{
    const a=evaluateToleranceAlerts([exposure],med("Alta"),reference);
    expect(a.some(x=>x.explanation.includes("NÃO elimina depressão respiratória"))).toBe(true);
    expect(a.some(x=>/segura|risco zero/i.test(x.explanation))).toBe(false);
  });
  it("benzodiazepínico com opioide permanece prioritário apesar de tolerância alta",()=>{
    const b={id:"d2",at:t(19),substanceId:"k",name:"Clonazepam",amount:"0.5",unit:"mg",route:"Oral"};
    const a=evaluateToleranceAlerts([exposure,b],med("Alta"),reference);
    expect(a.find(x=>x.key==="opioid-benzodiazepine")?.level).toBe("prioritário");
  });
  it("não presume ausência de risco quando dados de tolerância não estão cadastrados",()=>{
    const a=evaluateToleranceAlerts([exposure],[],reference);
    expect(a.some(x=>x.title==="Tolerância opioide não estabelecida")).toBe(true);
  });
});
