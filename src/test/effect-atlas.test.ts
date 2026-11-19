import {expect,it} from "vitest";
import {effectsAt,effectLevel} from "@/lib/engine/effect-atlas";
import type {PdModel} from "@/lib/engine/curves";
const profile:PdModel={key:"pd:d1:focus",doseId:"d1",substanceId:"s1",substanceName:"Medicamento A",effect:"Atenção",category:"cognitivo",intensity:80,startMs:0,onset:10,comeUpEnd:20,peakEnd:50,offsetEnd:100,residualEnd:null,kind:"perfil_pd",source:"Ficha",notes:[]};
const ws={effects:[],pdTargets:[],substances:[]};
it("aplica o potencial à fase e preserva a associação funcional",()=>{
 expect(effectsAt([profile],ws,5000)).toHaveLength(0);
 const item=effectsAt([profile],ws,15*60000)[0]!;
 expect(item.score).toBe(40);
 expect(item.regionIds).toEqual(["frontal"]);
 expect(effectLevel(item.score)).toBe(2);
 expect(effectsAt([profile],ws,101*60000)).toHaveLength(0);
});
it("omite cronologia sem potencial e preserva efeitos sem localização",()=>{
 expect(effectsAt([{...profile,key:"phase:d1"}],ws,25*60000)).toHaveLength(0);
 expect(effectsAt([{...profile,effect:"Náusea"}],ws,25*60000)[0]?.regionIds).toEqual([]);
});
