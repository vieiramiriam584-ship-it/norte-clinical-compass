import {describe,expect,it} from "vitest";
import {analyzeTreatmentExposure,matchTreatmentExposure,readTreatmentSelection,treatmentDoseAmount,withTreatmentSelection,type TreatmentDose,type TreatmentExposureContext,type TreatmentMedication} from "@/lib/engine/treatment-exposure";

const now=new Date("2026-12-02T20:00:00Z");
const ctx:TreatmentExposureContext={patientId:"p",now,timeZone:"UTC",days:3};
const med:TreatmentMedication={id:"m",patient_id:"p",substance_id:"s",medication_name:"Clonidina",route:"Oral",formulation:"Comprimido IR",status:"ativo",start_date:"2026-11-01",end_date:null,regimen:{amount:"0,1",unit:"mg",strength:"0.1",dailyFrequency:"2"}};
const dose=(at:string,extra:Partial<TreatmentDose>={}):TreatmentDose=>({id:at,at,substance_id:"s",substance_name:"Clonidina",route:"Oral",formulation:"Comprimido IR",amount:"100",unit:"mcg",...extra});
const yesterday=[dose("2026-12-01T09:00:00Z"),dose("2026-12-01T18:00:00Z")];
const today=[dose("2026-12-02T09:00:00Z"),dose("2026-12-02T18:00:00Z")];
const analyze=(rows:TreatmentDose[],m=med,context=ctx)=>analyzeTreatmentExposure(m,rows,[m],context);

