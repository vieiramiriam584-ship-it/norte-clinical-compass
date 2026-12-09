import {describe,expect,it} from "vitest";
import {buildDailyTimeline,dailyEffectEnvelope,dailyEffectValue,dailyPkSum,dailyPkValue,dailyRange,dailySeriesKey,documentedEffectMarkers,hasEffectCurve,readDailyDoses,previousCivilDay,shiftCivilDay,timelineSamples,windowProfileValue} from "@/lib/engine/daily-timeline";
import {clock,stamp} from "@/components/curves/TimeNavigation";
import {emptyProduct} from "@/lib/pharma/product-spec";
import {timelineAnchor as now,timelineData,timelineDose,timelineProfile} from "./fixtures/daily-timeline";
const H=3600000;
const first=timelineDose("d1",now-6*H),second=timelineDose("d2",now-2*H);

describe("timeline diária com referências estáveis",()=>{
 it("soma contribuições PK antes de expressar a percentagem e permite mais de 100%",()=>{
   const rows=[first,second],data=timelineData(rows),series=buildDailyTimeline(data,rows,[],{now})[0];
   expect(series.summed).toBe(true);expect(series.reference?.amount).toBe(10);
   const time=Date.parse(second.at)+80*60000;
   expect(dailyPkSum(series,time)).toBeCloseTo(series.pk.reduce((sum,p)=>sum+dailyPkValue(p,time),0),10);
   expect(dailyPkSum(series,time)).toBeGreaterThan(1);
   const full=timelineSamples(dailyRange(now,72),now,[series]),close=timelineSamples(dailyRange(now,6),now,[series]);
   const fullAtNow=dailyPkSum(series,full.find(t=>t===now)!);
   const closeAtNow=dailyPkSum(series,close.find(t=>t===now)!);
   expect(full[0]).not.toBe(close[0]);
   expect(fullAtNow).toBe(closeAtNow);
   expect(series.reference?.amount).toBe(10);
 });
 it("trocar a referência reescala a soma inteira sem remover contribuições anteriores à janela",()=>{
   const rows=[{...first,amount:"20"},second],data=timelineData(rows);
   const baseline=buildDailyTimeline(data,rows,[],{now})[0];
   const revised=buildDailyTimeline(data,rows,[],{now,references:{[baseline.key]:first.id}})[0];
   expect(revised.reference).toMatchObject({amount:20,source:"registro",doseId:first.id});
   expect(dailyPkSum(revised,now)).toBeCloseTo(dailyPkSum(baseline,now)!/2,12);
   const window=dailyRange(now,6);
   expect(Date.parse(first.at)).toBeLessThan(window.start);
   expect(dailyPkValue(revised.pk.find(p=>p.dose.id===first.id)!,window.start)).toBeGreaterThan(0);
 });
 it("perfil da janela divide pelo máximo sem subtrair o mínimo",()=>{
   expect(windowProfileValue(.3,.6)).toBe(.5);
   expect(windowProfileValue(0,.6)).toBe(0);
   expect(windowProfileValue(null,.6)).toBeNull();
   expect(windowProfileValue(0,0)).toBe(0);
 });
 it("não mistura via/apresentação, nem incorpora futuros, demos ou arquivos",()=>{
   const nasal=timelineDose("nasal",now-H,{route:"Intranasal"}),xr=timelineDose("xr",now-H,{formulation:"Comprimido XR"});
   const rows=[first,second,nasal,xr,timelineDose("future",now+H),{...first,id:"demo",demo:true},{...first,id:"archived",archived:true}];
   const groups=buildDailyTimeline(timelineData(rows),rows,[],{now,exploratoryPk:true});
   expect(groups).toHaveLength(3);
   expect(groups.flatMap(s=>s.doses.map(d=>d.id)).sort()).toEqual(["d1","d2","nasal","xr"]);
   expect(groups.find(s=>s.key===dailySeriesKey(nasal))?.pk).toHaveLength(0);
   expect(groups.find(s=>s.key===dailySeriesKey(xr))?.pk).toHaveLength(0);
 });
 it("quantidade ausente bloqueia soma e uma hipótese explícita não libera unidade incompatível",()=>{
   const unknown={...second,is_unknown_dose:true,amount:""},rows=[first,unknown];
   const series=buildDailyTimeline(timelineData(rows),rows,[],{now,exploratoryPk:true})[0];
   expect(series.summed).toBe(false);expect(series.reference).toBeNull();
   const incompatible=[first,{...second,unit:"mL"}];
   expect(buildDailyTimeline(timelineData(incompatible),incompatible,[],{now,exploratoryPk:true})[0].summed).toBe(false);
 });
 it("proxy só permite soma sob opção exploratória e nunca inventa parâmetros físicos",()=>{
   const profile={...timelineProfile,model:"temporal_proxy" as const,absorptionRatePerMinute:null,superpositionValidated:false,doseScaling:"shape_only" as const,modelSource:""};
   const rows=[first,second],data=timelineData(rows,profile);
   const before=JSON.stringify(data);
   const ordinary=buildDailyTimeline(data,rows,[],{now})[0],exploratory=buildDailyTimeline(data,rows,[],{now,exploratoryPk:true})[0];
   expect(ordinary.summed).toBe(false);expect(exploratory.summed).toBe(true);expect(exploratory.exploratory).toBe(true);
   expect(exploratory.warnings.join(" ")).toMatch(/Hipótese/);
   expect(JSON.stringify(data)).toBe(before);
 });
 it("preserva o denominador escolhido ao corrigir ou incluir história anterior",()=>{
   const rows=[first,second],profile={...timelineProfile,referenceDose:null,model:"temporal_proxy" as const,doseScaling:"shape_only" as const,superpositionValidated:false,absorptionRatePerMinute:null};
   const original=buildDailyTimeline(timelineData(rows,profile),rows,[],{now,exploratoryPk:true})[0];
   const frozen={...original.reference!,label:"Referência gráfica escolhida"};
   const corrected=[timelineDose("older",now-40*H,{amount:"40"}),{...first,amount:"20"},second];
   const revised=buildDailyTimeline(timelineData(corrected,profile),corrected,[],{now,exploratoryPk:true,references:{[original.key]:frozen}})[0];
   expect(revised.reference?.amount).toBe(10);
   expect(revised.pk.find(p=>p.dose.id===first.id)?.amplitude).toBe(2);
   expect(revised.pk.find(p=>p.dose.id===second.id)?.amplitude).toBe(1);
 });
 it("não soma contagens de comprimidos de versões com teores diferentes",()=>{
   const product=emptyProduct("Ativo sintético");product.technology="IR";
   product.actives[0].strength={...product.actives[0].strength,value:10,unit:"mg",status:"documentado",source:"Fixture sintética"};
   const stronger=structuredClone(product);stronger.actives[0].strength.value=20;
   const rows=[{...first,formulation_id:"same-product",amount:"1",unit:"comprimidos",product_snapshot:JSON.parse(JSON.stringify({id:"same-product",version_at:"v1",product_spec:product}))},
    {...second,formulation_id:"same-product",amount:"1",unit:"comprimidos",product_snapshot:JSON.parse(JSON.stringify({id:"same-product",version_at:"v2",product_spec:stronger}))}];
   const groups=buildDailyTimeline(timelineData(rows,{...timelineProfile,formulationId:"same-product",referenceDose:null}),rows,[],{now,exploratoryPk:true});
   expect(groups).toHaveLength(2);expect(groups.every(group=>!group.summed)).toBe(true);
   expect(groups.map(group=>group.doses.length)).toEqual([1,1]);
 });
 it("mudança de liberação na ficha não impõe a nova curva ao produto histórico",()=>{
   const row={...first,formulation_id:"same-product",product_snapshot:{id:"same-product",version_at:"v1",product_spec:{technology:"IR"}}};
   const profile={...timelineProfile,formulationId:"same-product",release:"XR",formulation:"Comprimido XR"};
   const series=buildDailyTimeline(timelineData([row],profile),[row],[],{now,exploratoryPk:true})[0];
   expect(series.pk).toHaveLength(0);
   expect(series.effects[0].window).toBeNull();
   expect(series.warnings.join(" ")).toContain("Nenhum perfil único compatível com a via/formulação/liberação registradas");
 });
});

