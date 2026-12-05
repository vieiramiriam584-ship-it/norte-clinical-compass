import { describe, expect, it } from "vitest";
import { EMPTY_WORKSPACE, type CheckinRow, type DoseRow, type VitalRow } from "@/lib/db/workspace";
import { scopePatientWorkspace } from "@/lib/db/patient-scope";
import type { Patient, PatientWorkspace } from "@/lib/db/patients";
import { eligibleReviewDoses, exposureReview, referenceForCheckin } from "@/lib/engine/exposure-review";

const base=Date.parse("2026-12-05T09:00:00-03:00"), hour=3600000;
const date=(h:number)=>new Date(base+h*hour).toISOString();
const dose=(id:string,h:number,extra={})=>({id,at:date(h),archived:false,demo:false,...extra} as DoseRow);
const vital=(id:string,h:number,sys:number,extra={})=>({id,at:date(h),sys,position:"sentado",data_nature:"medido",demo:false,...extra} as VitalRow);
const check=(id:string,h:number,score:number,extra={})=>({id,at:date(h),scores:{ansiedade:score},sleep:{clinical:{form_version:2}},related_dose_ids:[],...extra} as unknown as CheckinRow);
const doses=[dose("dose",0),dose("other",.6),dose("future",2.5),dose("old",-3),dose("archived",1,{archived:true}),dose("demo",.5,{demo:true})];

describe("revisão clínica da exposição",()=>{
  it("compara as duas observações mais próximas, conserva o zero e limita a janela ao presente",()=>{
    const ws={doses, vitals:[vital("later",1.5,112),vital("pre",-1,118),vital("at",0,106),vital("post",1,105),vital("projection",.2,98,{data_nature:"estimado"}),vital("future",2.5,104)],
      checkins:[check("c2",1,0,{dose_entry_id:"dose"}),check("c1",-1,14),check("old-form",.5,4,{sleep:{}})]};
    const r=exposureReview(ws,"dose",2,base+2*hour)!;
    expect(r.readings.map(x=>[x.label,x.before?.value,x.after?.value])).toEqual([["Pressão sistólica",118,105],["Ansiedade",14,0]]);
    expect(r.checkins).toHaveLength(3);
    expect(r.concurrent.map(e=>e.id)).toEqual(["other"]);
    expect(r.through).toBe(base+2*hour);
    expect(referenceForCheckin(ws.checkins[0],"dose")).toBe("Tomada de referência");
    expect(referenceForCheckin(check("context",1,20,{related_dose_ids:["dose"]}),"dose")).toBe("Exposição no contexto do check-in");
  });
  it("conserva medidas isoladas sem imputação, restringe a exposição e a escala da comparação",()=>{
    const ws={doses,vitals:[vital("at",0,110),vital("after",.8,92)],checkins:[check("unmapped",1,7,{sleep:{}})]};
    const result=exposureReview(ws,"dose",6,base+hour)!;
    expect(result.readings).toHaveLength(1);
    expect(result.readings[0].before).toBeUndefined();
    expect(result.vitals.map(v=>v.id)).toContain("at");
    expect(eligibleReviewDoses(doses,base+hour).map(d=>d.id)).toEqual(["other","dose","old"]);
    expect(exposureReview(ws,"archived",6,base+hour)).toBeNull();
    expect(exposureReview(ws,"dose",NaN,base+hour)).toBeNull();
  });
  it("mostra uma aferição nova apenas ao paciente vinculado à tomada, inclusive com histórico compartilhado habilitado",()=>{
    const ws=structuredClone(EMPTY_WORKSPACE);
    ws.doses=[dose("linked",0)];
    ws.vitals=[vital("linked-vital",1,107,{legacy_payload:{norte_exposure_review:{patient_id:"A",dose_id:"linked"}}})];
    ws.profile={settings:{account_history_patient_id:"B"}} as unknown as typeof ws.profile;
    const pw={exposures:[{dose_entry_id:"linked",patient_id:"A"}],checkins:[],patients:[]} as unknown as PatientWorkspace;
    expect(scopePatientWorkspace(ws,pw,{id:"A"} as Patient).vitals).toHaveLength(1);
    expect(scopePatientWorkspace(ws,pw,{id:"B"} as Patient).vitals).toEqual([]);
  });
});
