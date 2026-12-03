import {describe,expect,it} from "vitest";
import {nearestWakingBaseline,summarizeClinicalTrends,type CheckinLike} from "@/lib/engine/longitudinal-checkins";
import {readFrame,type CheckinFrame} from "@/lib/engine/treatment-checkin";
import {treatmentCourse,treatmentVisits} from "@/lib/engine/treatment-course";

const at=(hours:number)=>new Date(Date.UTC(2026,10,18,0)+hours*3600000).toISOString();
const check=(id:string,kind:string,hours:number,scores:Record<string,unknown>,sleep:unknown={}):CheckinLike=>({id,kind,at:at(hours),notes:"",scores,sleep});
const frame:CheckinFrame={version:1,meds:[{id:"m",name:"Tratamento",substanceId:"s",regimen:"Registrado",targets:["ansiedade"],diagnoses:[]}],
  questions:[{key:"ansiedade",label:"Ansiedade",question:"Intensidade?",direction:"down",targets:["m"],adverse:[],monitor:[]}],
  exposures:[],readings:[],interactions:[],limitations:[],attributions:{}};
const withFrame=(row:CheckinLike,value:CheckinFrame=frame)=>({...row,sleep:{clinical:{unified:value}}});

describe("basais e registros livres na evolução",()=>{
  it("separa evolução entre despertares das mudanças livres e não duplica a noite de sono",()=>{
    const rows=[check("b1","basal",22,{ansiedade:80,qualidade_sono:20},{hours:4}),
      check("f1","livre",26,{ansiedade:100,qualidade_sono:90},{hours:12}),
      check("b2","basal",46,{ansiedade:50,qualidade_sono:50},{hours:7})];
    const result=summarizeClinicalTrends(rows,Date.parse(at(48)));
    expect(result.followups.map(c=>c.id)).toEqual(["b2"]);
    expect(result.trends.find(t=>t.key==="ansiedade")).toMatchObject({current:50,sourceIds:["b1","b2"]});
    expect(result.trends.find(t=>t.key==="horas_sono")?.current).toBe(7);
    expect(result.momentComparisons).toHaveLength(1);
    expect(result.momentComparisons[0]).toMatchObject({elapsedHours:4,baseline:{id:"b1"},checkin:{id:"f1"}});
    expect(result.momentComparisons[0].trends.map(t=>t.key)).toEqual(["ansiedade"]);
    expect(result.momentComparisons[0].trends[0].delta).toBe(20);
  });
  it("usa o basal mais recente, preserva zero e não procura um basal mais antigo para preencher lacunas",()=>{
    const old=check("antigo","basal",8,{ansiedade:80});
    const latest=check("recente","basal",12,{});
    const free=check("livre","livre",14,{ansiedade:0});
    expect(summarizeClinicalTrends([old,latest,free],Date.parse(at(15))).momentComparisons).toHaveLength(0);
    const filled={...latest,scores:{ansiedade:0}};
    const paired=summarizeClinicalTrends([old,filled,free],Date.parse(at(15))).momentComparisons[0];
    expect(paired.trends[0]).toMatchObject({baseline:0,current:0,delta:0,sourceIds:["recente","livre"]});
  });
  it("descreve pequenas diferenças sem impor um limiar clínico arbitrário",()=>{
    const result=summarizeClinicalTrends([check("b1","basal",8,{ansiedade:50}),check("b2","basal",32,{ansiedade:49}),check("b3","basal",56,{ansiedade:49})],Date.parse(at(60)));
    expect(result.trends[0]).toMatchObject({delta:-1,direction:"melhora"});
    expect(result.trends[0].caveat).toContain("sem limiar");
  });
  it("respeita o horário observado, cruza a meia-noite e recusa um basal distante ou posterior",()=>{
    const waking=check("b","basal",23,{ansiedade:20});
    expect(nearestWakingBaseline([waking],at(25))?.id).toBe("b");
    expect(nearestWakingBaseline([waking],at(47))?.id).toBe("b");
    expect(nearestWakingBaseline([waking],at(48))).toBeNull();
    expect(nearestWakingBaseline([waking],at(22))).toBeNull();
    expect(nearestWakingBaseline([waking],"sem horário")).toBeNull();
    const future=check("futuro","livre",49,{ansiedade:100});
    expect(summarizeClinicalTrends([waking,future],Date.parse(at(26))).momentComparisons).toHaveLength(0);
  });
  it("não calcula uma falsa tendência do tratamento ao misturar tipos no filtro todos",()=>{
    const rows=[withFrame(check("b1","basal",8,{ansiedade:80})),withFrame(check("f1","livre",10,{ansiedade:10})),
      withFrame(check("b2","basal",32,{ansiedade:80})),withFrame(check("f2","livre",34,{ansiedade:10}))];
    const visits=treatmentVisits(rows,0,Infinity),all=treatmentCourse(visits,"m","todos");
    expect(all.trends).toHaveLength(2);
    expect(all.trends.every(t=>t.delta===0&&t.points.every(p=>p.kind===t.kind))).toBe(true);
    const free=treatmentCourse(visits,"m","livre").trends[0];
    expect(free.basal?.id).toBe("b2");
    expect(free.baselineDelta).toBe(-70);
    expect(free.summary.weeks[0].mean).toBe(10);
  });
  it("não ignora um despertar recente sem o tratamento para vincular um basal antigo",()=>{
    const rows=[withFrame(check("b1","basal",8,{ansiedade:80})),
      withFrame(check("b2","basal",12,{ansiedade:70}),{...frame,meds:[]}),
      withFrame(check("f","livre",14,{ansiedade:20}))];
    const free=treatmentCourse(treatmentVisits(rows,0,Infinity),"m","livre").trends[0];
    expect(free.basal).toBeUndefined();
    expect(free.baselineDelta).toBeNull();
    const legacyRows=[rows[0],check("sem_snapshot","basal",12,{ansiedade:70}),rows[2]];
    const withoutSnapshot=treatmentCourse(treatmentVisits(legacyRows,0,Infinity),"m","livre",legacyRows).trends[0];
    expect(withoutSnapshot.basal).toBeUndefined();
  });
  it("lê snapshots antigos e valida o contexto opcional dos novos",()=>{
    expect(readFrame({clinical:{unified:frame}})).toEqual(frame);
    const contextual={...frame,context:{kind:"basal",purpose:"Basal",observedAt:at(8)}};
    expect(readFrame({clinical:{unified:contextual}})?.context).toEqual(contextual.context);
    expect(readFrame({clinical:{unified:{...contextual,context:{...contextual.context,observedAt:"inválido"}}}})).toBeNull();
  });
});