describe("reconhecimento documental de tratamento",()=>{
 it("prioriza o identificador e não exige o marcador de uso contínuo",()=>{
  const row={...today[0],substance_name:"Outro rótulo da mesma ficha",is_background_med:false};
  expect(matchTreatmentExposure(row,[med],ctx)).toMatchObject({status:"matched",medicationId:"m",source:"automatic",amount:{actual:.1,expected:.1,status:"equal"}});
  expect(matchTreatmentExposure({...row,substance_id:"outra",substance_name:"Clonidina"},[med],ctx).status).toBe("unmatched");
 });
 it("aceita nome exato somente como fallback inequívoco e isola pacientes",()=>{
  expect(matchTreatmentExposure({...today[0],substance_id:null,substance_name:"CLONIDINA"},[med],ctx).medicationId).toBe("m");
  expect(matchTreatmentExposure({...today[0],substance_id:null,substance_name:"Clonidina extra"},[med],ctx).status).toBe("unmatched");
  const other={...med,id:"outro",patient_id:"outro-paciente"};
  expect(matchTreatmentExposure(today[0],[other],ctx).status).toBe("unmatched");
  expect(analyzeTreatmentExposure(other,today,[other],ctx).days).toEqual([]);
  const noId={...med,id:"sem-id",substance_id:null};
  expect(matchTreatmentExposure(today[0],[med,noId],ctx).medicationId).toBe("m");
 });
 it("usa via e apresentação para distinguir esquemas e mantém diferenças revisáveis",()=>{
  const xr={...med,id:"xr",formulation:"Comprimido XR"};
  expect(matchTreatmentExposure({...today[0],route:"VO"},[med,xr],ctx).medicationId).toBe("m");
  const result=matchTreatmentExposure({...today[0],route:"Intranasal",formulation:"Comprimido IR triturado"},[med],ctx);
  expect(result.status).toBe("matched");
  expect(result.findings.map(f=>f.code)).toEqual(expect.arrayContaining(["route_difference","formulation_difference"]));
  expect(analyze([{...today[0],route:"Intranasal"},today[1]]).days[0].complete).toBe(false);
 });
 it("não resolve ambiguidade silenciosamente e permite revisão sem alterar a exposição",()=>{
  const parallel={...med,id:"m2"};
  expect(matchTreatmentExposure(today[0],[med,parallel],ctx).status).toBe("ambiguous");
  const original={calculation:{value:123},perceivedIntensity:"moderada"};
  const metadata=withTreatmentSelection(original,{version:1,patientId:"p",mode:"manual",medicationId:"m2",note:"Esquema da noite"});
  expect(metadata.calculation).toEqual({value:123});expect(original).not.toHaveProperty("treatment");
  expect(readTreatmentSelection(metadata)?.note).toBe("Esquema da noite");
  expect(matchTreatmentExposure({...today[0],effective_dose:metadata},[med,parallel],ctx)).toMatchObject({medicationId:"m2",source:"manual"});
  // The server may recalculate effective_dose on every write; treatment context must survive there independently.
  expect(matchTreatmentExposure({...today[0],effective_dose:{mass_mg:0.1},meal_context:metadata},[med,parallel],ctx)).toMatchObject({medicationId:"m2",source:"manual"});
  const cleared=withTreatmentSelection({state:"Em jejum"},{version:1,patientId:"p",mode:"unlinked",medicationId:null,note:"Contexto revisto"});
  expect(matchTreatmentExposure({...today[0],effective_dose:metadata,meal_context:cleared},[med,parallel],ctx).medicationId).toBeNull();
  expect(matchTreatmentExposure({...today[0],effective_dose:withTreatmentSelection(metadata,{version:1,patientId:"p",mode:"unlinked",medicationId:null,note:"Outro contexto"})},[med],ctx).medicationId).toBeNull();
  expect(matchTreatmentExposure({...today[0],effective_dose:metadata},[med,parallel],{...ctx,patientId:"outro"}).status).toBe("excluded");
 });
 it("respeita o período e não presume adesão histórica sem início documentado",()=>{
  const recent={...med,start_date:"2026-12-02"};
  expect(matchTreatmentExposure(yesterday[0],[recent],ctx).status).toBe("unmatched");
  const missing={...med,start_date:null};
  expect(matchTreatmentExposure(today[0],[missing],ctx).status).toBe("matched");
  expect(analyze(today,missing).days[0].complete).toBeNull();
  expect(analyze(today,missing).streak.daysInRow).toBe(0);
  const paused={...med,status:"pausado"};
  expect(matchTreatmentExposure(today[0],[paused],ctx).status).toBe("unmatched");
  expect(analyze([],paused).findings).toHaveLength(0);
 });
 it("compara unidades compatíveis e exige fator documentado para quantidades físicas",()=>{
  expect(treatmentDoseAmount(today[0],med,ctx)).toMatchObject({actual:.1,status:"equal"});
  expect(treatmentDoseAmount({...today[0],amount:"1",unit:"comprimido(s)"},med,ctx)).toMatchObject({actual:.1,status:"equal"});
  expect(treatmentDoseAmount({...today[0],amount:"1",unit:"mL"},med,ctx).status).toBe("unknown");
  expect(treatmentDoseAmount({...today[0],amount:"200"},med,ctx)).toMatchObject({actual:.2,status:"above"});
  expect(treatmentDoseAmount({...today[0],is_unknown_dose:true},med,ctx).actual).toBeNull();
  expect(treatmentDoseAmount({...today[0],is_dose_estimate:true},med,ctx).status).toBe("unknown");
  const noUnit={...med,regimen:{...med.regimen,unit:""}};
  const physical={...today[0],amount:"1",unit:"unidades"};
  expect(treatmentDoseAmount(physical,noUnit,ctx)).toMatchObject({actual:null,status:"unknown",unit:""});
  expect(analyze([physical],noUnit).days[0]).toMatchObject({amountTotal:0,unknownAmounts:1,complete:null});
 });
});

