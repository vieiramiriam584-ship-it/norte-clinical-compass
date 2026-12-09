import {describe,it,expect} from "vitest";
import {personalResponse} from "@/lib/engine/personal-response";
import {EMPTY_WORKSPACE,type Workspace,type DoseRow,type CheckinRow} from "@/lib/db/workspace";
const ref=Date.parse("2026-12-09T16:00:00Z"),at=(h:number)=>new Date(ref+h*3600000).toISOString();
const dose=(id:string,h:number,more:Partial<DoseRow>={}):DoseRow=>({id,at:at(h),substance_id:"s",substance_name:"Teste",route:"VO",unit:"mg",amount:"10",formulation_id:"f",formulation:"IR",archived:false,demo:false,meal_context:{state:"Após refeição"},...more} as DoseRow);
const q={key:"foco",label:"Foco",question:"Quanto conseguiu manter atenção?",direction:"up",targets:[],adverse:[],monitor:[]};
const check=(id:string,h:number,doseId:string,more:Record<string,unknown>={}):CheckinRow=>({id,at:at(h),kind:"livre",scores:{foco:50},dose_entry_id:doseId,related_dose_ids:[],sleep:{clinical:{form_version:2,reference_dose_id:doseId,unified:{version:1,questions:[q],meds:[],exposures:[],interactions:[],limitations:[],attributions:{},readings:[]}}},...more} as unknown as CheckinRow);
describe("personal response",()=>{
 it("retains only explicit clinical observations before next dose and reference",()=>{
  const ws:Workspace={...EMPTY_WORKSPACE,doses:[dose("a",-6),dose("b",-2),dose("future",1)],checkins:[check("valid",-5,"a"),check("other",-4,"b"),check("late",-1,"a"),check("future",1,"a"),check("before",-7,"a")]};
  const v=personalResponse(ws,"a",ref)!;
  expect(v.observation.map(p=>p.id)).toEqual(["valid"]);
  expect(v.next?.id).toBe("b");
  expect(personalResponse(ws,"future",ref)).toBeNull();
 });
 it("does not turn recorded exposure frequency into tolerance or invent food effects",()=>{
  const ws={...EMPTY_WORKSPACE,doses:[dose("prior",-30),dose("a",-2)]};
  const v=personalResponse(ws,"a",ref)!;
  expect(v.history.count7).toBe(1);
  expect(v.uniqueReviews).toEqual([]);
  expect(v.foodSource).toBeNull();
  expect(v.observation).toEqual([]);
  expect(v.regimenReview).toBeNull();
 });
 it("excludes ambiguous check-ins and observations on other anchors",()=>{
  const ws={...EMPTY_WORKSPACE,doses:[dose("a",-6)],checkins:[check("legacy",-5,"a",{sleep:{}}),check("unlinked",-4,"x"),check("valid",-3,"a")]};
  expect(personalResponse(ws,"a",ref)!.observation.map(p=>p.id)).toEqual(["valid"]);
 });
});
