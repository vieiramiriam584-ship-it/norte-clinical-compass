import {expect,it} from "vitest";
import {previousDay,nightsFrom,sleepEvidence} from "@/lib/engine/night-diary";
import type {CheckinRow,DoseRow} from "@/lib/db/workspace";
const night=(day:string)=>({kind:"livre",id:day,at:day+"T08:00:00",sleep:{diary:"night",wakeDate:day,bedtime:"23:00",restorative:"Não",hours:4}} as unknown as CheckinRow);
it("associa a data ao despertar, inclusive na virada do ano",()=>{
 expect(previousDay("2026-01-01")).toBe("2025-12-31");
 expect(previousDay("2026-11-19")).toBe("2026-11-18");
});
it("conta noites distintas consecutivas e usa o horário do café anterior à dose",()=>{
 const nights=nightsFrom([night("2026-11-19"),night("2026-11-18"),night("2026-11-18"),night("2026-11-16")]);
 const dose={at:"2026-11-19T00:15:00",substance_name:"Clonidina",meal_context:{caffeine:"Sim",caffeine_minutes:"120",caffeine_mg:"80"}} as DoseRow;
 const evidence=sleepEvidence(nights,[dose]);
 expect(evidence.streak).toBe(2);
 expect(evidence.rows[0]?.events).toEqual(["Cafeína 80 mg estimados às 22:15"]);
 expect(evidence.rows[0]?.sedatives).toBe(0);
});
