import {expect,it} from "vitest";
import {calculateProductExposure} from "@/lib/engine/product-exposure";
import {emptyProduct,type EvidenceValue} from "@/lib/pharma/product-spec";
import type {DoseRow} from "@/lib/db/workspace";
const e=(value:number,unit:string):EvidenceValue=>({value,unit,status:"documentado",source:"fixture",conditions:"sintético",reviewedAt:"2026-11-20"});
it("calcula a partir do snapshot, rejeita extrapolação e não reaproveita outra via",()=>{
 const p=emptyProduct("A");p.form="Cápsula";p.technology="IR";p.actives[0].basis="A";
 p.pkModel={version:1,product:"A IR",species:"A",route:"Oral",source:"fixture",conditions:"sintético",reviewedAt:"2026-11-20",input:{kind:"first_order",lag:e(0,"h"),ka:e(1,"1/h")},bioavailability:e(1,"fração"),volume:e(10,"L"),clearance:e(2,"L/h"),doseDomain:{minMg:1,maxMg:10,source:"fixture"},linearSuperposition:false};
 const d={at:"2026-11-20T09:00:00Z",amount:"10",unit:"mg",route:"Oral",product_snapshot:{id:"f",version_at:"1",label:"A IR",route:"Oral",product_spec:p}} as unknown as DoseRow;
 const t=Date.parse(d.at)+4*3600000;
 expect(calculateProductExposure(d,t).result?.cmax).toBeGreaterThan(0);
 expect(calculateProductExposure({...d,amount:"11"},t).reason).toContain("fora do domínio");
 expect(calculateProductExposure({...d,route:"Intravenosa"},t).result).toBeUndefined();
 const fed={...(p.pkModel as Record<string,unknown>),foodContext:{state:"Após refeição",source:"estudo sintético"}};
 p.pkModel=fed;
 expect(calculateProductExposure(d,t).reason).toContain("alimentar");
 expect(calculateProductExposure({...d,meal_context:{state:"Após refeição"}},t).result?.cmax).toBeGreaterThan(0);
 expect(calculateProductExposure({...d,product_snapshot:null},t).reason).toContain("histórico");
});