import {describe,it,expect} from "vitest";
import {emptyProduct,convertProductDose,molarityOf,saltToBaseMg,reunitProductStrength,type EvidenceValue} from "@/lib/pharma/product-spec";
import {simulatePk,type MechanisticModel} from "@/lib/pharma/mechanistic-pk";
const e=(value:number,unit:string):EvidenceValue=>({value,unit,status:"documentado",source:"caso matemático sintético",conditions:"teste",reviewedAt:"2026-11-20"});
const model:MechanisticModel={version:1,product:"teste",species:"A",route:"Oral",source:"teste",conditions:"simulação",reviewedAt:"2026-11-20",input:{kind:"first_order",lag:e(0,"h"),ka:e(1,"1/h")},bioavailability:e(0.5,"fração"),volume:e(10,"L"),clearance:e(2,"L/h"),linearSuperposition:true};
describe("validação dimensional e numérica",()=>{
 it("concorda com Bateman e com o limite Ka=Ke",()=>{
  for(const ka of [1,0.2]){
   const result=simulatePk({...model,input:{...model.input,ka:e(ka,"1/h")}},10,8,0.01);
   expect(result.reasons).toEqual([]);
   const t=2;
   const c=ka===0.2?0.5*ka*t*Math.exp(-ka*t):0.5*ka/(ka-0.2)*(Math.exp(-0.2*t)-Math.exp(-ka*t));
   expect(result.points.find(p=>p.t===t)?.concentration).toBeCloseTo(c,7);
  }
 });
 it("altera o perfil com entrada finita e respeita o atraso",()=>{
  const slow=simulatePk({...model,input:{kind:"finite",lag:e(1,"h"),ka:e(1,"1/h"),segments:[{start:e(0,"h"),duration:e(4,"h"),fraction:e(1,"fração")}]}},10,12,0.02);
  const ir=simulatePk(model,10,12,0.02);
  expect(slow.reasons).toEqual([]);expect(slow.points.find(p=>p.t===1)?.concentration).toBe(0);
  expect(slow.tmax!).toBeGreaterThan(ir.tmax!);expect(slow.cmax!).toBeLessThan(ir.cmax!);
 });
 it("conserva a massa de uma dose com pulso e entrega sustentada",()=>{
  const mixed={...model,clearance:e(0,"L/h"),bioavailability:e(1,"fração"),input:{kind:"mixed" as const,ka:e(0.8,"1/h"),lag:e(0.1,"h"),pulses:[{time:e(0.2,"h"),fraction:e(0.2,"fração")}],segments:[{start:e(0.2,"h"),duration:e(6,"h"),fraction:e(0.8,"fração")}]}};
  const result=simulatePk(mixed,10,24,0.01);
  expect(result.reasons).toEqual([]);expect(result.points.at(-1)?.remainingMg).toBeCloseTo(10,7);
 });
 it("reproduz a soma analítica para duas tomadas espaçadas no modelo linear",()=>{
  const first=simulatePk(model,10,6,0.01),second=simulatePk(model,20,2,0.01);
  const expected=(d:number,t:number)=>d*0.5/(10*0.8)*(Math.exp(-0.2*t)-Math.exp(-t));
  expect(first.points.at(-1)!.concentration+second.points.at(-1)!.concentration).toBeCloseTo(expected(10,6)+expected(20,2),7);
 });
 it("usa concentração livre no sítio e Kd da mesma espécie para ocupação",()=>{
  const cfg={target:"Alvo sintético",driver:"parent" as const,unboundFraction:e(0.4,"fração"),unboundSiteRatio:e(0.5,"adimensional"),kd:e(0.2,"mg/L"),assumptions:"Equilíbrio monossítio sintético."};
  const run=simulatePk({...model,occupancy:cfg},10,4,0.02);
  const point=run.points.at(-1)!;const site=point.concentration*0.2;
  expect(point.occupancy).toBeCloseTo(site/(site+0.2),10);
 });
 it("reproduz eliminação IV sem termo de absorção",()=>{
  const iv={...model,route:"Intravenosa",bioavailability:e(1,"fração"),input:{kind:"iv_bolus" as const,lag:e(0,"h")}};
  const run=simulatePk(iv,10,6,0.02);
  expect(run.points[0].concentration).toBe(1);expect(run.points.at(-1)?.concentration).toBeCloseTo(Math.exp(-1.2),8);
 });
 it("obtém o mesmo resultado com CL/F e V/F sem reaplicar F",()=>{
  const apparent={...model,dispositionBasis:"apparent_oral" as const,bioavailability:undefined,volume:e(20,"L"),clearance:e(4,"L/h")};
  expect(simulatePk(apparent,10,4,0.02).cmax).toBeCloseTo(simulatePk(model,10,4,0.02).cmax!,9);
  expect(simulatePk({...apparent,bioavailability:e(0.5,"fração")},10,4,0.02).points).toEqual([]);
 });
 it("recusa fonte ausente e soma não linear",()=>{
  expect(simulatePk({...model,volume:{...model.volume,source:""}},10,2,0.1).points).toEqual([]);
  expect(simulatePk({...model,nonlinear:{vmax:e(1,"mg/h"),km:e(1,"mg/L")}},10,2,0.1).points).toEqual([]);
 });
 it("preserva concentração física ao alternar mg/mL, mg/L e µg/L",()=>{
  const a=emptyProduct("A").actives[0];a.strength=e(2,"mg");
  const perLiter=reunitProductStrength(a,"mg","L");
  expect(perLiter.strength.value).toBe(2);
  expect(perLiter.strength.value!*1000).toBe(2000);
  expect(perLiter.strength.status).toBe("documentado");
  expect(perLiter.strength.source).toBe("caso matemático sintético");
  const micro=reunitProductStrength(perLiter,"µg","L");
  expect(micro.strength.value).toBe(2000);
  expect(micro.strength.value!*1000).toBe(2000000);
  expect(reunitProductStrength(micro,"mg","mL").strength.value).toBeCloseTo(2,12);
  expect(reunitProductStrength(a,"g").strength.value).toBeCloseTo(0.002,12);
  expect(()=>reunitProductStrength(a,"mL")).toThrow("Unidade de massa desconhecida");
 });
 it("distingue massa, concentração, molaridade e fracionamento",()=>{
  const p=emptyProduct("A");p.kind="liquido";const a=p.actives[0];a.basis="A";a.strength=e(2,"mg");a.molarMass=e(100,"g/mol");
  expect(convertProductDose(p,3,"mL","mg").value).toBe(6);expect(molarityOf(p).value).toBe(0.02);
  expect(saltToBaseMg(a,2)).toBeNull();p.kind="solido";expect(convertProductDose(p,1,"mg","unidades").value).toBeNull();
 });
});