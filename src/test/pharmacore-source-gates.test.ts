import {describe,it,expect} from "vitest";
import {buildReferenceSubstances} from "@/lib/pharma/catalog-seeds";
import {matchCurveProfile,estimateCurve} from "@/lib/pharma/curve-engine";
import {possibleSubjectivePhases} from "@/lib/pharma/subjective-timeline";
import type {DoseLog,CurveProfile,Substance} from "@/lib/pharma/types";
const source=buildReferenceSubstances()[0]!;
describe("source-graded methylphenidate intranasal PK barrier",()=>{
 const nasal:CurveProfile={...source.curveProfiles![0]!,id:"nasal-subjective",route:"Intranasal",
  formulation:"Comprimido IR — uso intranasal (não aprovado)",release:"IR",
  tmaxMin:null,tmaxMax:null,halfLifeMin:null,halfLifeMax:null,source:"",
  effectOnsetMin:5,effectOnsetMax:20,comeUpDurationMin:15,comeUpDurationMax:40,
  peakDurationMin:30,peakDurationMax:45,offsetDurationMin:120,offsetDurationMax:240,
  effectTimelineSource:"https://psychonautwiki.org/wiki/Methylphenidate"};
 const substance:Substance={...source,name:"Metilfenidato IR",generic:"Cloridrato de metilfenidato",curveProfiles:[nasal]};
 const log={id:"legacy-nasal",substanceId:substance.id,substanceName:substance.name,
  at:"2026-11-18T13:00:00.000Z",amount:"",unit:"mg",route:"Intranasal",
  formulation:"Metilfenidato Intranasal"} as DoseLog;
 it("resolves historical text labels to subjective profile but never fabricates a nasal plasma curve",()=>{
  expect(matchCurveProfile(substance,log)?.id).toBe(nasal.id);
  expect(possibleSubjectivePhases(nasal,10)).toContain("Onset");
  expect(estimateCurve(substance,log,Date.parse(log.at)+3600000)).toBeNull();
 });
 it("an unsourced oral quantitative candidate remains a draft, not a plasma prediction",()=>{
  const oral:CurveProfile={...source.curveProfiles![0]!,route:"Oral",
    formulation:"Comprimido IR",release:"IR",tmaxMin:60,tmaxMax:120,halfLifeMin:120,halfLifeMax:180,source:""};
  const m:{substance:Substance;log:DoseLog}={substance:{...substance,curveProfiles:[oral]},
    log:{...log,route:"Oral",formulation:"Comprimido IR"}};
  expect(matchCurveProfile(m.substance,m.log)?.id).toBe(oral.id);
  expect(estimateCurve(m.substance,m.log,Date.parse(log.at)+3600000)).toBeNull();
 });
});
