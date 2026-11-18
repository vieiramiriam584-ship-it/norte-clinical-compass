import {describe,expect,it} from "vitest";
import {exposureVisibility,relevantExposures} from "@/lib/engine/exposure-visibility";
import {buildReferenceSubstances} from "@/lib/pharma/catalog-seeds";
import type {DoseLog,Substance} from "@/lib/pharma/types";
import type {InventoryLot,InventoryMovement} from "@/lib/db/medication-inventory";
import {stockBalance,medicationStockTotal} from "@/lib/db/medication-inventory";
const now=Date.parse("2026-11-18T17:00:00Z");
const sub=buildReferenceSubstances().find(x=>x.name==="Metadona")!;
const methyl:Substance={...sub,id:"test-methyl",name:"Metilfenidato IR",generic:"Metilfenidato",
 curveProfiles:sub.curveProfiles?.map(p=>({...p,id:"mph-oral",route:"Oral",formulation:"Comprimido IR",
 release:"Imediata (IR)",tmaxMin:90,tmaxMax:150,halfLifeMin:150,halfLifeMax:210}))};
const dose=(name:string,hours:number,route="Oral"):DoseLog=>({id:`${name}:${hours}:${route}`,demo:false,
 substanceId:name==="Metilfenidato IR"?"test-methyl":sub.id,substanceName:name,amount:"10",unit:"mg",route,
 formulation:"Comprimido IR",at:new Date(now-hours*3600000).toISOString(),context:"",notes:"",effects:""});
describe("current timeline does not flood the current graph with historical entries",()=>{
 it("includes oral methylphenidate in the present while keeping past methadone in residual or history",()=>{
  const current=exposureVisibility(dose("Metilfenidato IR",2),methyl,now);
  expect(current.state).toBe("current");
  const past=exposureVisibility(dose("Metadona",15),sub,now);
  expect(["residual","history"]).toContain(past.state);
  expect(past.state).not.toBe("current");
 });
 it("intranasal exposure is recent but has no fabricated nasal concentration curve",()=>{
  const nasal=exposureVisibility(dose("Metilfenidato IR",1,"Intranasal"),methyl,now);
  expect(nasal.state).toBe("uncertain");
  expect(nasal.relative).toBeNull();
  expect(nasal.hasModel).toBe(false);
 });
 it("keeps earlier doses only as archived or residual, never as extra recent lines",()=>{
  const recent=dose("Metilfenidato IR",2),old=dose("Metadona",30);
  const grouped=relevantExposures([recent,old],[methyl,sub],now);
  expect(grouped.current.map(x=>x.log.id)).toEqual([recent.id]);
  expect(grouped.history.length+grouped.residual.length).toBe(1);
 });
 it("never declares future or missing formulations active via a previous exposure",()=>{
  const future=dose("Metilfenidato IR",-1);
  expect(exposureVisibility(future,methyl,now).state).toBe("future");
 });
});
describe("inventory is a per-lot immutable transaction sum",()=>{
 const lot={id:"lot1",patient_medication_id:"med1",opening_quantity:20,low_stock_threshold:5,unit:"comprimido(s)"} as InventoryLot;
 const movs=[{lot_id:"lot1",delta:-3},{lot_id:"lot1",delta:10},{lot_id:"else",delta:-500}] as InventoryMovement[];
 it("sums only matched medication lots and preserves ledger semantics",()=>{
  expect(stockBalance(lot,movs)).toBe(27);
  expect(medicationStockTotal("med1",[lot],movs)[0]?.balance).toBe(27);
  expect(medicationStockTotal("med2",[lot],movs)).toEqual([]);
 });
});
