import { describe, expect, it } from "vitest";
import { buildBundle } from "@/lib/migration/parse";
import { fractonSummary, toIso } from "@/lib/migration/fracton";

const synthetic = {
  format:"fracton-journal-backup",version:1,exportedAt:"2026-11-13T09:28:45.669Z",
  journal:{
    experiences:[{
      id:"fake-session-A",name:"Exemplo sintético",creationDate:"2026-11-12T09:00:00.000Z",
      entries:[
        {id:"fake-d1",time:"2026-11-12T09:01",substance:"Clonazepam",dose:0.5,unit:"mg",roa:"oral",
         timing:{onset:{value:30,units:"minutes"},peak:{value:4,units:"minutes"}},timingSource:"user"},
        {id:"fake-d2",time:"2026-11-12T10:01:00.000Z",substance:"Clonidine",dose:100,unit:"µg",roa:"oral"},
        {id:"fake-d3",time:"2026-11-12T11:01",substance:"Cocaine",dose:10,unit:"mg",roa:"insufflated"},
      ],
      notesMarkdown:"",isFavorite:false,location:null,ratings:[],
      timedNotes:[{time:1794480000000,note:"Sintoma de teste."}],
      checkIns:[{id:"fake-checkin",timestamp:"2026-11-12T12:25:00.000Z",
        notesMarkdown:"Relato sintético.",intensity:"+++",enjoyment:1,effects:["Relaxamento"]}],
    }],
    customSubstances:[],substanceCompanions:[],customUnits:[],importMeta:{},sourceExtras:{}
  },
  substanceColors:{clonazepam:"#0000ff"}
};
const parse=(offset="-03:00")=>buildBundle([{name:"fracton-example.json",text:JSON.stringify(synthetic)}],{fractonOffset:offset}).bundle;
describe("Fracton shape from user-supplied export (synthetic data only)",()=>{
  it("reads journal.experiences[].entries instead of silently losing all doses",()=>{
    const b=parse();expect(b.errors??[]).toEqual([]);
    expect(fractonSummary(b)).toMatchObject({sessions:1,events:3,notes:1,checkins:1});
    expect(b.doses.map(x=>x.meta.legacyId)).toEqual(["fake-d1","fake-d2","fake-d3"]);
  });
  it("retains UTC offsets while parsing naive ISO with confirmed Brazilian source offset",()=>{
    const b=parse("-03:00");
    expect(b.doses[0]!.value.at).toBe("2026-11-12T12:01:00.000Z");
    expect(b.doses[1]!.value.at).toBe("2026-11-12T10:01:00.000Z");
    expect(toIso("2026-11-13T05:49","-03:00")).toBe("2026-11-13T08:49:00.000Z");
    expect(toIso("2026-11-13T05:49","-04:00")).toBe("2026-11-13T09:49:00.000Z");
  });
  it("normalizes route and microgram units, retaining source in private raw payload",()=>{
    const b=parse();
    expect(b.doses[1]!.value.unit).toBe("mcg");
    expect(b.doses[2]!.value.substanceName).toBe("Cocaína");
    expect(b.doses[2]!.value.route).toBe("Intranasal");
    expect(b.doses[0]!.meta.raw).toHaveProperty("timing");
    expect(b.doses[0]!.value.notes).toMatch(/Cronologia da origem não verificada/);
  });
  it("keeps checkin text and protects from duplicate ID changes",()=>{
    const a=parse(),b=parse();
    expect(a.doses.map(x=>x.meta.legacyId)).toEqual(b.doses.map(x=>x.meta.legacyId));
    expect(a.journal[0]!.value.timedNotes.some(x=>x.text.includes("intensidade relatada: +++"))).toBe(true);
    expect(a.journal[0]!.value.timedNotes.some(x=>x.text.includes("Relato sintético"))).toBe(true);
  });
  it("rejects bad time zone offsets rather than converting timestamps incorrectly",()=>{
    expect(parse("Brazil").errors?.length).toBeGreaterThan(0);
  });
});