describe("efeitos permanecem distintos de PK e observações",()=>{
 it("usa a referência comunitária intranasal como fallback visual, sem PK nem altura proporcional à dose",()=>{
   const row=timelineDose("nasal-community",now-H,{route:"Intranasal",substance_name:"Metilfenidato IR"});
   const data=timelineData([row]);data.substances[0].name="Metilfenidato IR";data.substances[0].generic="Metilfenidato";
   const before=JSON.stringify(data),series=buildDailyTimeline(data,[row],[],{now})[0];
   expect(series.effects[0].window?.schematic?.provenance).toBe("referencia_comunitaria");
   expect(series.effects[0].window?.source).toMatch(/psychonautwiki/);
   expect(series.effects[0].illustrative).toBe(false);
   expect(series.pk).toHaveLength(0);
   expect(series.warnings.join(" ")).toContain("Referência comunitária editorial");
   const larger={...row,amount:"80"},largerData={...data,logs:data.logs.map(l=>({...l,amount:"80"}))};
   const largerSeries=buildDailyTimeline(largerData,[larger],[],{now})[0];
   expect(dailyEffectEnvelope(series,now)).toBeGreaterThan(0);
   expect(dailyEffectEnvelope(largerSeries,now)).toBe(dailyEffectEnvelope(series,now));
   expect(JSON.stringify(data)).toBe(before);
 });
 it("fases pessoais completas têm prioridade sobre a referência comunitária automática",()=>{
   const row=timelineDose("nasal-personal-priority",now-H,{route:"Intranasal",substance_name:"Metilfenidato IR"});
   const profile={...timelineProfile,route:"Intranasal",effectTimelineSource:"",source:"",model:"temporal_proxy" as const,
     tmaxMin:null,tmaxMax:null,halfLifeMin:null,halfLifeMax:null,absorptionRatePerMinute:null,modelSource:"",superpositionValidated:false};
   const data=timelineData([row],profile);data.substances[0].name="Metilfenidato IR";data.substances[0].generic="Metilfenidato";
   const series=buildDailyTimeline(data,[row],[],{now})[0];
   expect(series.effects[0].choices.some(w=>w.schematic?.provenance==="referencia_comunitaria")).toBe(true);
   expect(series.effects[0].window?.schematic?.provenance).toBe("perfil_cadastrado");
   expect(series.pk).toHaveLength(0);
   const alternative=series.effects[0].choices.find(w=>w.schematic?.provenance==="referencia_comunitaria")!;
   const selected=buildDailyTimeline(data,[row],[],{now,effects:{[series.key]:alternative.label}})[0];
   expect(selected.effects[0].window?.schematic?.provenance).toBe("referencia_comunitaria");
 });
 it("fases completas salvas na ficha continuam visíveis com fonte pendente, sem criar PK ou evidência",()=>{
   const row=timelineDose("personal-nasal",now-H,{route:"Intranasal",formulation:"Comprimido IR intranasal"});
   const profile={...timelineProfile,route:"Intranasal",formulation:"Comprimido IR intranasal",source:"",effectTimelineSource:"",model:"temporal_proxy" as const,
     tmaxMin:null,tmaxMax:null,halfLifeMin:null,halfLifeMax:null,absorptionRatePerMinute:null,modelSource:"",superpositionValidated:false};
   const data=timelineData([row],profile),before=JSON.stringify(data);
   const series=buildDailyTimeline(data,[row],[],{now})[0];
   expect(series.pk).toHaveLength(0);
   expect(series.effects[0].window?.schematic?.provenance).toBe("perfil_cadastrado");
   expect(hasEffectCurve(series.effects[0].window)).toBe(true);
   expect(series.effects[0].illustrative).toBe(true);
   expect(series.effects[0].window?.source).toMatch(/não informada/);
   expect(dailyEffectEnvelope(series,now)).toBeGreaterThan(0);
   expect(JSON.stringify(data)).toBe(before);
 });
 it("referências parciais não viram duração contínua nem platô entre os limites do máximo",()=>{
   const window={label:"Referência sintética",detail:"",source:"Fixture",onset:30,onsetRange:[20,40] as [number,number],peak:null,plateauEnd:null,end:null,peakRange:[100,200] as [number,number]};
   expect(documentedEffectMarkers(window).map(m=>[m.kind,m.start,m.end])).toEqual([["onset",20,40],["peak",100,200]]);
   expect(documentedEffectMarkers({...window,observedAt:[60,120]}).map(m=>[m.kind,m.start,m.end])).toEqual([["observed",60,60],["observed",120,120]]);
 });
 it("envelope de fases não vira soma PD nem ganha amplitude pela quantidade",()=>{
   const rows=[timelineDose("a",now-H),timelineDose("b",now-.5*H,{amount:"40"})];
   const series=buildDailyTimeline(timelineData(rows),rows,[],{now})[0];
   expect(series.effects.every(e=>hasEffectCurve(e.window))).toBe(true);
   const values=series.effects.map(e=>dailyEffectValue(e,now)!);
   expect(dailyEffectEnvelope(series,now)).toBe(Math.max(...values));
   expect(dailyEffectEnvelope(series,now)).toBeLessThanOrEqual(1);
 });
 it("fases ausentes ou sem fonte não são preenchidas com Tmax/t½",()=>{
   const rows=[first],profile={...timelineProfile,effectTimelineSource:"",comeUpDurationMin:null,comeUpDurationMax:null};
   const series=buildDailyTimeline(timelineData(rows,profile),rows,[],{now})[0];
   expect(series.effects[0].window).toBeNull();
   expect(dailyEffectEnvelope(series,now)).toBeNull();
   expect(series.pk).toHaveLength(1);
 });
 it("amostra inícios e transições curtos mesmo em janelas longas",()=>{
   const row=timelineDose("fast",now-12.345*H);
   const profile={...timelineProfile,effectOnsetMin:.2,effectOnsetMax:.2,comeUpDurationMin:.4,comeUpDurationMax:.4,peakDurationMin:2,peakDurationMax:2,offsetDurationMin:3,offsetDurationMax:3};
   const s=buildDailyTimeline(timelineData([row],profile),[row],[],{now})[0];
   const samples=timelineSamples(dailyRange(now,72),now,[s]);
   expect(samples).toContain(Date.parse(row.at)+.6*60000);
   expect(samples).toContain(now);
 });
 it("inclui o pico curto de ontem quando projetado no mesmo horário de hoje",()=>{
   const row=timelineDose("yesterday",now-25.1234*H);
   const profile={...timelineProfile,effectOnsetMin:.2,effectOnsetMax:.2,comeUpDurationMin:.4,comeUpDurationMax:.4,peakDurationMin:2,peakDurationMax:2,offsetDurationMin:3,offsetDurationMax:3};
   const s=buildDailyTimeline(timelineData([row],profile),[row],[],{now})[0];
   const originalPeak=Date.parse(row.at)+.6*60000,shiftedPeak=shiftCivilDay(originalPeak,1)!;
   const withoutComparison=timelineSamples(dailyRange(now,6),now,[s]);
   expect(withoutComparison).not.toContain(shiftedPeak);
   expect(timelineSamples(dailyRange(now,6),now,[s],true)).toContain(shiftedPeak);
   expect(dailyEffectEnvelope(s,previousCivilDay(shiftedPeak)!)).toBeCloseTo(1);
 });
 it("mantém o horário de São Paulo sem depender do fuso do navegador, inclusive DST histórico",()=>{
   const at=Date.parse("2026-12-03T02:30:00Z");
   expect(clock(at)).toBe("23:30");expect(stamp(at)).toContain("02/12");
   expect(previousCivilDay(at)).toBe(Date.parse("2026-12-02T02:30:00Z"));
   // After the historical daylight-saving transition, noon yesterday was 23 h earlier.
   const summer=Date.parse("2018-11-04T14:00:00Z");
   expect(summer-previousCivilDay(summer)!).toBe(23*H);
   expect(previousCivilDay(Date.parse("2018-11-05T02:30:00Z"))).toBeNull();
 });
});

