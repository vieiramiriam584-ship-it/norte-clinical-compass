import {expect,it} from "vitest";
import {scoreGad7} from "@/lib/engine/gad-seven";
it("exige sete respostas válidas e preserva os pontos de corte",()=>{
 for(const [n,band] of [[0,"mínima"],[4,"mínima"],[5,"leve"],[9,"leve"],[10,"moderada"],[14,"moderada"],[15,"grave"],[21,"grave"]] as const){
  expect(scoreGad7(Array.from({length:7},(_,i)=>String(Math.max(0,Math.min(3,n-i*3)))))).toEqual({total:n,band});
 }
 expect(scoreGad7([""])).toBeNull();expect(scoreGad7(["0","0","0","0","0","0",""])).toBeNull();
});
