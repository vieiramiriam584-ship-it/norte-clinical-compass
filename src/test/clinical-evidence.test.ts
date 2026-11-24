import {describe,it,expect} from "vitest";
import {observationEvidence,evidenceInventory,sourceNature} from "@/lib/engine/clinical-evidence";
import type {Workspace,DoseRow,SubstanceRow,FormulationRow} from "@/lib/db/workspace";
import type {AppData,DoseLog} from "@/lib/pharma/types";
const at=Date.parse("2026-01-02T12:00:00Z");
const log=(id:string,offset:number,substanceId="s")=>({id,substanceId,substanceName:"Medicamento",at:new Date(at+offset*60000).toISOString(),route:"Oral",formulation:"IR",demo:false}) as DoseLog;
describe("clinical evidence provenance",()=>{
 it("excludes future, foreign, archived and out-of-window exposures without imputing missing doses",()=>{
  const logs=[log("prior",-60),log("future",60),log("foreign",-30),log("archived",-15),log("older",-1500),log("other",-40,"other")];
  const ws={doses:logs.filter(l=>l.id!=="foreign").map(l=>({id:l.id,archived:l.id==="archived",demo:false} as DoseRow))} as Workspace;
  const data={logs,substances:[]} as unknown as AppData;
  const result=observationEvidence(ws,data,[{id:"o",time:at,day:"2026-01-02",source:"Check-in",value:0}],"s")[0]!;
  expect(result.records.map(r=>r.id)).toEqual(["prior"]);
  expect(result.otherRecorded).toBe(1);expect(result.priorCount).toBe(2);
  expect(result.observation.value).toBe(0);expect(result.records[0]?.profileId).toBeNull();
 });
 it("labels sources without assuming validation and preserves absence of evidence",()=>{
  expect(sourceNature("")).toBe("ausente");
  expect(sourceNature("https://psychonautwiki.org/wiki/example")).toBe("relato comunitário");
  expect(sourceNature("https://example.org")).toBe("referência declarada (não revalidada)");
  const ws={substances:[{id:"s",name:"A",archived:false} as SubstanceRow],formulations:[{id:"f",substance_id:"s",label:"IR",route:"Oral"} as FormulationRow],pkParams:[],pdProfiles:[]} as unknown as Workspace;
  const item=evidenceInventory(ws,{substances:[],logs:[]} as unknown as AppData)[0]!;
  expect(item.profileId).toBeNull();expect(item.pkSource).toBe("ausente");expect(item.missing).toHaveLength(4);
 });
});
