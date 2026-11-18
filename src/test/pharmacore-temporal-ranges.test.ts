import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {TIME_UNITS,TEMPORAL_FIELDS,convertToMinutes,convertFromMinutes,timeUnitsOf,validateTemporalRanges,describeTemporalCompleteness} from "@/lib/pharma/temporal-ranges";
import {possibleSubjectivePhases,subjectiveWindows} from "@/lib/pharma/subjective-timeline";
import type {CurveRow} from "@/lib/db/workspace";
import type {CurveProfile} from "@/lib/pharma/types";

const base:Partial<CurveRow>={route:"Oral",formulation:"Comprimido IR",release:"IR",source:"https://example.org/pk"};
describe("PharmaCore temporal units and partial-safe clinical reference fields",()=>{
 it("converts seconds, minutes, hours and days to canonical minutes without mixing their meaning",()=>{
  expect(TIME_UNITS.map(x=>x.value)).toEqual(["s","min","h","d"]);
  expect(convertToMinutes(30,"s")).toBe(0.5);
  expect(convertToMinutes(3,"h")).toBe(180);
  expect(convertToMinutes(2,"d")).toBe(2880);
  expect(convertFromMinutes(0.5,"s")).toBe(30);
  expect(convertFromMinutes(2880,"d")).toBe(2);
  expect(convertFromMinutes(null,"h")).toBeNull();
 });
 it("preserves per-field unit selection on reread and never conflates onset, tmax and steady-state",()=>{
  expect(timeUnitsOf({effect_onset:"s",tmax:"h",steady_state:"d",bogus:"weeks"}))
   .toEqual({effect_onset:"s",tmax:"h",steady_state:"d"});
  expect(TEMPORAL_FIELDS.find(f=>f.key==="steady_state")?.group).toBe("chronic");
  expect(TEMPORAL_FIELDS.find(f=>f.key==="plateau")?.optional).toBe(true);
  expect(TEMPORAL_FIELDS.find(f=>f.key==="tmax")?.group).toBe("pk");
  expect(TEMPORAL_FIELDS.find(f=>f.key==="come_up")?.group).toBe("subjective");
 });
 it("saves incomplete records, while flagging min>max and zero half-life",()=>{
  expect(validateTemporalRanges(base)).toEqual([]);
  expect(describeTemporalCompleteness(base).pkReady).toBe(false);
  const invalid={...base,peak_duration_min:90,peak_duration_max:30,steady_state_min:0} as Partial<CurveRow>;
  expect(validateTemporalRanges(invalid)).toHaveLength(2);
  const justPk={...base,tmax_min:60,tmax_max:120,half_life_min:120,half_life_max:180};
  expect(describeTemporalCompleteness(justPk).pkReady).toBe(true);
  expect(describeTemporalCompleteness(justPk).pdReady).toBe(false);
 });
 it("keeps absent plateau and steady-state genuinely absent",()=>{
  const p={...base,effect_onset_min:30,effect_onset_max:60,come_up_min:20,come_up_max:45,
   peak_duration_min:60,peak_duration_max:90,offset_duration_min:45,offset_duration_max:60,
   effect_timeline_source:"https://psychonautwiki.org/wiki/Methylphenidate"} as Partial<CurveRow>;
  expect(validateTemporalRanges(p)).toEqual([]);
  expect(describeTemporalCompleteness(p).pdReady).toBe(true);
  expect(p.plateau_min).toBeUndefined();
  expect(p.steady_state_min).toBeUndefined();
 });
});
describe("methylphenidate route-specific subjective phases are not PK data",()=>{
 const oral={effectOnsetMin:30,effectOnsetMax:60,comeUpDurationMin:20,comeUpDurationMax:45,
  peakDurationMin:60,peakDurationMax:90,offsetDurationMin:45,offsetDurationMax:60,
  afterEffectsMin:120,afterEffectsMax:360,subjectiveTotalMin:150,subjectiveTotalMax:240} as CurveProfile;
 const nasal={...oral,effectOnsetMin:5,effectOnsetMax:20,comeUpDurationMin:15,comeUpDurationMax:40,
  peakDurationMin:30,peakDurationMax:45,offsetDurationMin:120,offsetDurationMax:240,afterEffectsMin:60,
  afterEffectsMax:240,subjectiveTotalMin:120,subjectiveTotalMax:240,tmaxMin:null,halfLifeMin:null} as CurveProfile;
 it("keeps nasal onset earlier but does not claim nasal peak or residual absence from plasma",()=>{
  expect(subjectiveWindows(oral)[0]?.endMin).toBe(30);
  expect(subjectiveWindows(nasal)[0]?.endMin).toBe(5);
  expect(possibleSubjectivePhases(nasal,8)).toContain("Onset");
  expect(possibleSubjectivePhases(nasal,50).length).toBeGreaterThan(0);
  expect(nasal.tmaxMin).toBeNull();
  expect(nasal.halfLifeMin).toBeNull();
 });
 it("persists community timing without adding nasal PK curve parameters",()=>{
  const sql=readFileSync("drizzle/migrations/0007_methylphenidate_subjective_route_timelines.sql","utf8");
  expect(sql).toContain("FROM public.substances s WHERE s.name='Metilfenidato IR'");
  expect(sql).toContain("effect_timeline_source");
  expect(sql).toContain("'not_estimable',false");
  expect(sql).toContain("Tmax, concentração, meia-vida nasal");
  expect(sql).not.toMatch(/UPDATE public\.dose_entries|DELETE FROM public\.clinical_patients/i);
 });
});
