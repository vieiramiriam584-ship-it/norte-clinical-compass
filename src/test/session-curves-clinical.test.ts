import { describe, expect, it } from "vitest";
import { buildReferenceSubstances } from "@/lib/pharma/catalog-seeds";
import { resolveExposureData } from "@/lib/engine/exposure-resolution";
import { buildPkSeries } from "@/lib/engine/curves";
import { matchCurveProfile } from "@/lib/pharma/curve-engine";
import { evaluateClinicalHypotheses } from "@/lib/engine/clinical-hypotheses";
import type { AppData, DoseLog } from "@/lib/pharma/types";

const at="2026-11-12T13:00:00.000Z";
const dose=(name:string,id:string,route:string,formulation=""):DoseLog=>({
  id,demo:false,substanceId:null,substanceName:name,amount:"",unit:"",formulation,route,at,
  context:"",notes:"",effects:"",isUnknownDose:true,
});
const app=(logs:DoseLog[],subs:AppData["substances"]=[]):AppData=>({
  version:1,substances:subs,logs,vitals:[],settings:{displayName:"",units:[],effectCategories:[],tags:[],releaseTypes:[]},
});
describe("restauração de curvas e associação não mutável",()=>{
  it("recupera vínculo de clonazepam oral sem inventar PK quantitativa a partir de Tmax e meia-vida",()=>{
    const raw=app([dose("Clonazepam","d1","Oral")]);
    const {data,resolvedIds}=resolveExposureData(raw);
    expect(resolvedIds).toEqual(["d1"]);
    expect(raw.logs[0]?.substanceId).toBeNull();
    const s=data.substances.find(x=>x.id===data.logs[0]?.substanceId)!;
    expect(matchCurveProfile(s,data.logs[0]!)).not.toBeNull();
    const pk=buildPkSeries(data,["d1"],Date.parse(at)+12*3_600_000);
    expect(pk.series).toHaveLength(0);
    expect(pk.unavailable).toHaveLength(1);
    expect(pk.unavailable[0]!.doseId).toBe("d1");
    expect(pk.unavailable[0]!.reason).toMatch(/modelo quantitativo indisponível|fonte PK|parâmetros plasmáticos/i);
  });
  it("não fabrica curvas PK para cocaína intranasal nem etanol sem modelo quantitativo sustentado",()=>{
    const x=app([dose("Cocaína","d1","Intranasal"),dose("Álcool","d2","Oral")]);
    const {data}=resolveExposureData(x);
    const pk=buildPkSeries(data,["d1","d2"],Date.parse(at)+12*3_600_000);
    expect(pk.series).toHaveLength(0);
    expect(pk.unavailable.map(x=>x.doseId).sort()).toEqual(["d1","d2"]);
    expect(pk.unavailable.every(x=>Boolean(x.reason))).toBe(true);
  });
  it("mantém nomes ambíguos sem vínculo arbitrário",()=>{
    const clonazepam=buildReferenceSubstances().find(s=>s.generic==="Clonazepam")!;
    const twins=[{...clonazepam,id:"a"},{...clonazepam,id:"b"}];
    const {data,unresolvedIds}=resolveExposureData(app([dose("Clonazepam","x","Oral")],twins));
    expect(unresolvedIds).toEqual(["x"]);
    expect(data.logs[0]?.substanceId).toBeNull();
  });
  it("formulações explicitamente incompatíveis ainda não exibem curva",()=>{
    const s=buildReferenceSubstances().find(s=>s.generic==="Clonazepam")!;
    expect(matchCurveProfile(s,dose("Clonazepam","x","Oral","Comprimido ER"))).toBeNull();
  });
});
describe("interpretações clínicas dependem de achado observado",()=>{
  const exposures=[{id:"a",at:"2026-11-12T22:00:00Z",name:"Cocaína"}];
  it("não cria diagnóstico apenas com uso de substância",()=>{
    expect(evaluateClinicalHypotheses(exposures,[])).toEqual([]);
  });
  it("descreve hipótese temporal de insônia observada após estimulante",()=>{
    const hypotheses=evaluateClinicalHypotheses(exposures,[{id:"o",at:"2026-11-13T08:00:00Z",origin:"check-in",text:"",sleepHours:3.5}]);
    expect(hypotheses).toHaveLength(1);
    expect(hypotheses[0]?.title).toMatch(/Sono prejudicado/);
    expect(hypotheses[0]?.confidence).toMatch(/não causal/);
  });
  it("não atribui sintoma que ocorreu antes da exposição",()=>{
    const hypotheses=evaluateClinicalHypotheses(exposures,[{id:"o",at:"2026-11-12T20:00:00Z",origin:"check-in",text:"insônia",sleepHours:3.5}]);
    expect(hypotheses).toEqual([]);
  });
});
