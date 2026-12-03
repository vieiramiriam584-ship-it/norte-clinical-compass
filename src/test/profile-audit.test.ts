import {describe,it,expect} from "vitest";
import {auditCurveProfile} from "@/lib/pharma/profile-audit";
import {describeTemporalCompleteness,validateTemporalRanges} from "@/lib/pharma/temporal-ranges";
import type {CurveRow,FormulationRow} from "@/lib/db/workspace";
const form={id:"f",substance_id:"s",route:"Oral"} as FormulationRow;
const row:Partial<CurveRow>={id:"p",substance_id:"s",formulation_id:"f",route:"Oral",source:"https://example.test/pk",confidence:"verificado",effect_timeline_source:"https://example.test/effects",effect_timeline_confidence:"parcial",tmax_min:60,tmax_max:90,half_life_min:240,half_life_max:300};
describe("auditoria estrutural de parâmetros",()=>{
 it("preserva lacunas, limites isolados e unidades sem preencher",()=>{
   const r={...row,effect_onset_min:15,timeline_units:{tmax:"h"}};
   const before=JSON.stringify(r),a=auditCurveProfile(r,form);
   expect(a.fields.find(f=>f.key==="tmax")).toMatchObject({state:"registrado",min:1,max:1.5,unit:"h"});
   expect(a.fields.find(f=>f.key==="effect_onset")).toMatchObject({state:"parcial",min:15,max:null});
   expect(a.fields.find(f=>f.key==="plateau")?.state).toBe("opcional");
   expect(a.issues.some(i=>i.id==="effect_onset:partial")).toBe(true);
   expect(JSON.stringify(r)).toBe(before);
 });
 it("identifica conflito matemático, cronologia incompatível e vínculos sem corrigir valores",()=>{
   const r={...row,model:"first_order",ka_per_min:1,model_source:"teste sintético",effect_onset_min:10,effect_onset_max:10,come_up_min:10,come_up_max:10,peak_duration_min:30,peak_duration_max:30,offset_duration_min:30,offset_duration_max:30,subjective_total_min:20,subjective_total_max:40} as Partial<CurveRow>;
   const a=auditCurveProfile(r,{...form,route:"Intravenosa"});
   expect(a.issues.map(i=>i.id)).toEqual(expect.arrayContaining(["peak-conflict","duration-conflict","link-conflict"]));
   expect(a.conflicts).toBeGreaterThanOrEqual(3);
 });
 it("não promove fonte comunitária a prova PK",()=>{
   const a=auditCurveProfile({...row,source:"https://example.test/psychonautwiki"},form);
   expect(a.fields.find(f=>f.key==="tmax")?.state).toBe("revisar");
 });
 it("não considera NaN ou intervalo invertido completo e permite rascunho vazio",()=>{
   expect(validateTemporalRanges({...row,tmax_min:NaN})).toHaveLength(1);
   expect(describeTemporalCompleteness({...row,tmax_min:NaN}).pkReady).toBe(false);
   expect(describeTemporalCompleteness({...row,tmax_min:100,tmax_max:90}).pkReady).toBe(false);
   expect(validateTemporalRanges({})).toEqual([]);
 });
});
