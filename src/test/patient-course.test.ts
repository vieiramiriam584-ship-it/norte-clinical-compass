import {it,expect} from "vitest";
import {averageDay,courseSeries,dailyCourse,dayOffset} from "@/lib/engine/patient-course";
import type {Workspace} from "@/lib/db/workspace";
it("mantém ausência distinta de zero e pesa os dias igualmente",()=>{
 const day="2026-11-18";
 const ws={checkins:[{at:day+"T08:00:00",id:"a",scores:{humor:0}},{at:day+"T09:00:00",id:"b",scores:{humor:20}}],journal:[{at:"2026-11-19T11:00:00",id:"j",ratings:{Humor:90},archived:false},{at:day+"T12:00:00",id:"x",ratings:{Humor:100},archived:true}]} as unknown as Workspace;
 const points=courseSeries(ws,new Date("2026-11-19T15:00:00").getTime()).get("humor")!;
 const days=dailyCourse(points,day,"2026-11-19");
 expect(days.map(d=>d.value)).toEqual([10,90]);expect(averageDay(days)).toBe(50);expect(averageDay([])).toBeNull();
 expect(dayOffset("2026-01-01",-1)).toBe("2025-12-31");
});