describe("denominador de cada leitura",()=>{
 it("mantém o pico PK próprio ao alterar quantidade, referência fixa ou aplicar soma",()=>{
   const row=timelineDose("dose-maior",now-60*60000,{amount:"40"});
   const rows=[row,first],data=timelineData(rows,{...timelineProfile,model:"temporal_proxy",doseScaling:"shape_only",superpositionValidated:false});
   const key=dailySeriesKey(row), peak=Date.parse(row.at)+75*60000;
   for(const amount of [10,20]){
     const series=buildDailyTimeline(data,rows,[],{now:peak,exploratoryPk:true,references:{[key]:{amount,unit:"mg",source:"registro",label:"teste"}}})[0]!;
     const reading=readDailyDoses(series,peak,"pk").find(r=>r.dose.id===row.id)!;
     expect(reading.fraction).toBe(1);
     expect(reading.phase).toBe("Pico da curva PK");
     expect(reading.graphValue).toBe(40/amount);
     expect(dailyPkSum(series,peak)).toBeGreaterThan(reading.graphValue!);
   }
 });
 it("distingue pico gráfico próprio, ausência de amplitude e cauda aberta",()=>{
   const series=buildDailyTimeline(timelineData([first]),[first],[],{now})[0]!;
   const trace=series.effects[0]!, window=trace.window!;
   trace.window={...window,schematic:{provenance:"perfil_cadastrado",explanation:"teste",points:[[0,0],[10,.4],[20,.2]]}};
   const read=(m:number)=>readDailyDoses(series,trace.at+m*60000,"effects")[0]!;
   expect(read(10)).toMatchObject({fraction:1,graphValue:.4});
   expect(read(21).fraction).toBeNull();
   expect(read(-1).fraction).toBeNull();
   trace.window={...window,schematic:undefined,peak:null,plateauEnd:null};
   expect(read(2).fraction).toBeNull();
 });
});

it("mantém redoses ativas juntas e retira uma tomada quando termina a janela de efeito",async()=>{
 const {activeEffectGroups}=await import("@/lib/engine/active-effects");
 const rows=[timelineDose("antiga",now-500*H),timelineDose("a",now-H),timelineDose("b",now-.5*H)];
 const series=buildDailyTimeline(timelineData(rows),rows,[],{now});
 const [active]=activeEffectGroups(series,now);
 expect(active.rows.map(r=>r.dose.id).sort()).toEqual(["a","b"]);
 expect(active.total).toBe("20 mg");
 expect(active.peakRow.fraction).toBe(1);
 expect(activeEffectGroups(series,now+24*H)).toHaveLength(0);
 expect(activeEffectGroups(series,now-500*H+H)[0].total).toBe("10 mg");
});
