import { describe, expect, it } from "vitest";
import { planCurveViewport, temporalEnvelopeAt } from "@/lib/engine/curve-viewport";
import { buildPdModels, buildPkSeries, pkValueAt, pdValueAt, sampleTimes } from "@/lib/engine/curves";
import { buildReferenceSubstances } from "@/lib/pharma/catalog-seeds";
import type {AppData,CurveProfile,DoseLog} from "@/lib/pharma/types";

const H=3_600_000;
const base=Date.parse("2026-11-19T12:00:00Z");
const dose=(id:string,at:number,amount="0.2"):DoseLog=>({
 id,demo:false,substanceId:"seed-clonidine",substanceName:"Clonidina",
 amount,unit:"mg",formulation:"Comprimido IR",route:"Oral",at:new Date(at).toISOString(),
 context:"",notes:"",effects:""
});
const dataFor=(profile:CurveProfile,logs:DoseLog[]):AppData=>{
 const substance=buildReferenceSubstances().find(s=>s.id==="seed-clonidine")!;
 return {version:1,substances:[{...substance,curveProfiles:[profile]}],logs,vitals:[],
  settings:{displayName:"",units:[],effectCategories:[],tags:[],releaseTypes:[]}};
};
describe("janela de curvas da primeira dose ao horizonte documentado",()=>{
 it("inicia próximo da primeira administração, não muitas horas antes dela",()=>{
   const view=planCurveViewport([
     {administeredMs:base,clinicalEndMs:base+10*H},
     {administeredMs:base+3*H,clinicalEndMs:base+15*H},
   ],base+4*H,"evolucao");
   expect(view.startMs).toBeLessThan(base);
   expect(view.startMs).toBeGreaterThan(base-H);
   expect(view.endMs).toBeGreaterThanOrEqual(base+15*H);
   expect(view.mode).toBe("evolucao");
 });
 it("um perfil rápido com curta duração não recebe 12 h de vazio à direita",()=>{
   const view=planCurveViewport([{administeredMs:base,clinicalEndMs:base+45*60_000}],base+10*60_000,"evolucao");
   expect(view.endMs-view.startMs).toBeLessThan(3*H);
   expect(view.endMs).toBeGreaterThan(base+45*60_000);
 });
 it("não comprime o eixo clínico devido à longa cauda residual PK",()=>{
   const doses=[{administeredMs:base,clinicalEndMs:base+7*H,pkTailEndMs:base+72*H}];
   const clinical=planCurveViewport(doses,base+2*H,"evolucao");
   const tail=planCurveViewport(doses,base+2*H,"residual");
   expect(clinical.endMs).toBeLessThan(base+10*H);
   expect(tail.endMs).toBeGreaterThan(base+71*H);
 });
 it("o recorte manual respeita exatamente a amplitude e o fim escolhidos",()=>{
   const view=planCurveViewport([{administeredMs:base}],base,"janela",{hours:6,endMs:base+5*H});
   expect(view.startMs).toBe(base-H);
   expect(view.endMs).toBe(base+5*H);
 });
 it("preserva transições rápidas com amostragem abaixo de um minuto",()=>{
   const times=sampleTimes(base,base+H,480);
   expect(times[1]!-times[0]!).toBeLessThan(60_000);
   expect(times.length).toBeGreaterThan(200);
 });
});
describe("continuidade de efeitos não é soma PD",()=>{
 const m=(startMs:number)=>({startMs,onset:20,comeUpEnd:60,peakEnd:280,
  offsetEnd:600,residualEnd:null,intensity:80,
  key:"e",doseId:"d",substanceId:"s",substanceName:"Teste",effect:"atenção",
  category:"c",kind:"modelo_de_fases" as const,source:"",notes:[]});
 it("a dose repetida pode prolongar a continuidade sem criar 200% de efeito",()=>{
   const a=m(base),b=m(base+4*H),t=base+5*H;
   const envelope=temporalEnvelopeAt([a,b],t,(p,when)=>pdValueAt(p as typeof a,when)/p.intensity);
   expect(envelope).toBeGreaterThan(0);
   expect(envelope).toBeLessThanOrEqual(1);
   expect(envelope).toBeCloseTo(Math.max(pdValueAt(a,t)/80,pdValueAt(b,t)/80),10);
 });
});
describe("formatos temporais por fases documentadas",()=>{
 it("subida muito rápida e declínio breve têm perfil distinto de um efeito gradual prolongado",()=>{
   const common={startMs:base,intensity:100,key:"",doseId:"d",substanceId:"s",
     substanceName:"Exemplo",effect:"tempo",category:"",kind:"modelo_de_fases" as const,
     source:"https://example.org/",notes:[],residualEnd:null};
   const fast={...common,onset:0.2,comeUpEnd:2,peakEnd:12,offsetEnd:30};
   const slow={...common,onset:30,comeUpEnd:90,peakEnd:360,offsetEnd:720};
   expect(pdValueAt(fast,base+5*60_000)).toBe(100);
   expect(pdValueAt(fast,base+35*60_000)).toBe(0);
   expect(pdValueAt(slow,base+20*60_000)).toBe(0);
   expect(pdValueAt(slow,base+4*H)).toBe(100);
   expect(pdValueAt(slow,base+10*H)).toBeGreaterThan(0);
   expect(pdValueAt(slow,base+12*H)).toBe(0);
 });
 it("forma qualitativa pode existir sem efeito 0–100, mas exige fases e fonte",()=>{
   const seed=buildReferenceSubstances().find(s=>s.id==="seed-clonidine")!;
   const p={...seed.curveProfiles![0]!,effectOnsetMin:30,effectOnsetMax:60,
     comeUpDurationMin:45,comeUpDurationMax:60,peakDurationMin:180,peakDurationMax:240,
     offsetDurationMin:240,offsetDurationMax:360,
     effectTimelineSource:"https://example.org/observational-timeline"};
   const d=dose("only-phase",base);
   const data=dataFor(p,[d]);
   const ws={effects:[],pdProfiles:[]} as unknown as Parameters<typeof buildPdModels>[0];
   const result=buildPdModels(ws,data,[d.id]);
   expect(result.models).toHaveLength(1);
   expect(result.models[0]?.effect).toMatch(/qualitativa/);
   expect(result.models[0]?.notes.join(" ")).toMatch(/não eficácia/);
   const unavailable=buildPdModels(ws,dataFor({...p,effectTimelineSource:""},[d]),[d.id]);
   expect(unavailable.models).toHaveLength(0);
 });
});
describe("sobreposição PK depende de validação e dose escalável",()=>{
 const original=buildReferenceSubstances().find(s=>s.id==="seed-clonidine")!.curveProfiles![0]!;
 const validated={...original,model:"first_order" as const,absorptionRatePerMinute:0.02,
   tmaxMin:100,tmaxMax:160,halfLifeMin:300,halfLifeMax:480,
   source:"https://example.org/pharmacokinetics",modelSource:"https://example.org/validated",
   superpositionValidated:true,doseScaling:"proportional_in_range" as const,
   doseRangeMin:0.1,doseRangeMax:0.5,doseRangeUnit:"mg",referenceDose:0.2};
 const logs=[dose("d1",base),dose("d2",base+3*H)];
 it("duas doses produzem curvas individuais e agregação separada quando validada",()=>{
   const data=dataFor(validated,logs);
   const result=buildPkSeries(data,logs.map(d=>d.id),base+24*H);
   expect(result.series).toHaveLength(2);
   expect(result.aggregates).toHaveLength(1);
   const a=result.aggregates[0]!;
   const t=base+5*H;
   expect(pkValueAt(a,data,t)).toBeGreaterThan(pkValueAt(result.series[1]!,data,t));
   expect(a.notes.join(" ")).toMatch(/NÃO implica soma linear de efeitos/);
 });
 it("sem fonte de superposição ou dose proporcional a agregação não é inventada",()=>{
   const invalid={...validated,superpositionValidated:false};
   const result=buildPkSeries(dataFor(invalid,logs),logs.map(d=>d.id),base+24*H);
   expect(result.aggregates).toHaveLength(0);
 });
 it("quantidades fora da faixa publicada também não permitem a soma",()=>{
   const out=[logs[0]!,dose("outside",base+3*H,"0.9")];
   const result=buildPkSeries(dataFor(validated,out),out.map(x=>x.id),base+24*H);
   expect(result.aggregates).toHaveLength(0);
 });
});
