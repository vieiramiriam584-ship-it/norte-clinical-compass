import {describe,expect,it} from "vitest";
import {buildReferenceSubstances} from "@/lib/pharma/catalog-seeds";
import {matchCurveProfile,matchVisualCurveProfile,quantitativeProfileReason} from "@/lib/pharma/curve-engine";
import {visualPkProxyForDose,visualPkProxyValue} from "@/lib/engine/visual-pk-proxy";
import {configuredEffectWindow,effectWindows} from "@/lib/engine/effect-window";
import {temporalDisplayPair,timeUnitsOf,validateTemporalRanges} from "@/lib/pharma/temporal-ranges";
import type {CurveProfile,DoseLog} from "@/lib/pharma/types";
import type {CurveRow} from "@/lib/db/workspace";

const basic=buildReferenceSubstances().find(s=>s.id==="seed-clonidine")!;
const profile:CurveProfile={
 ...basic.curveProfiles![0]!,
 id:"my-clonidine-profile",route:"Oral",formulation:"Comprimido IR",release:"IR",
 source:"",effectTimelineSource:"",model:"temporal_proxy",
 tmaxMin:90,tmaxMax:180,halfLifeMin:480,halfLifeMax:900,
 absorptionLagMin:null,absorptionLagMax:null,
 effectOnsetMin:30,effectOnsetMax:60,
 comeUpDurationMin:60,comeUpDurationMax:90,
 peakDurationMin:120,peakDurationMax:180,
 plateauDurationMin:null,plateauDurationMax:null,
 offsetDurationMin:240,offsetDurationMax:360,
 afterEffectsMin:null,afterEffectsMax:null
};
const sub={...basic,curveProfiles:[profile]};
const log: DoseLog={id:"dose1",substanceId:sub.id,substanceName:"Clonidina IR",amount:"100",unit:"µg",
 formulation:"Comprimido",route:"Oral",at:"2026-11-21T13:00:00Z",context:"",notes:"",effects:"",demo:false};

describe("Clonidina: dados preenchidos não podem desaparecer do gráfico",()=>{
 it("aceita uma única formulação via oral sem inventar PK validada",()=>{
  expect(matchCurveProfile(sub,log)).toBeNull();
  expect(matchVisualCurveProfile(sub,log)?.id).toBe(profile.id);
  const proxy=visualPkProxyForDose(sub,log);
  expect(proxy?.profile.tmaxMin).toBe(90);
  expect(proxy?.profile.halfLifeMax).toBe(900);
  expect(visualPkProxyValue(proxy!,Date.parse(log.at)+120*60000)).toBeGreaterThan(0.5);
  expect(quantitativeProfileReason(profile)).not.toBe("");
 });
 it("constrói a curva diária diretamente de onset, come-up, pico e offset cadastrados",()=>{
  const windows=effectWindows(log,sub,[]);
  const w=windows.find(x=>x.schematic?.provenance==="perfil_cadastrado");
  expect(w).toBeDefined();
  expect(w?.schematic?.points).toEqual([[0,0],[45,0],[120,1],[270,1],[570,0]]);
  expect(w?.source).toContain("fonte PD não informada");
 });
 it("não tenta fabricar uma curva de efeitos quando falta o come-up",()=>{
  expect(configuredEffectWindow({...profile,comeUpDurationMin:null,comeUpDurationMax:null})).toBeNull();
  expect(visualPkProxyForDose({...sub,curveProfiles:[{...profile,comeUpDurationMin:null,comeUpDurationMax:null}]},log)).not.toBeNull();
 });
 it("recusa seleção ambígua entre comprimidos IR e XR",()=>{
  const twin={...profile,id:"other-xr",formulation:"Comprimido XR",release:"XR"};
  expect(matchCurveProfile({...sub,curveProfiles:[profile,twin]},log)).toBeNull();
 });
 it("não apaga as unidades e números já registrados na base",()=>{
  const row={tmax_min:90,tmax_max:180,half_life_min:480,half_life_max:900,
   effect_onset_min:30,effect_onset_max:60,come_up_min:60,come_up_max:90,
   timeline_units:{tmax:"h",half_life:"d",effect_onset:"min",come_up:"h"}} as unknown as CurveRow;
  const unchanged=JSON.stringify(row);
  expect(temporalDisplayPair(row,"tmax","h")).toEqual({min:1.5,max:3});
  expect(timeUnitsOf(row.timeline_units)).toEqual({tmax:"h",half_life:"d",effect_onset:"min",come_up:"h"});
  expect(validateTemporalRanges(row)).toEqual([]);
  expect(JSON.stringify(row)).toBe(unchanged);
 });
});
