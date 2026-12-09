import {expect,it} from "vitest";
import {clinicalDayOverview} from "@/lib/engine/clinical-day-overview";
import {EMPTY_WORKSPACE,type Workspace} from "@/lib/db/workspace";
import {buildTimeline} from "@/lib/engine/timeline";
const now=Date.parse("2026-12-09T03:15:00Z");
const check=(id:string,at:string,kind="basal",sleep={})=>({id,at,kind,sleep,scores:{humor:60},notes:"relato"} as unknown as Workspace["checkins"][number]);
it("uses Sao Paulo day boundaries and ignores future observations",()=>{
 const ws={...EMPTY_WORKSPACE,checkins:[check("y","2026-12-09T02:59:00Z"),check("t","2026-12-09T03:01:00Z"),check("f","2026-12-09T04:00:00Z")]};
 const d=clinicalDayOverview(ws,now);
 expect(d.today).toBe("2026-12-09");
 expect(d.current.basal).toBe(1);
 expect(d.streak).toBe(2);
 expect(d.documentedDays).toBe(2);
});
it("counts documentation without treating doses as adherence",()=>{
 const ws={...EMPTY_WORKSPACE,doses:[{id:"a",at:"2026-12-09T03:02:00Z",archived:false,demo:false} as Workspace["doses"][number]]};
 expect(clinicalDayOverview(ws,now).streak).toBe(0);
});
it("adds checkins to the unified clinical timeline",()=>{
 const ws={...EMPTY_WORKSPACE,checkins:[check("b","2026-12-09T03:01:00Z"),check("s","2026-12-09T03:02:00Z","livre",{diary:"night"})]};
 expect(buildTimeline(ws).map(e=>[e.kind,e.title])).toEqual([["checkin","Diário do sono"],["checkin","Check-in ao despertar"]]);
});