describe("sequência e divergências do esquema",()=>{
 it("conta dias uma vez e mantém a sequência de ontem enquanto hoje está incompleto",()=>{
  expect(analyze([...yesterday,...today]).streak).toEqual({daysInRow:2,todayComplete:true,recordedDaysInRow:2});
  expect(analyze([...yesterday,today[0]]).streak).toEqual({daysInRow:1,todayComplete:false,recordedDaysInRow:2});
  expect(analyze(yesterday,med,{...ctx,now:new Date("2026-12-03T08:00:00Z")}).streak.daysInRow).toBe(0);
 });
 it("doses extras, quantidade divergente e horário repetido não completam artificialmente o dia",()=>{
  for(const rows of [[...today,dose("2026-12-02T19:00:00Z")],[today[0],{...today[1],amount:"200"}],[...today,{...today[0],id:"duplicado"}]]){
   const result=analyze([...yesterday,...rows]);expect(result.days[0].complete).toBe(false);expect(result.streak.daysInRow).toBe(1);
  }
  const extra=analyze([...today,dose("2026-12-02T19:00:00Z")]);
  expect(extra.days[0]).toMatchObject({recorded:3,extra:1,comparable:3,complete:false});
  expect(extra.findings.some(f=>f.code==="frequency_above")).toBe(true);
 });
 it("não conta futuro, arquivos ou demonstrações e não transforma ausência de registro em omissão",()=>{
  const rows=[today[0],{...today[1],demo:true},dose("2026-12-02T23:00:00Z"),{...today[1],archived:true}];
  expect(analyze(rows).days[0].recorded).toBe(1);
  const empty=analyze([]);expect(empty.days[0].status).toBe("in_progress");
  expect(empty.days[1].findings.find(f=>f.code==="coverage_incomplete")?.detail).toContain("não comprova omissão");
 });
 it("mantém SOS e frequência não documentada fora de metas diárias inventadas",()=>{
  const sos={...med,regimen:{...med.regimen,scheduleType:"as_needed" as const,minIntervalHours:"4"}};
  expect(analyze(today,sos).days[0]).toMatchObject({expected:null,complete:null,status:"not_scheduled"});
  const unknown={...med,regimen:{...med.regimen,dailyFrequency:""}};
  expect(analyze(today,unknown).days[0].expected).toBeNull();
  expect(analyze(today,unknown).findings.some(f=>f.code==="coverage_incomplete")).toBe(false);
  const variable={...med,regimen:{...med.regimen,variableDose:true}};
  expect(analyze(today,variable).days[0]).toMatchObject({complete:null,expectedAmountTotal:null});
  expect(matchTreatmentExposure({...today[0],amount:"200"},[variable],ctx).findings.some(f=>f.code==="amount_above")).toBe(false);
 });
 it("avalia somente intervalo e horários explicitamente cadastrados, separando-os da contagem",()=>{
  const scheduled={...med,regimen:{...med.regimen,scheduledTimes:["08:00","20:00"],minIntervalHours:"4"}};
  const rows=[today[0],dose("2026-12-02T10:00:00Z")];
  const result=analyze(rows,scheduled);
  expect(result.days[0]).toMatchObject({complete:true,status:"review",comparable:2});
  expect(result.findings.some(f=>f.code==="interval_short"&&f.detail.includes("1 h"))).toBe(true);
  expect(result.findings.filter(f=>f.code==="scheduled_time_difference")).toHaveLength(2);
  expect(analyze(rows).findings.some(f=>f.code==="interval_short")).toBe(false);
 });
 it("usa o fuso do acompanhamento e calcula intervalos reais através da meia-noite",()=>{
  const context={...ctx,timeZone:"America/Sao_Paulo",now:new Date("2026-12-03T05:00:00Z")};
  const scheduled={...med,regimen:{...med.regimen,minIntervalHours:"4"}};
  const result=analyze([dose("2026-12-03T02:00:00Z"),dose("2026-12-03T04:00:00Z")],scheduled,context);
  expect(result.days[0]).toMatchObject({day:"2026-12-03",recorded:1});
  expect(result.days[1]).toMatchObject({day:"2026-12-02",recorded:1});
  expect(result.days[0].findings.some(f=>f.code==="interval_short"&&f.detail.includes("2 h"))).toBe(true);
 });
});
